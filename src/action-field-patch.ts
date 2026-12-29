import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { sceneEdits } from "./scene-contract";
import type { lockActionFields } from "./action-field-correction";

// A correction is not a general JSON patch. The server holds the unchanged
// draft locally; only existing scalar leaves rejected by its actual edit
// validator AND covered by the original action lock can receive a write.
type Lock = NonNullable<ReturnType<typeof lockActionFields>>;
type Slot = { index: number; path: string; parts: string[]; schema: z.ZodType; removable: boolean };
type Draft = { original: unknown[]; slots: Slot[] };
const MAX_FIELDS = 8;
const forbidden = new Set(["__proto__", "prototype", "constructor"]);
const unwrap = (s: z.ZodType): z.ZodType =>
  s instanceof z.ZodOptional || s instanceof z.ZodNullable ? unwrap(s.unwrap()) : s;
const scalar = (v: unknown) => v === null || ["string","number","boolean"].includes(typeof v);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function leafAt(schema: z.ZodType, raw: any, path: (string|number)[]) {
  let removable = false;
  for (const key of path) {
    const node = unwrap(schema);
    if (typeof key === "string" && !forbidden.has(key) && node instanceof z.ZodObject &&
        record(raw) && Object.hasOwn(raw,key) && Object.hasOwn(node.shape,key)) {
      schema = node.shape[key] as z.ZodType;
      removable = schema instanceof z.ZodOptional;
    } else if (typeof key === "number" && Number.isSafeInteger(key) && key >= 0 &&
        Array.isArray(raw) && key < raw.length && Object.hasOwn(raw,key) &&
        (node instanceof z.ZodTuple || node instanceof z.ZodArray)) {
      schema = (node instanceof z.ZodTuple ? node.def.items[key] : node.element) as z.ZodType;
      if (!schema) return;
      removable = false; // never splice/reorder indices or leave sparse arrays
    } else return;
    raw = raw[key];
  }
  const node = unwrap(schema);
  if (!scalar(raw) || !(node instanceof z.ZodNumber || node instanceof z.ZodString ||
      node instanceof z.ZodBoolean || node instanceof z.ZodEnum)) return;
  return { schema, removable };
}

export function prepareFieldPatch(actions: any[], locks: Lock): Draft | undefined {
  const slots: Slot[] = [];
  for (const [index,a] of actions.entries()) {
    // lockActionFields has already proven create/set, kind/ID and action count.
    const schema = a.op === "create" ? sceneEdits.variants[0] : sceneEdits.variants[1];
    const valid = schema.safeParse(a);
    if (valid.success) continue;
    for (const issue of valid.error.issues) {
      if (!issue.path.length || issue.path.some(k=>typeof k !== "string" && typeof k !== "number")) return;
      const path = issue.path as (string|number)[];
      const parts = path.map(String);
      if (["op","kind","id","script","parent"].includes(parts[0]) ||
          !locks[index].fields.some(s=>!s.mustPreserve && s.path.length<=parts.length &&
            s.path.every((part,i)=>part===parts[i]))) return;
      const leaf = leafAt(schema,a,path);
      if (!leaf) return; // aliases, unknown keys, missing fields, structural/refinement errors: use full locked correction
      const dotted = parts.join(".");
      if (!slots.some(s=>s.index===index && s.path===dotted)) {
        if (slots.length>=MAX_FIELDS) return;
        slots.push({index,path:dotted,parts,...leaf});
      }
    }
  }
  if (slots.length) return {original:structuredClone(actions), slots};
}

export const fieldPatchHint = (draft: Draft) => draft.slots.map(({index,path,removable}) =>
  ({index,path,...(removable?{removable:true}:{})}));

export function applyFieldPatch(draft: Draft, changes: unknown): unknown[] {
  const fail = (): never => {throw Error("Return one field patch per listed slot with a valid value, or remove:true only for a removable slot.");};
  if (!Array.isArray(changes) || changes.length !== draft.slots.length) return fail();
  const result = structuredClone(draft.original);
  const seen = new Set<Slot>();
  for (const change of changes) {
    if (!record(change) || !Object.hasOwn(change,"index") || !Object.hasOwn(change,"path") ||
        Object.keys(change).length!==3) return fail();
    const slot = draft.slots.find(s=>s.index===change.index && s.path===change.path);
    if (!slot || seen.has(slot)) return fail();
    seen.add(slot);
    // Traverse the validator's retained path, never split or trust model input.
    let parent: any = result[slot.index];
    for (const key of slot.parts.slice(0,-1)) parent=parent[key];
    const key = slot.parts.at(-1)!;
    if (Object.hasOwn(change,"remove") && change.remove===true && slot.removable) delete parent[key];
    else if (Object.hasOwn(change,"value") && scalar(change.value) && slot.schema.safeParse(change.value).success)
      parent[key]=change.value;
    else return fail();
  }
  // Successful individual checks don't guarantee that object refinements pass.
  // The caller also runs the earlier field lock and the complete planner/Review flow.
  if (!result.every(action=>sceneEdits.action.safeParse(action).success)) return fail();
  return result;
}

// Legacy providers may send complete actions. For an eligible leaf repair those
// actions must be byte-for-value equivalent to a lawful field patch, including
// siblings inside arrays that the original section-level lock treats as a unit.
export function fullReplyMatchesPatch(draft: Draft, actions: unknown): boolean {
  if (!Array.isArray(actions) || actions.length!==draft.original.length) return false;
  const changes = [];
  for (const {index,path,parts,removable} of draft.slots) {
    let v=actions[index];
    for (const k of parts.slice(0,-1)) {
      if (!v || typeof v!=="object" || !Object.hasOwn(v,k)) return false;
      v=v[k];
    }
    const last=parts.at(-1)!;
    if (!v || typeof v!=="object") return false;
    if (Object.hasOwn(v,last)) changes.push({index,path,value:v[last]});
    else if (removable) changes.push({index,path,remove:true});
    else return false;
  }
  return isDeepStrictEqual(applyFieldPatch(draft,changes),actions);
}
