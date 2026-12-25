import {expandWorld} from "./world-generator";
export {worldAction} from "./world-generator";
import {z} from "zod";
import {kitCatalog} from "./studio-catalog";
const prefix="0cf9a946-e29c-4c6e-9161-83f650459a";
const world=[
["cottage","01","Orchard Cottage","Plaster cottage, tiled gable roof, chimney, shutters, door and stone step",2.9,2.4,2.2],
["lodge","02","Timber Lodge","Tall timber lodge, slate roof, stacked windows and chimney",2.7,3,2.5],
["oak","03","Valley Oak","Branching trunk with a broad, four-lobed leafy crown",1.9,2.9,1.8],
["birch","04","Silver Birch","Pale striped birch with a narrow yellow-green crown",1.6,3,1.7],
["meadow","05","Meadow Island","Bevelled grassy island with tufts and flowers; top near Y=0, ground below",10.4,.8,8.9],
["fence","06","Split Rail","Two wooden posts and rails; long axis X",1.85,.94,.18],
["rock","07","Lichen Boulders","Asymmetric cluster of three faceted stones",1.05,.48,.86]] as const;
const legacyDims={relay:[1,1.17,1],rotor:[1.55,2.24,.85],pine:[1.3,2.3,1.3],case:[1,.85,.85]};
export const worldCatalog=[...world.map(([key,suffix,name,description,...size])=>({key,id:prefix+suffix,name,description,size})),...kitCatalog.map(({key,id,name,detail})=>({key,id,name,description:detail,size:legacyDims[key]}))];
export const keyForAsset=(id:unknown)=>worldCatalog.find(x=>x.id===id);
const coord=z.number().min(-100000).max(100000), tag=z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,23}$/),step=z.number().min(-100).max(100);
export const placeAction=z.object({op:z.literal("place"),key:z.enum(["cottage","lodge","oak","birch","meadow","fence","rock","relay","rotor","pine","case"]),p:z.tuple([coord,coord,coord]),tag:tag.optional(),relativeTo:tag.optional(),name:z.string().trim().min(1).max(56).optional(),size:z.number().min(.05).max(30).optional(),yaw:z.number().min(-360).max(360).optional(),repeat:z.object({count:z.number().int().min(2).max(12),step:z.tuple([step,step])}).strict().optional()}).strict();
export const worldGuide='For scenes prefer real reusable glTF from scene.worldKit (width,height,depth approx), not a Cube called house or a Sphere called tree. A house has a roof/door; trees have trunks/crowns. Action {"op":"place","key":"cottage","name":"Домик","p":[0,0,0],"tag":"home"}; p is ground point, Y up, assets face +Z, yaw degrees and size uniform optional. Place each independent item at its own position: {"op":"place","key":"oak","name":"Сад","relativeTo":"home","p":[-2.6,0,-1],"size":0.8,"repeat":{"count":3,"step":[0,-1.7]}} (relativeTo refers to an earlier place tag; step=[dx,dz]). Choose your own composition, not this exact example: leave entrances visible, vary species/size/yaw, respect floor footprint and existing objects. A meadow is optional visual terrain, not a physical floor. Do not claim unavailable assets. If an exact model is unavailable, suggest a real alternative or explicitly describe a blockout before using primitives. Primitive constructions with modeled parts remain fine. For a complete landscape use {"op":"world","seed":42,"size":24,"biome":"temperate","relief":1.5,"water":true,"roads":true,"trees":10,"buildings":2}. size 16..48 step4, biome temperate/boreal/arid, relief 0..4, trees 0..18, buildings 0..3, optional p center. One static triangular terrain per 3D level; roads on flat central Z=0, lakes are visual water above physical recessed ground, exterior buildings and trees have blockers. World expands to a terrain row plus separate model rows: all expanded edits still max25. Delete or move any existing overlapping floor/geometry explicitly; do not generate over an existing terrain or use in a 2D level. Place a camera/player using flat main road at center or query terrain height for other coordinates. A world is exterior scenery + collision, not a playable game by itself.';
export function expandPlaces(actions:any[]){
const anchors=new Map<string,number[]>(),out:any[]=[];
for(const a of actions){if(a.op==="world"){out.push(...expandWorld(a,worldCatalog));}else if(a.op!=="place"){out.push(a);}else{
const v=placeAction.parse(a),model=worldCatalog.find(x=>x.key===v.key)!;
const anchor=v.relativeTo?anchors.get(v.relativeTo):[0,0,0];if(!anchor)throw Error("Unknown placement tag: "+v.relativeTo);
const p=v.p.map((n,i)=>n+anchor[i]),size=v.size??1;
if(v.tag){if(anchors.has(v.tag))throw Error("Duplicate placement tag: "+v.tag);anchors.set(v.tag,p);}
const count=v.repeat?.count??1,[dx,dz]=v.repeat?.step??[0,0];
if(count>1&&Math.hypot(dx,dz)<.05)throw Error("Repeated placements must be spaced apart");
for(let i=0;i<count;i++){const pos=[p[0]+i*dx,p[1],p[2]+i*dz];if(pos.some(n=>Math.abs(n)>100000))throw Error("Placement outside the supported scene");
out.push({op:"create",kind:"Model",name:(v.name||model.name)+(count>1?" "+(i+1):""),asset:model.id,p:pos,r:[0,v.yaw??0,0],s:[size,size,size]});}
}if(out.length>25)throw Error("A plan supports at most 25 expanded actions");}return out;
}
// Preserve deliberate blockouts and modeled assemblies. A single named primitive standing
// in for a catalog building/tree must not be presented as a finished modeled asset.
export function checkSemanticProxies(actions:any[],request:string) {
 if (/(?:блокаут|прототип|сер[а-я]*\s*бокс|из куб|из примитив|заглуш|blockout|graybox|greybox|prototype|placeholder|primitive|from cubes|boxy)/iu.test(request))return;
 const shapes=actions.filter(a=>a.op==="create");
 if(!shapes.length || shapes.some(a=>a.kind==="Group" || /roof|gable|eave|trunk|canopy|крыш|ствол|крон/i.test(a.name||"")))return;
 const noun=/^(?:дерево|дуб|сосна|ёлка|елка|берёза|береза|дом|домик|коттедж|house|cottage|cabin|lodge|tree|pine|oak|birch)(?:[\s_#-]*\d+)?$/iu;
 const proxy=shapes.find(a=>["Cube","Sphere"].includes(a.kind)&&noun.test((a.name||"").trim()));
 if(proxy)throw Error('Use a place action for '+proxy.name+' from scene.worldKit, or explicitly propose a blockout. A renamed primitive is not that model.');
}