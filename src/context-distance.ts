// One read-only metric for the authored-scene lookup and the first-page hint.
// Compare every matching origin BEFORE paginating; a scene-page distance alone
// cannot establish the nearest entity. A missing/invalid reference is never [0,0,0].
import {round, spatialIndex} from "./spatial-index";

export type DistanceOrder = "nearest" | "farthest";
export function rankOrigins(rows:any[], referenceId:number, matches:(row:any)=>boolean, order:DistanceOrder="nearest") {
  const index=spatialIndex(rows);
  if (!rows.some(r=>r.id===referenceId)) return {index,reference:null,ranked:[],tieCount:0};
  const reference=index.position(referenceId);
  const ranked=rows.filter(r=>r.id!==referenceId && matches(r)).map(r=>{
    const world=index.position(r.id), d=reference.distanceTo(world);
    return {r,world,d};
  }).sort((a,b)=>(order==="farthest"?b.d-a.d:a.d-b.d)||a.r.id-b.r.id);
  // Don't imply uniqueness at a finer precision than the provider actually sees.
  const best=ranked.length ? round(ranked[0].d) : undefined;
  const tieCount=ranked.filter(x=>round(x.d)===best).length;
  return {index,reference,ranked,tieCount};
}
