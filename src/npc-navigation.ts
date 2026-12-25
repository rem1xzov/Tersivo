import * as C from "cannon-es";

type Point=[number,number];
type Rect={id:number,minX:number,maxX:number,minZ:number,maxZ:number,minY:number,maxY:number};
type Block={minX:number,maxX:number,minZ:number,maxZ:number};
type Route={cursor:number,target:Point,path:Point[],reachable:boolean,retry:number};

const EPS=.06, sq=(v:number)=>v*v;
const dist=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const point=(row:any):Point=>[row.p[0],row.p[2]];
function inside(p:Point,r:Block){return p[0]>=r.minX&&p[0]<=r.maxX&&p[1]>=r.minZ&&p[1]<=r.maxZ;}
function intersects(a:Point,b:Point,r:Block){
  let lo=0,hi=1;
  for(const [k,min,max] of [[0,r.minX,r.maxX],[1,r.minZ,r.maxZ]]) {
    const d=b[k]-a[k];
    if(Math.abs(d)<1e-10){if(a[k]<min||a[k]>max)return false;continue;}
    const t=(min-a[k])/d,u=(max-a[k])/d;
    lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
    if(lo>hi)return false;
  }
  return true;
}
const clear=(a:Point,b:Point,rects:Block[])=>!rects.some(rect=>intersects(a,b,rect));

