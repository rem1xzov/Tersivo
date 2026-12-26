import {entityTag} from "./entity-tags";
import { visibleInHierarchy, worldTransforms } from "./world-transform";

export const SCRIPT_STATE_LIMIT=2048;
export const SCRIPT_MESSAGES_LIMIT=64;
const keyPattern=/^[A-Za-z][A-Za-z0-9_]{0,31}$/;
const finite=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&Math.abs(v)<1e6;
const vec=(v:unknown):v is number[]=>Array.isArray(v)&&v.length===3&&v.every(finite);
const scalar=(v:unknown)=>v===null||typeof v==="boolean"||finite(v)||(typeof v==="string"&&v.length<=120);
type Signal={from:number;key:string;value:string|number|boolean|null};

// Fixed JSON snapshots cross the VM boundary. Scripts receive only current-level
// objects, read-only transforms, and their own bounded, next-tick mailbox/state.
// This object is never exposed to QuickJS and all effects are verified in host code.
export class ScriptScope {
  private priorKeys=new Set<string>();
  private inbox=new Map<number,Signal[]>();
  private nextInbox=new Map<number,Signal[]>();
  private delivered=0;
  private commandCount=0;
  private state=new Map<number,Record<string,unknown>>();
  private rows=new Map<number,any>();
  private owners:number[]=[];
  constructor(private game:{rows:any[];hidden:Set<number>;keys:Set<string>}) {}
  begin(){
    const {rows,hidden,keys}=this.game;
    this.rows=new Map(rows.map(o=>[o.id,o]));
    this.inbox=this.nextInbox;this.nextInbox=new Map();this.delivered=0;this.commandCount=0;
    const pressed=[...keys].filter(k=>!this.priorKeys.has(k));this.priorKeys=new Set(keys);
    const world=worldTransforms(this.rows,hidden);
    const objects=rows.flatMap(o=>{const m=world(o.id);return m?[[o.id,o.name??o.kind,o.kind,o.parent??null,o.role??"None",...o.p,...o.r,...o.s,m.elements[12],m.elements[13],m.elements[14]]]:[];});
    this.owners=rows.filter(o=>o.script&&world(o.id)).map(o=>o.id);
    // Drop dead per-object storage, e.g. after another script removes a target.
    for(const id of this.state.keys())if(!this.rows.has(id))this.state.delete(id);
    const groups=Object.create(null);
    for(const [id] of objects)for(const tag of this.rows.get(id).tags??[])(groups[tag]??=[]).push(id);
    return {objects,pressed,groups};
  }
  input(id:number){return {state:this.state.get(id)??{},messages:this.inbox.get(id)??[]};}
  private active(id:number) {
    return visibleInHierarchy(this.rows.get(id),this.rows,this.game.hidden)
      && this.game.rows.some(o=>o.id===id);
  }
  private send(from:number,ids:number[],key:unknown,value:unknown){
    if(typeof key!=="string"||!keyPattern.test(key)||!scalar(value))throw Error("Invalid script message");
    if(this.delivered+ids.length>SCRIPT_MESSAGES_LIMIT)throw Error("Script message budget exceeded");
    for(const id of ids){
      const current=this.nextInbox.get(id)??[];
      current.push({from,key,value:value as Signal["value"]});this.nextInbox.set(id,current);
    }
    this.delivered+=ids.length;
  }
  apply(id:number,ops:unknown,state:unknown,legacy:(cmd:unknown[])=>void){
    if(!Array.isArray(ops)||ops.length>8||this.commandCount+ops.length>64)throw Error("Game command budget exceeded");
    this.commandCount+=ops.length;
    if(!state||typeof state!=="object"||Array.isArray(state)||JSON.stringify(state).length>SCRIPT_STATE_LIMIT)throw Error("Script state must be a JSON object of at most 2048 characters");
    for(const cmd of ops){
      if(!Array.isArray(cmd))throw Error("Invalid game command");
      const [op,a,b,c]=cmd;
      if(op==="send"){
        if(cmd.length!==4||!Number.isSafeInteger(a)||!this.owners.includes(a)||!this.active(a))throw Error("Message target must be an active scripted object");
        this.send(id,[a],b,c);
      }else if(op==="sendTag"){
        if(cmd.length!==4||!entityTag.safeParse(a).success)throw Error("Invalid message tag");
        this.send(id,this.owners.filter(target=>this.rows.get(target).tags?.includes(a)&&this.active(target)),b,c);
      }else if(op==="broadcast"){
        if(cmd.length!==3)throw Error("Invalid script message");
        this.send(id,this.owners.filter(target=>this.active(target)),a,b);
      }else if(op==="setPosition"||op==="setRotation"||op==="setScale"){
        const row=this.game.rows.find(o=>o.id===a);
        if(cmd.length!==3||!Number.isSafeInteger(a)||!vec(b)||!row||this.game.hidden.has(a)||!['Cube','Sphere','Model'].includes(row.kind)||row.body!=="Off"||row.role!=="None"||row.trigger||row.door||row.rpg||row.timeline||row.tilemap2d||row.parent||this.game.rows.some(o=>o.parent===a))throw Error("Script transform target must be a visible ordinary non-physical root leaf mesh");
        row[op==="setPosition"?"p":op==="setRotation"?"r":"s"]=b.slice();
      }else legacy([cmd]);
    }
    this.state.set(id,state as Record<string,unknown>);
  }
}

