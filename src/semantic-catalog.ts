import { expandWorld } from "./world-generator";
export { worldAction } from "./world-generator";
import { z } from "zod";
import { worldCatalog, assetForKey, keyForAsset } from "./asset-registry";
export { worldCatalog, keyForAsset } from "./asset-registry";
const catalogKeys = worldCatalog.map((a) => a.key) as [string, ...string[]];
const coord = z.number().min(-100000).max(100000),
  tag = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,23}$/),
  step = z.number().min(-100).max(100);
export const placeAction = z
  .object({
    op: z.literal("place"),
    key: z.union([z.enum(catalogKeys), z.string().uuid()]),
    p: z.tuple([coord, coord, coord]),
    tag: tag.optional(),
    relativeTo: tag.optional(),
    name: z.string().trim().min(1).max(56).optional(),
    size: z.number().min(0.05).max(30).optional(),
    yaw: z.number().min(-360).max(360).optional(),
    repeat: z
      .object({
        count: z.number().int().min(2).max(12),
        step: z.tuple([step, step]),
      })
      .strict()
      .optional(),
  })
  .strict();
export const worldGuide = `Place assets via {"op":"place","key":catalogKeyOrProjectModelUUID,"p":[x,y,z]}, optional name, tag, relativeTo (earlier tag), size, yaw degrees, repeat:{count:2..12,step:[dx,dz]}. Shipped pivots at ground (+Z front); imported origin/facing can be unknown. Catalog sizes are approximate, not measured collision. Use real models, procedural geometry, or explicitly label simple proxies "Blockout: <subject>" / "Блокаут: <объект>". Groups/names alone never imply detail. World: {"op":"world","seed":<int>,"size":<16..48 step4>,"biome":"temperate"|"boreal"|"arid","relief":<0..4>,"water":bool,"roads":bool,"trees":<0..18>,"buildings":<0..3>,"p"?:[x,y,z]}. One static 3D terrain; no overlapping floors; road at central Z=0, lakes above recessed physical ground. Expands to separate ordinary edits and counts toward 25; add gameplay separately.`;
export function expandPlaces(actions: any[]) {
  const anchors = new Map<string, number[]>(),
    out: any[] = [];
  for (const a of actions) {
    if (a.op === "world") {
      out.push(...expandWorld(a, worldCatalog));
    } else if (a.op !== "place") {
      out.push(a);
    } else {
      const v = placeAction.parse(a),
        model = assetForKey(v.key) ?? keyForAsset(v.key);
      const anchor = v.relativeTo ? anchors.get(v.relativeTo) : [0, 0, 0];
      if (!anchor) throw Error("Unknown placement tag: " + v.relativeTo);
      const p = v.p.map((n, i) => n + anchor[i]),
        size = v.size ?? 1;
      if (v.tag) {
        if (anchors.has(v.tag))
          throw Error("Duplicate placement tag: " + v.tag);
        anchors.set(v.tag, p);
      }
      const count = v.repeat?.count ?? 1,
        [dx, dz] = v.repeat?.step ?? [0, 0];
      if (count > 1 && Math.hypot(dx, dz) < 0.05)
        throw Error("Repeated placements must be spaced apart");
      for (let i = 0; i < count; i++) {
        const pos = [p[0] + i * dx, p[1], p[2] + i * dz];
        if (pos.some((n) => Math.abs(n) > 100000))
          throw Error("Placement outside the supported scene");
        out.push({
          op: "create",
          kind: "Model",
          name:
            (v.name || model?.name || "Imported model") +
            (count > 1 ? " " + (i + 1) : ""),
          asset: model?.id ?? v.key,
          p: pos,
          r: [0, v.yaw ?? 0, 0],
          s: [size, size, size],
        });
      }
    }
    if (out.length > 25)
      throw Error("A plan supports at most 25 expanded actions");
  }
  return out;
}
const tokens = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .match(/[\p{L}\p{N}]+/gu) ?? [];
// Only enforce catalog mismatches for authored detailed world subjects. A
// generic category like "equipment", a simple "crate", or a gameplay marker
// does not by itself promise a detailed model.
const detailedSubjects = worldCatalog
  .filter((a) => a.spawn)
  .map((a) => ({
    labels: new Set([a.key, ...a.aliases, ...a.tags].flatMap(tokens)),
  }));
// Explicit per-object scope, not a blanket exception for a word like "prototype"
// anywhere in the request, or the presence of *another* group or roof in the plan.
const marked = (name: string) =>
  /^(?:blockout|greybox|graybox|placeholder|блокаут|заглушка)\s*[:·—-]\s*\S/iu.test(
    name,
  );
// A source made of a single generated box is still just a box, regardless of
// the enclosing kind or the name the model gives it.
function primitive(a:any):"Cube"|"Sphere"|undefined {
  if(a?.op!=="create")return;
  if(a.kind==="Cube" || a.kind==="Sphere")return a.kind;
  if(a.kind==="Model" && a.mesh?.parts?.length===1) {
    const k=a.mesh.parts[0].shape;
    if(k==="box")return "Cube";
    if(k==="sphere")return "Sphere";
  }
}
export function checkSemanticProxies(actions: any[], _request?: string) {
  for (const a of actions) {
    if (!primitive(a) || !a.name || marked(a.name) || a.sprite2d || a.tilemap2d)
      continue;
    const end = tokens(a.name)
      .filter((t) => !/^\d+$/.test(t))
      .at(-1);
    // A parent-scoped piece or functional primitive remains a primitive and is
    // disclosed as such; an unrelated Group never exempts a different row.
    if (
      a.parent ||
      (a.role && a.role !== "None") ||
      a.rpg ||
      a.door ||
      a.trigger
    )
      continue;
    if (end && detailedSubjects.some((s) => s.labels.has(end)))
      throw Error(
        "Use a place action for " +
          a.name +
          ', a project model, or mark this primitive explicitly as "Blockout: ' +
          a.name +
          '". A primitive is not that model.',
      );
  }
}
// Unknown/free-form labels (e.g. "Car") may legitimately describe blockouts,
// game mechanics or art made with primitives. Don't guess semantics: record
// the actual visual representation independently of the provider's prose.
export function describePlanGeometry(
  message: string,
  actions: any[],
  request: string,
) {
  const rows = actions.filter(
    (a) => primitive(a) && !a.sprite2d && !a.tilemap2d,
  );
  const ru = /[а-яё]/iu.test(request);
  const modeled = actions.filter(a=>a.op==="create" && a.kind==="Model" && a.mesh?.parts && !primitive(a));
  if(modeled.length) {
    const parts=modeled.reduce((n,a)=>n+a.mesh.parts.length,0);
    message += "\n\n" + (ru?"Процедурные модели: ":"Procedural models: ") + modeled.length +
      (ru?", деталей: ":", parts: ") + parts + ".";
  }
  if (!rows.length) return message;
  const counts = new Map<string, number>();
  for (const a of rows) counts.set(primitive(a)!, (counts.get(primitive(a)!) ?? 0) + 1);
  const names = rows
    .slice(0, 3)
    .map((a) => String(a.name || a.kind).slice(0, 40))
    .join(", ");
  return (
    message +
    "\n\n" +
    (ru ? "Геометрия плана: " : "Plan geometry: ") +
    [...counts].map(([k, n]) => n + " × " + k).join(", ") +
    (ru
      ? ". Примитивы, не детальные модели: "
      : ". Primitives, not detailed models: ") +
    names +
    (rows.length > 3 ? " …" : "") +
    "."
  );
}