// A visibility graph around expanded collider corners. Candidate count and edge
// checks are bounded; if a route cannot be proven clear, stay put rather than
// crossing a wall. Every traversed segment still checks all local obstacles.
function route(start:Point,target:Point,rects:Block[]):Point[]|null {
  if(clear(start,target,rects))return [target];
  if(rects.some(r=>inside(start,r)||inside(target,r)))return null;
  const near=rects.map((r,i)=>{
    const x=(r.minX+r.maxX)/2,z=(r.minZ+r.maxZ)/2;
    const dx=target[0]-start[0],dz=target[1]-start[1],t=Math.min(1,Math.max(0,((x-start[0])*dx+(z-start[1])*dz)/Math.max(1e-9,dx*dx+dz*dz)));
    return {r,i,score:sq(x-start[0]-t*dx)+sq(z-start[1]-t*dz)-sq(Math.max(r.maxX-r.minX,r.maxZ-r.minZ)/2)};
  }).sort((a,b)=>a.score-b.score||a.i-b.i).slice(0,24);
  const pts:Point[]=[start,target];
  for(const {r} of near)for(const p of [[r.minX-EPS,r.minZ-EPS],[r.minX-EPS,r.maxZ+EPS],[r.maxX+EPS,r.minZ-EPS],[r.maxX+EPS,r.maxZ+EPS]] as Point[])
    if(!rects.some(b=>inside(p,b)))pts.push(p);
  const costs=pts.map(()=>Infinity),prev=pts.map(()=>-1),closed=pts.map(()=>false);
  costs[0]=0;
  let checks=0,limit=Math.min(4096,Math.max(32,Math.floor(64000/Math.max(1,rects.length))));
  for(let n=0;n<pts.length;n++){
    let cur=-1,lowest=Infinity;
    for(let i=0;i<pts.length;i++) if(!closed[i]&&costs[i]+dist(pts[i],target)<lowest){
      cur=i;lowest=costs[i]+dist(pts[i],target);
    }
    if(cur<0)return null;
    if(cur===1){const out:Point[]=[];for(let i=1;i>0;i=prev[i])out.push(pts[i]);return out.reverse();}
    closed[cur]=true;
    for(let j=1;j<pts.length;j++){
      if(closed[j]||j===cur)continue;
      const score=costs[cur]+dist(pts[cur],pts[j]);
      if(score>=costs[j])continue;
      if(++checks>limit)return null;
      if(clear(pts[cur],pts[j],rects)){costs[j]=score;prev[j]=cur;}
    }
  }
  return null;
}
export class Navigator {
  private rects:Rect[]=[];
  private count=0;
  private searchCount=0;
  private paths=new Map<number,Route>();
  constructor(private rows:any[],private physics:any){
    // Physics is constructed after RpgRun in Game. Instantiate Navigator lazily
    // on the first frame; use the actual shapes, not a guessed visual bounding box.
    for(const o of rows){
      // Floor/terrain is support. Walls, tree trunks, compound collider parts
      // etc. are obstacle footprints when horizontally overlapping NPC's height.
      if(o.kind==="Floor")continue;
      const b=physics?.bodies?.get(o.id);
      // The runtime makes Player bodies dynamic even when the authored mesh
      // previously had body:Static. Use the actual simulation body type, not
      // stale authored metadata, or the player's own collider blocks dialogue.
      if(!b||b.type!==C.Body.STATIC)continue;
      for(let i=0;i<b.shapes.length;i++){
        this.count++;
        if(this.count>512)break;
        const p=b.quaternion.vmult(b.shapeOffsets[i]);p.vadd(b.position,p);
        const q=b.quaternion.mult(b.shapeOrientations[i]);
        const lo=new C.Vec3(),hi=new C.Vec3();
        b.shapes[i].calculateWorldAABB(p,q,lo,hi);
        this.rects.push({id:o.id,minX:lo.x,maxX:hi.x,minY:lo.y,maxY:hi.y,minZ:lo.z,maxZ:hi.z});
      }
      if(this.count>512)break;
    }
  }
  begin(){this.searchCount=0;}
  private blocks(o:any,margin:number):Block[]|null{
    if(this.count>512)return null;
    const y=o.p[1],h=Math.max(.08,Math.abs(o.s[1])/2);
    return this.rects.filter(b=>this.physics.bodies.has(b.id)&&b.minY<y+h-.04&&b.maxY>y-h+.04)
      .map(b=>({minX:b.minX-margin,maxX:b.maxX+margin,minZ:b.minZ-margin,maxZ:b.maxZ+margin}));
  }
  visible(o:any,p:any){
    const rects=this.blocks(o,0);
    return !!rects&&clear(point(o),point(p),rects);
  }
  move(o:any,target:Point,dt:number,speed:number,stop:number,time:number):boolean{
    const start=point(o),gap=dist(start,target);
    // Capsule/sphere lateral clearance; conservative for arbitrary imported
    // meshes (the author can use modest mesh scale or a small navigation radius).
    const margin=o.rpg.clearance??Math.max(.15,Math.min(3,Math.max(Math.abs(o.s[0]),Math.abs(o.s[2]))*.5));
    const rects=this.blocks(o,margin);
    if(!rects||rects.some(r=>inside(start,r)))return false;
    if(gap<=stop+.005)return clear(start,target,rects);
    const desired:Point=[target[0]+(start[0]-target[0])/gap*stop,target[1]+(start[1]-target[1])/gap*stop];
    let path=this.paths.get(o.id);
    // No route search when an obstacle-free segment reaches the destination.
    if(clear(start,desired,rects)){
      this.paths.delete(o.id);this.advance(o,start,desired,dt,speed);return true;
    }
    const next=path?.path[path.cursor];
    if(!path||dist(path.target,desired)>.7||time>=path.retry||next&&!clear(start,next,rects)){
      if(this.searchCount<2){
        ++this.searchCount;
        const planned=route(start,desired,rects);
        path={cursor:0,target:desired,path:planned||[],reachable:!!planned,retry:time+(planned?.length ? .7 : 1)};
        this.paths.set(o.id,path);
      }
    }
    if(!path?.reachable)return false;
    let waypoint=path.path[path.cursor];
    if(waypoint&&dist(start,waypoint)<.015){path.cursor++;waypoint=path.path[path.cursor];}
    if(!waypoint||!clear(start,waypoint,rects))return false;
    this.advance(o,start,waypoint,dt,speed);
    return true;
  }
  private advance(o:any,start:Point,to:Point,dt:number,speed:number){
    const d=dist(start,to),t=Math.min(d,speed*dt)/Math.max(d,1e-9);
    if(t>0)o.p=[start[0]+(to[0]-start[0])*t,o.p[1],start[1]+(to[1]-start[1])*t];
  }
}