// The runtime does not call host functions from inside the VM. Even direct calls
// to these helpers from crafted code can only return JSON for validation.
export const scriptPrelude=`const scriptFrame = (()=>{
  const freeze=Object.freeze, stringify=JSON.stringify, parse=JSON.parse;
  const hypot=Math.hypot, mapGet=Function.call.bind(Map.prototype.get);
  const groups=new Map(),empty=freeze([]);let objects=new Map(), snapshots=new Map(), pressed=[];
  return freeze({begin:(data)=>{
    const frame=parse(data);objects.clear();snapshots.clear();groups.clear();for(const tag of Object.keys(frame.groups))groups.set(tag,freeze(frame.groups[tag]));
    for(const o of frame.objects)objects.set(o[0],o);
    pressed=freeze(frame.pressed);
  },run:(fn,self,dt,time,keys,data,local)=>{
    const ops=[];
    const send=(...args)=>{if(ops.length>=8)throw Error("Game command budget exceeded");ops.push(args);};
    const object=id=>{const known=mapGet(snapshots,id);if(known)return known;
      const o=mapGet(objects,id);if(!o)return null;
      const value=freeze({id:o[0],name:o[1],kind:o[2],parent:o[3],role:o[4],p:freeze(o.slice(5,8)),r:freeze(o.slice(8,11)),s:freeze(o.slice(11,14)),world:freeze(o.slice(14,17))});snapshots.set(id,value);return value;};
    const game=freeze({...data, state:local.state, messages:freeze(local.messages.map(freeze)),
      tagged:tag=>mapGet(groups,tag)||empty,sendTag:(tag,key,value=null)=>send("sendTag",tag,key,value),
      pressed:key=>pressed.includes(key),object,distance:id=>{const a=object(self.id),b=object(id);return a&&b?hypot(...a.world.map((n,i)=>n-b.world[i])):null;},
      damage:n=>send("damage",n),heal:n=>send("heal",n),give:(k,n=1)=>send("give",k,n),take:(k,n=1)=>send("take",k,n),
      emit:k=>send("emit",k),finish:x=>send("finish",x),spawn:(kind,name,p)=>send("spawn",kind,name,p),remove:id=>send("remove",id),
      send:(id,key,value=null)=>send("send",id,key,value),broadcast:(key,value=null)=>send("broadcast",key,value),
      setPosition:(id,p)=>send("setPosition",id,p),setRotation:(id,r)=>send("setRotation",id,r),setScale:(id,s)=>send("setScale",id,s)});
    fn(self,dt,time,keys,game);
    const json=stringify([self.p,self.r,self.s,ops,game.state]);
    if(typeof json!=="string"||json.length>8192)throw Error("Script output limit exceeded");
    return json;
  }});
})();`;
