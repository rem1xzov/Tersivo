// Fixed local read protocol for the autonomous planner. A read never goes through
// the edit dispatcher and never opens files or assets; neither input nor output
// accepts caller-selected field lists. All positions/bounds use the editor index.
import {z} from "zod";
import {entityId} from "./scene-values";
import {normalizeLabel} from "./context-terms";
import {arr,round,spatialIndex} from "./spatial-index";

export const QUERY_PAGE = 6, QUERY_BYTES = 2400;
const canonicalName = (s:string) => normalizeLabel(s).trim().replace(/\s+/gu," ");
const offset = z.number().int().min(0).max(2000).optional();
const selector = z.union([
  z.object({ids:z.array(entityId).min(1).max(8)
    .refine(ids=>new Set(ids).size===ids.length).transform(ids=>ids.sort((a,b)=>a-b)),offset}).strict(),
  z.object({name:z.string().max(64).transform(canonicalName).pipe(z.string().min(1).max(64)),offset}).strict(),
  z.object({role:z.enum(["None","Player","Pickup","Hazard"]),offset}).strict(),
  z.object({near:entityId,offset}).strict(),
]);
const envelope = z.object({query:selector}).strict();
const bytes = (v:unknown) => new TextEncoder().encode(JSON.stringify(v)).length;

// No arbitrary nested fields, dialogue, script contents, provider config, file
// paths or imported asset bytes. Keys/names are bounded authored text, not instructions.
function values(record:any, keys:string[]) {
  return Object.fromEntries(keys.flatMap(k => {
    const v = record?.[k];
    return typeof v==="string" ? [[k,v.slice(0,64)]] :
      typeof v==="boolean" || (typeof v==="number" && Number.isFinite(v)) ? [[k,v]] : [];
  }));
}

export function readContextQuery(reply:unknown, rows:any[], _assets:readonly unknown[], revision:number) {
  if (!reply || typeof reply!=="object" || !Object.hasOwn(reply,"query")) return null;
  const parsed = envelope.safeParse(reply);
  if (!parsed.success) throw Error("Invalid context query. Use only one of ids, name, role or near, with optional offset; do not include edits/tests.");
  const q = parsed.data.query, start=q.offset??0;
  // offset:0 and an omitted offset identify the same read.
  const {offset:_offset,...filter} = q;
  const query = {...filter,...(start ? {offset:start} : {})}, key = JSON.stringify(query);
  const ix=spatialIndex(rows);
  const ref = "near" in q && rows.some(r=>r.id===q.near) ? ix.position(q.near) : null;
  const matches = rows.filter(r =>
    "ids" in q ? q.ids.includes(r.id) : "name" in q ? canonicalName(r.name??"").includes(q.name) :
    "role" in q ? (r.role??"None")===q.role : !!ref && r.id!==q.near
  ).map(r=>({r,d:ref ? ref.distanceTo(ix.position(r.id)) : 0})).sort((a,b)=>a.d-b.d || a.r.id-b.r.id);
  const observation = {
    revision, query, total:matches.length, nextOffset:null as number|null, objects:[] as any[],
    ...("ids" in q ? {missingIds:q.ids.filter(id=>!matches.some(m=>m.r.id===id))} : {}),
    ...("near" in q && !ref ? {missingReferenceId:q.near} : {}),
  };
  for (const {r,d} of matches.slice(start,start+QUERY_PAGE)) {
    const box=ix.bounds(r);
    const row = {
      id:r.id, name:String(r.name??"").slice(0,64),kind:r.kind,role:r.role??"None",parent:r.parent??null,
      body:r.body??"Off",world:arr(ix.position(r.id)),local:{p:r.p.map(round),r:r.r.map(round),s:r.s.map(round)},
      bounds:box ? {min:arr(box.min),max:arr(box.max)} : null,
      ...(ref ? {distance:round(d)} : {}), ...(r.script ? {hasScript:true} : {}),
      ...(r.tags?.length ? {tags:r.tags.slice(0,8).map(t=>String(t).slice(0,32))} : {}),
      ...values(r,["color","speed"]),
      ...(r.door ? {door:values(r.door,["flag"])} : {}),
      ...(r.trigger ? {trigger:{...values(r.trigger,["when","radius","set","require","finish","once"]),
        ...(r.trigger.meter ? {meter:values(r.trigger.meter,["key","min","add"])} : {}),
        ...(r.trigger.clock ? {clock:values(r.trigger.clock,["seconds"])} : {})}} : {}),
      ...(r.rpg ? {rpg:{...values(r.rpg,["type","key","amount","radius","hp","maxHp","damage","speed","aggro"]),
        ...(r.rpg.chain ? {chain:values(r.rpg.chain,["id","requires","finish"])} : {})}} : {}),
    };
    observation.objects.push(row);
    // Reserve room for numeric nextOffset instead of null, even for unicode data.
    if (bytes(observation)+16>QUERY_BYTES) {
      observation.objects.pop();
      if (!observation.objects.length) observation.objects.push({
        id:row.id,name:row.name,kind:row.kind,world:row.world,detailsOmitted:true,
      });
      break;
    }
  }
  const end=start+observation.objects.length;
  observation.nextOffset=end<matches.length && end<=2000 ? end : null;
  return {key,observation};
}
