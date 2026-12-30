// Fixed local read protocol for the autonomous planner. A read never goes through
// the edit dispatcher and never opens files or assets; neither input nor output
// accepts caller-selected field lists. All positions/bounds use the editor index.
import {z} from "zod";
import {entityId} from "./scene-values";
import {normalizeLabel} from "./context-terms";
import {arr,round,spatialIndex} from "./spatial-index";
import {rankOrigins} from "./context-distance";

export const QUERY_PAGE = 6, QUERY_BYTES = 2400;
const canonicalName = (s:string) => normalizeLabel(s).trim().replace(/\s+/gu," ");
const offset = z.number().int().min(0).max(2000).optional();
const name = z.string().max(64).transform(canonicalName).pipe(z.string().min(1).max(64));
const role = z.enum(["None","Player","Pickup","Hazard"]);
const selector = z.union([
  z.object({ids:z.array(entityId).min(1).max(8)
    .refine(ids=>new Set(ids).size===ids.length).transform(ids=>ids.sort((a,b)=>a-b)),offset}).strict(),
  z.object({name,offset}).strict(),
  z.object({role,offset}).strict(),
  z.object({near:entityId,name:name.optional(),role:role.optional(),order:z.enum(["nearest","farthest"]).optional(),offset}).strict(),
]);
// Bounded commentary is discarded. It cannot change the lookup, enter
// observations, or disguise a repeated selector as a fresh request.
const envelope = z.object({query:selector,message:z.string().max(900).optional()}).strict();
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
  if (!parsed.success) throw Error("Invalid context query. Use ids, name, role, or near (optional name/role/order); optional offset, no edits/tests.");
  const q = parsed.data.query, start=q.offset??0;
  // Default order/offset and key order cannot turn one read into multiple reads.
  const {offset:_offset,...filter} = q;
  if ("order" in filter && filter.order==="nearest") delete filter.order;
  const query = {...filter,...(start ? {offset:start} : {})}, key = JSON.stringify(query);
  const included=(r:any)=>(!("ids" in q) || q.ids.includes(r.id)) &&
    (!("name" in q) || !q.name || canonicalName(r.name??"").includes(q.name)) &&
    (!("role" in q) || !q.role || (r.role??"None")===q.role);
  const ranked="near" in q ? rankOrigins(rows,q.near,included,q.order) : null;
  const ix=ranked?.index??spatialIndex(rows),ref=ranked?.reference;
  const matches=ranked ? ranked.ranked : rows.filter(included).sort((a,b)=>a.id-b.id).map(r=>({r,d:0}));
  const observation = {
    revision, query, total:matches.length, nextOffset:null as number|null, objects:[] as any[],
    ...("ids" in q ? {missingIds:q.ids.filter(id=>!matches.some(m=>m.r.id===id))} : {}),
    ...("near" in q && !ref ? {missingReferenceId:q.near} : {}),
    ...(ref && ranked ? {metric:"world-origin",referenceWorld:arr(ref),tieCount:ranked.tieCount} : {}),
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
        id:row.id,name:row.name,kind:row.kind,world:row.world,...(ref ? {distance:round(d)} : {}),detailsOmitted:true,
      });
      break;
    }
  }
  const end=start+observation.objects.length;
  observation.nextOffset=end<matches.length && end<=2000 ? end : null;
  return {key,observation};
}
