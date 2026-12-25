import { itemKey, validateRpg, validateQuestGraph } from "./rpg-config";
import { Navigator } from "./npc-navigation";
import { withSceneDefaults } from "./props";

const LIMIT = 64;
const smallCount = (n: unknown) => Number.isInteger(n) && Number(n) > 0 && Number(n) <= 999;
const vec = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(n=>Number.isFinite(n) && Math.abs(n) < 1e5);
type PlayEvent = {seq:number;type:string;id:number;detail?:string};
type GamePort = {
  rows:any[]; hidden:Set<number>; player:any; time:number; result:string;
  physics:{remove:(id:number)=>void;bodies?:Map<number,any>}; keys:Set<string>; planar?:boolean;
};
function distance(a:any,b:any){return Math.hypot(a.p[0]-b.p[0],a.p[1]-b.p[1],a.p[2]-b.p[2]);}

/** Run-local state. The VM only gets data copies and a bounded message buffer, never this object. */
export class RpgRun {
  readonly maxHp:number;
  hp:number;
  readonly inventory=new Map<string,number>();
  readonly events:PlayEvent[]=[];
  readonly defeated:number[]=[];
  readonly spawned=new Set<number>();
  readonly removed=new Set<number>();
  private seq=0;
  private nav:Navigator|null=null;
  private patrols=new Map<number,number>();
  private movement=new Map<number,{mode:"idle"|"patrol"|"chase",reachable:boolean}>();
  private completed=new Set<string>();
  private talking:{npc:any;index:number}|null=null;
  private mobs=new Map<number,number>();
  private objects:any[];
  private previousE=false;
  private nextDamage=0;
  private nextId:number;
  private lifetimeSpawns=0;
  private previousQuest="";
  private commandsThisFrame=0;
  private changed=0;
  private lastRemoved:number[]=[];
  get hasComponents(){return this.objects.length>0;}
  get version(){return this.changed;}
  get despawned(){return this.lastRemoved;}
  constructor(private game:GamePort) {
    this.objects=game.rows.filter(o=>o.rpg).sort((a,b)=>a.id-b.id);
    validateQuestGraph(this.objects);
    if(this.objects.filter(o=>o.rpg.navigate||o.rpg.patrol?.length||o.rpg.type==="npc").length>64)
      throw Error("At most 64 navigating NPCs per level");
    for(const o of this.objects) {
      validateRpg(o);
      if(o.rpg.type==="enemy")this.mobs.set(o.id,o.rpg.hp??2);
    }
    this.maxHp=game.player?.rpg?.maxHp??100;
    this.hp=this.maxHp;
    this.previousQuest=this.objects.find(o=>o.rpg.type==="quest"&&!o.rpg.chain?.requires)?.rpg.title??"";
    this.nextId=Math.max(0,...game.rows.map(o=>o.id))+1;
  }
  begin() {this.commandsThisFrame=0; this.lastRemoved=[];}
  event(type:string,id:number,detail?:string) {
    this.events.push({seq:++this.seq,type,id,...(detail?{detail}:{})});
    if(this.events.length>32)this.events.shift();
  }
  get dialogue(){
    const a=this.talking;
    if(!a||this.game.result)return null;
    return {id:a.npc.id,speaker:String(a.npc.name||"NPC").slice(0,64),text:a.npc.rpg.dialogue[a.index],index:a.index,total:a.npc.rpg.dialogue.length};
  }
  status(){
    return {hp:this.hp,maxHp:this.maxHp,inventory:Object.fromEntries(this.inventory),events:this.events.map(e=>({...e})),defeatedCount:this.defeated.length,defeated:this.defeated.slice(-64),quest:this.previousQuest,dialogue:this.dialogue,completedQuests:[...this.completed],completedQuestCount:this.completed.size,npc:this.objects.filter(o=>this.movement.has(o.id)&&!this.game.hidden.has(o.id)&&!this.removed.has(o.id)).slice(0,64).map(o=>({id:o.id,...this.movement.get(o.id),p:[...o.p]})),spawned:[...this.spawned],removedCount:this.removed.size,removed:[...this.removed].slice(-64),revision:this.changed};
  }
  scriptData() {
    return {hp:this.hp,maxHp:this.maxHp,inventory:Object.fromEntries(this.inventory),playerId:this.game.player?.id??null,
      events:this.events.slice(-8), spawned:[...this.spawned], time:this.game.time};
  }
  private qty(key:string,delta:number) {
    const n=(this.inventory.get(key)??0)+delta;
    if(n<0)return false;
    if(n>9999 || (n>0&&!this.inventory.has(key)&&this.inventory.size>=32))return false;
    if(n)this.inventory.set(key,n);else this.inventory.delete(key);
    return true;
  }
  private hurt(n:number,id:number) {
    this.hp=Math.max(0,this.hp-n);this.event("damage",id,String(n));
    if(!this.hp)this.game.result="Game over";
  }
  private present(o:any){return !this.game.hidden.has(o.id)&&!this.removed.has(o.id);}
  private unlocked(o:any){return !o.rpg.chain?.requires||this.completed.has(o.rpg.chain.requires);}
  private done(o:any){return !!o.rpg.chain&&this.completed.has(o.rpg.chain.id);}
  private quest(o:any){
    const r=o.rpg,c=r.chain;
    if(this.done(o))return;
    if(!this.unlocked(o)){this.event("questLocked",o.id,c.requires);return;}
    const amount=r.amount??1;
    // Spend and grant atomically. If a distinct reward exceeds slot/stack limits,
    // don't consume the prerequisite items or complete the quest.
    const save=new Map(this.inventory);
    if(!this.qty(r.key,-amount)){this.event("questNeeds",o.id,r.key);return;}
    if(c?.reward&&!this.qty(c.reward.key,c.reward.amount??1)){
      this.inventory.clear();for(const [k,n] of save)this.inventory.set(k,n);
      this.event("questNeeds",o.id,c.reward.key);return;
    }
    if(c){this.completed.add(c.id);this.event("questComplete",o.id,c.id);}
    this.event("quest",o.id,r.key);
    if(!c||c.finish)this.game.result="You win";
  }
  private newMovement(o:any,p:any,dt:number){
    const g=this.game,r=o.rpg,enemy=r.type==="enemy",d=distance(o,p),patrol=r.patrol;
    const advanced=!!(r.navigate||patrol?.length||r.type==="npc");
    const mode=enemy&&(r.aggro===undefined||r.aggro>0&&d<=r.aggro)?"chase":patrol?.length?"patrol":"idle";
    if(this.talking?.npc===o){this.movement.set(o.id,{mode:"idle",reachable:true});return;}
    let reachable=true;
    if(mode!=="idle"){
      let target:[number,number]=[p.p[0],p.p[2]],stop=(r.radius??1.5)*.65;
      if(mode==="patrol"){
        let index=this.patrols.get(o.id)??0;
        target=patrol[index];stop=0;
        if(Math.hypot(target[0]-o.p[0],target[1]-o.p[2])<.025){
          index=(index+1)%patrol.length;this.patrols.set(o.id,index);target=patrol[index];
        }
      }
      if(advanced&&!g.planar){
        reachable=this.nav!.move(o,target,dt,r.speed??1,stop,g.time);
      }else{
        const x=target[0]-o.p[0],z=g.planar?0:target[1]-o.p[2],gap=Math.hypot(x,z);
        const travel=Math.min((r.speed??1)*dt,Math.max(0,gap-stop));
        if(travel>0&&gap>0)o.p=[o.p[0]+x/gap*travel,o.p[1],o.p[2]+z/gap*travel];
      }
    }
    this.movement.set(o.id,{mode,reachable});
  }
  private canInteract(o:any,p:any,rad:number){
    if(distance(o,p)>rad)return false;
    const advanced=o.rpg.navigate||o.rpg.patrol?.length||o.rpg.type==="npc"||o.rpg.chain;
    return !(advanced&&this.nav&&!this.game.planar)||this.nav!.visible(o,p);
  }
  step(dt:number) {
    const g=this.game,p=g.player;
    if(!p||g.result)return;
    const interact=g.keys.has("KeyE")&&!this.previousE;
    this.previousE=g.keys.has("KeyE");
    if(!g.planar&&!this.nav&&this.objects.some(o=>o.rpg.navigate||o.rpg.patrol?.length||o.rpg.type==="npc"||o.rpg.chain))
      this.nav=new Navigator(g.rows,g.physics);
    this.nav?.begin();
    // Closing on departure prevents a remote reward after the player moved
    // elsewhere. Never use a stale dialogue object removed by a script.
    if(this.talking&&(!this.present(this.talking.npc)||!this.canInteract(this.talking.npc,p,this.talking.npc.rpg.radius??2)))this.talking=null;
    let best:any=null, bestD=Infinity, quest:any=null,questD=Infinity;
    for(const o of this.objects){
      if(!this.present(o)||o===p)continue;
      const r=o.rpg,rad=r.radius??(["npc","quest"].includes(r.type)?2:1.5);
      let d=distance(o,p);
      if(r.type==="item"){
        const n=r.amount??1;
        if(d<=rad && this.qty(r.key,n)){g.hidden.add(o.id);this.event("item",o.id,r.key);}
        continue;
      }
      if(r.type==="enemy"||r.type==="npc"){
        this.newMovement(o,p,dt);d=distance(o,p);
        if(r.type==="npc"&&!r.dialogue?.length)continue;
      } else if(r.type==="quest"){
        if(this.done(o))continue;
        if(this.unlocked(o)&&d<questD){quest=o;questD=d;}
      } else continue;
      if(d<bestD&&this.canInteract(o,p,rad)){best=o;bestD=d;}
    }
    this.previousQuest=quest?(quest.rpg.title||quest.name||quest.rpg.key):"";
    if(interact&&this.talking){
      const o=this.talking.npc;
      if(++this.talking.index>=o.rpg.dialogue.length){
        this.talking=null;
        if(o.rpg.type==="quest")this.quest(o);
      }else this.event("dialogue",o.id,String(this.talking.index+1));
    }else if(interact&&best) {
      const r=best.rpg;
      if(r.type==="enemy"){
        const hp=(this.mobs.get(best.id)??1)-1;
        this.mobs.set(best.id,hp);this.event("hit",best.id);
        if(hp<=0){g.hidden.add(best.id);this.defeated.push(best.id);this.event("defeated",best.id);}
      }else if(r.type==="quest"&&!this.unlocked(best)){
        this.event("questLocked",best.id,r.chain.requires);
      }else if(r.dialogue?.length){
        this.talking={npc:best,index:0};this.event("dialogue",best.id,"1");
      }else if(r.type==="quest")this.quest(best);
    }
    if(this.nextDamage<=g.time){
      const o=this.objects.find(o=>o.rpg.type==="enemy"&&this.present(o)&&this.canInteract(o,p,o.rpg.radius??1.5));
      if(o){this.hurt(o.rpg.damage??1,o.id);this.nextDamage=g.time+1;}
    }
    if(g.result)this.talking=null;
    // Show the next available chain objective immediately, including when a
    // paused editor requests its first snapshot following successful turn-in.
    if(quest&&this.done(quest)){
      const next=this.objects.find(o=>o.rpg.type==="quest"&&this.present(o)&&!this.done(o)&&this.unlocked(o));
      this.previousQuest=next?(next.rpg.title||next.name||next.rpg.key):"";
    }
  }
  commandBatch(raw:unknown,owner:number) {
    if(!Array.isArray(raw)||raw.length>8||this.commandsThisFrame+raw.length>64)throw Error("Game command budget exceeded");
    this.commandsThisFrame+=raw.length;
    for(const cmd of raw) {
      if(!Array.isArray(cmd))throw Error("Invalid game command");
      const [op,a,b,p]=cmd, argc=cmd.length-1, g=this.game;
      if((op==="damage"||op==="heal")&&argc===1&&smallCount(a)){
        if(op==="damage")this.hurt(a,owner);
        else if(this.hp>0){this.hp=Math.min(this.maxHp,this.hp+a);this.event("heal",owner,String(a));}
      } else if((op==="give"||op==="take")&&argc===2&&smallCount(b)&&itemKey.safeParse(a).success){
        if(!this.qty(a,op==="give"?b:-b))throw Error("Inventory limit or insufficient items");
        this.event(op,owner,a);
      } else if(op==="emit"&&argc===1&&itemKey.safeParse(a).success) this.event("signal",owner,a);
      else if(op==="finish"&&argc===1&&(a==="win"||a==="lose")){
        if(g.result!=="Game over")g.result=a==="win"?"You win":"Game over";
        this.event("finish",owner,a);
      } else if(op==="spawn"&&argc===3&&(a==="Cube"||a==="Sphere")&&typeof b==="string"&&b.length>0&&b.length<=48&&vec(p)){
        if(this.lifetimeSpawns>=LIMIT||g.rows.length>=2000||this.nextId>100000000)throw Error("Runtime spawn limit reached");
        const id=this.nextId++;this.lifetimeSpawns++;this.spawned.add(id);
        g.rows.push(withSceneDefaults({id,kind:a,name:b,p:[...p],r:[0,0,0],s:[1,1,1]}));
        this.changed++;this.event("spawn",id,b);
      } else if(op==="remove"&&argc===1&&Number.isSafeInteger(a)){
        const index=g.rows.findIndex(o=>o.id===a),o=g.rows[index];
        // Never orphan children, remove the active camera/player, invalidate static trigger
        // bookkeeping, or change legacy collectible totals from inside a script.
        if(!o || !["Cube","Sphere","Model"].includes(o.kind)||o.parent||(o.role&&o.role!=="None")||o.door||o.trigger||g.rows.some(row=>row.parent===a))throw Error("Only ordinary root leaf meshes can be removed");
        g.physics.remove(a);g.rows.splice(index,1);g.hidden.delete(a);this.spawned.delete(a);
        this.removed.add(a);if(this.talking?.npc.id===a)this.talking=null;this.lastRemoved.push(a);this.changed++;this.event("remove",a);
      } else throw Error("Invalid game command");
    }
  }
}
