import { itemKey, validateRpg } from "./rpg-config";
import { withSceneDefaults } from "./props";

const LIMIT = 64;
const smallCount = (n: unknown) => Number.isInteger(n) && Number(n) > 0 && Number(n) <= 999;
const vec = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every(n=>Number.isFinite(n) && Math.abs(n) < 1e5);
type PlayEvent = {seq:number;type:string;id:number;detail?:string};
type GamePort = {
  rows:any[]; hidden:Set<number>; player:any; time:number; result:string;
  physics:{remove:(id:number)=>void}; keys:Set<string>;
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
    for(const o of this.objects) {
      validateRpg(o);
      if(o.rpg.type==="enemy")this.mobs.set(o.id,o.rpg.hp??2);
    }
    this.maxHp=game.player?.rpg?.maxHp??100;
    this.hp=this.maxHp;
    this.previousQuest=this.objects.find(o=>o.rpg.type==="quest")?.rpg.title??"";
    this.nextId=Math.max(0,...game.rows.map(o=>o.id))+1;
  }
  begin() {this.commandsThisFrame=0; this.lastRemoved=[];}
  event(type:string,id:number,detail?:string) {
    this.events.push({seq:++this.seq,type,id,...(detail?{detail}:{})});
    if(this.events.length>32)this.events.shift();
  }
  status(){
    return {hp:this.hp,maxHp:this.maxHp,inventory:Object.fromEntries(this.inventory),events:this.events.map(e=>({...e})),defeatedCount:this.defeated.length,defeated:this.defeated.slice(-64),quest:this.previousQuest,spawned:[...this.spawned],removedCount:this.removed.size,removed:[...this.removed].slice(-64),revision:this.changed};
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
  step(dt:number) {
    const g=this.game,p=g.player;
    if(!p||g.result)return;
    const interact=g.keys.has("KeyE")&&!this.previousE;
    this.previousE=g.keys.has("KeyE");
    let best:any=null, bestD=Infinity, quest:any=null,questD=Infinity;
    for(const o of this.objects){
      if(g.hidden.has(o.id)||this.removed.has(o.id)||o===p)continue;
      const r=o.rpg,rad=r.radius??(r.type==="quest"?2:1.5);
      let d=distance(o,p);
      if(r.type==="item"){
        const n=r.amount??1;
        if(d<=rad && this.qty(r.key,n)){g.hidden.add(o.id);this.event("item",o.id,r.key);}
        continue;
      }
      if(r.type==="enemy"){
        const x=p.p[0]-o.p[0],z=p.p[2]-o.p[2],planar=Math.hypot(x,z);
        const travel=Math.min((r.speed??1)*dt,Math.max(0,planar-rad*.65));
        if(travel>0 && planar>0){
          o.p=[o.p[0]+x/planar*travel,o.p[1],o.p[2]+z/planar*travel];d=distance(o,p);
        }
      } else if(r.type==="quest"&&d<questD){quest=o;questD=d;}
      if(d<=rad && d<bestD){best=o;bestD=d;}
    }
    this.previousQuest=quest?(quest.rpg.title||quest.name||quest.rpg.key):"";
    if(interact&&best) {
      const r=best.rpg;
      if(r.type==="enemy"){
        const hp=(this.mobs.get(best.id)??1)-1;
        this.mobs.set(best.id,hp);this.event("hit",best.id);
        if(hp<=0){g.hidden.add(best.id);this.defeated.push(best.id);this.event("defeated",best.id);}
      }else if(r.type==="quest"){
        if(this.qty(r.key,-(r.amount??1))){g.result="You win";this.event("quest",best.id,r.key);}
        else this.event("questNeeds",best.id,r.key);
      }
    }
    if(this.nextDamage<=g.time){
      const o=this.objects.find(o=>o.rpg.type==="enemy"&&!g.hidden.has(o.id)&&!this.removed.has(o.id)&&distance(o,p)<=(o.rpg.radius??1.5));
      if(o){this.hurt(o.rpg.damage??1,o.id);this.nextDamage=g.time+1;}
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
        this.removed.add(a);this.lastRemoved.push(a);this.changed++;this.event("remove",a);
      } else throw Error("Invalid game command");
    }
  }
}
