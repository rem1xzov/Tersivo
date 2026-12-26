import type { editAction } from "./harness-schema";
import type { z } from "zod";

// Authority, not a second schema: editAction checks types and shapes; Scene.batch's
// disposable preview additionally checks kind, physics, nesting and asset constraints.
// New schema fields do not silently become permissions in a selected-object request.
const appearance = new Set(["name", "p", "r", "s", "color", "metalness", "roughness", "intensity", "light"]);
const components = new Set(["tags","mesh", "timeline", "spin", "body", "mass", "bounce", "role", "speed", "trigger", "door",
  "rpg", "character3d", "collider3d", "sprite2d", "tilemap2d", "camera2d", "animation", "feedback", "terrain"]);
// Sending the bounded authored config prevents a partial model reply from
// silently erasing omitted component options. Oversized components are read-only
// for this request; use the inspector for those, not a guessed reconstruction.
const utf8 = new TextEncoder();
export function describeComponents(row: any) {
  const values: Record<string, unknown> = {}, omitted: string[] = [];
  let budget = 1200;
  for (const key of components) {
    if (row[key] == null) continue;
    const cost = utf8.encode(JSON.stringify(row[key])).length + key.length + 8;
    if (cost > 480 || cost > budget) { omitted.push(key); continue; }
    values[key] = row[key]; budget -= cost;
  }
  return { values, omitted };
}
const childKinds = new Set(["Cube", "Sphere", "Group", "Model"]);
type Action = z.infer<typeof editAction>;
type Asset = { id: string; type: string; name: string };
export function listedSelectionAssets(catalog: Asset[], assets: Record<string, any>) {
  // Avoid path/byte disclosure, including in hand-authored project metadata.
  const entries = catalog.filter(x => ["Model", "Texture"].includes(x.type) && assets?.[x.id]?.type === x.type);
  return { entries: entries.slice(0, 16).map(({ id, type, name }) => ({
    id, type, name: String(name).split(/[\\/]/).at(-1)?.slice(0, 48) || type,
  })), omitted: Math.max(0, entries.length - 16) };
}
export function checkSelectionActions(actions: Action[], context: {
  focus: { id: number; kind: string; components?: ReturnType<typeof describeComponents> };
  children: { id: number; kind: string; components?: ReturnType<typeof describeComponents> }[];
  assets: { entries: Asset[] };
}) {
  const targets = new Map([context.focus, ...context.children].map(o => [o.id, o]));
  const assets = new Map(context.assets.entries.map(x => [x.id, x.type]));
  let requiresReview = false;
  function deny(): never { throw Error("Plan would edit outside the selected object. Nothing was changed."); }
  for (const a of actions) {
    if (a.op === "delete") deny();
    const creating = a.op === "create";
    if (creating ? !childKinds.has(a.kind) || a.parent !== context.focus.id : !targets.has(a.id)) deny();
    const target = creating ? undefined : targets.get(a.id);
    const kind = creating ? a.kind : target?.kind;
    // Editing an existing child or introducing/swapping assets or behaviour is
    // broader than the previous visual-only mode: keep it behind explicit review.
    if (!creating && a.id !== context.focus.id) requiresReview = true;
    const keys = Object.keys(a).filter(k => !(creating
      ? ["op", "kind", "parent"].includes(k) : ["op", "id"].includes(k)));
    if (!creating && !keys.length) deny();
    if (creating && kind === "Model" && !a.asset && !a.mesh) deny();
    for (const k of keys) {
      if (appearance.has(k)) continue;
      if (components.has(k)) {
        if (target?.components?.omitted.includes(k)) deny();
        requiresReview = true; continue;
      }
      if (k === "asset" && kind === "Model" && assets.get(a.asset!) === "Model") { requiresReview = true; continue; }
      if (k === "texture" && (a.texture === null || assets.get(a.texture!) === "Texture")) { requiresReview = true; continue; }
      deny();
    }
  }
  return requiresReview;
}
