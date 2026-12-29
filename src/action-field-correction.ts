import { isDeepStrictEqual as equal } from "node:util";
import { z } from "zod";
import { sceneEdits } from "./scene-contract";

type Slot = { path: string[]; old?: unknown; mustPreserve?: boolean };
type Constraint = {
  fields: Slot[];
  preserved: any;
};
const unwrap = (field: z.ZodType): z.ZodType =>
  field instanceof z.ZodOptional || field instanceof z.ZodNullable
    ? unwrap(field.unwrap()) : field;
const record = (value: any) => value !== null && typeof value === "object" && !Array.isArray(value);
const normalized = (name: string) => name.toLowerCase().replace(/[_-]/g,"").replace(/s$/,"");
const aliases: Record<string,string> = {position:"p",rotation:"r",scale:"s"};
function canonical(name: string, keys: string[]) {
  if (keys.includes(name)) return name;
  const matches = keys.filter(k=>normalized(k)===normalized(name) || aliases[name]===k);
  return matches.length===1 ? matches[0] : undefined;
}

// A slot is replaceable only if the schema rejected its original value. A
// recognized misplaced field may move into a present nested object, but the
// validated value must stay identical. Unknown keys never grant arbitrary edits.
function scan(raw: any, schema: z.ZodObject<any>, path: string[], fields: Slot[]): any {
  const shape = schema.shape;
  const pinned: Record<string,any> = {};
  for (const [k,v] of Object.entries(raw)) {
    if (!Object.hasOwn(shape,k)) continue;
    const field = shape[k] as z.ZodType;
    if (field.safeParse(v).success) pinned[k] = structuredClone(v);
    else {
      const inner=unwrap(field);
      if (inner instanceof z.ZodObject && record(v)) pinned[k] = scan(v,inner,[...path,k],fields);
      else if (inner instanceof z.ZodTuple && Array.isArray(v) && inner.def.items.length===v.length) {
        pinned[k]={};
        for(let i=0;i<v.length;i++){
          if(inner.def.items[i].safeParse(v[i]).success) pinned[k][i]=structuredClone(v[i]);
          else fields.push({path:[...path,k,String(i)]});
        }
      } else fields.push({path:[...path,k]});
    }
  }
  for (const [k,v] of Object.entries(raw)) {
    if (Object.hasOwn(shape,k)) continue;
    const matches: {path:string[]; field:z.ZodType}[] = [];
    const key = canonical(k,Object.keys(shape));
    if (key && !Object.hasOwn(raw,key)) matches.push({path:[...path,key],field:shape[key] as z.ZodType});
    for (const [child,value] of Object.entries(shape)) {
      if (!record(raw[child])) continue;
      const inside=unwrap(value as z.ZodType);
      if (!(inside instanceof z.ZodObject)) continue;
      const nested=canonical(k,Object.keys(inside.shape));
      if (nested && !Object.hasOwn(raw[child],nested))
        matches.push({path:[...path,child,nested],field:inside.shape[nested] as z.ZodType});
    }
    const match=matches.length===1?matches[0]:null;
    if (match && match.field.safeParse(v).success && match.path.at(-1)!=="script")
      fields.push({path:match.path,old:structuredClone(v),mustPreserve:true});
  }
  // Missing required fields are missing proposals; do not infer IDs, kinds or
  // new edits. Only the original invalid supplied field may be corrected.
  return pinned;
}
function constrained(expected: any, value: any, paths: Slot[], prefix: string[] = []): boolean {
  if (!record(expected) || (!record(value) && !Array.isArray(value))) return equal(expected,value);
  for (const [k,old] of Object.entries(expected)) {
    if (!Object.hasOwn(value,k)) return false;
    const nested=paths.filter(slot=>slot.path.slice(0,prefix.length+1).every((part,i)=>part===[...prefix,k][i]));
    if (nested.length && record(old)) {
      if (!constrained(old,value[k],nested,[...prefix,k])) return false;
    } else if (!equal(old,value[k])) return false;
  }
  for (const k of Object.keys(value)) {
    if (Object.hasOwn(expected,k)) continue;
    const slot=paths.find(slot=>equal(slot.path,[...prefix,k]));
    if (!slot || (slot.mustPreserve && !equal(slot.old,value[k]))) return false;
  }
  return true;
}
export function lockActionFields(actions: any[]): Constraint[] | undefined {
  if (!Array.isArray(actions) || !actions.length || actions.length>25) return;
  const all: Constraint[]=[];
  for(const a of actions) {
    if (!record(a) || !["create","set"].includes(a.op)) return;
    const schema = a.op==="create"?sceneEdits.variants[0]:sceneEdits.variants[1];
    const discriminator=a.op==="create"?"kind":"id";
    if (!(schema.shape[discriminator] as z.ZodType).safeParse(a[discriminator]).success) return;
    const fields: Slot[]=[];
    const preserved = schema.safeParse(a).success?structuredClone(a):scan(a,schema,[],fields);
    // Corrections of executable code need new Review, not untrusted partial
    // reconstruction. Existing valid script bytes remain locked internally.
    if (fields.some(f=>f.path[0]==="script" || f.path[0]==="parent")) return;
    all.push({fields,preserved});
  }
  return all;
}
export function actionFieldHint(constraints: Constraint[]) {
  // Bound context and omit source code, raw unknown keys and unused metadata.
  return constraints.map((c,index)=>({
    index,
    allowed: c.fields.map(({path,mustPreserve})=>({path:path.join("."),...(mustPreserve?{preserveValue:true}:{})})),
    preserve: Object.fromEntries(Object.entries(c.preserved).filter(([k])=>["op","id","kind","name","role","p","r","s","trigger","body","speed"].includes(k))),
    migrated: c.fields.filter(f=>f.mustPreserve && f.path[0]==="trigger" && typeof f.old==="string" && f.old.length<=32).map(f=>({path:f.path.join("."),value:f.old})),
  }));
}
export function actionFieldsPreserved(constraints: Constraint[], replacement: any) {
  return Array.isArray(replacement) && replacement.length===constraints.length &&
    constraints.every((c,i)=>constrained(c.preserved,replacement[i],c.fields) &&
      c.fields.filter(f=>f.mustPreserve).every(f=>equal(f.old,f.path.reduce((v,k)=>v?.[k],replacement[i]))));
}
