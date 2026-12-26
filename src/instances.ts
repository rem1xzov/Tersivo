// Links live in the project, never in the runtime row or provider input.
// Slots follow the prefab's stable breadth-first object order.
import { isDeepStrictEqual as equal } from "node:util";
import { sceneVec3, entityId } from "./scene-values";

const references = new Set([
  "object",
  "distance",
  "send",
  "remove",
  "setPosition",
  "setRotation",
  "setScale",
]);

// Rewrite only a direct game API's literal target. Leave comments, ordinary
// numbers, strings, computed IDs, message payloads and shared resource keys alone.
export function remapScript(source: string, ids: Map<number, number>) {
  if (!source) return source;
  const ts = require("typescript") as typeof import("typescript");
  const file = ts.createSourceFile(
    "behavior.ts",
    source,
    ts.ScriptTarget.Latest,
    true,
  );
  const edits: [number, number, string][] = [];
  function visit(n: import("typescript").Node) {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const access = n.expression,
        arg = n.arguments[0];
      if (
        ts.isIdentifier(access.expression) &&
        access.expression.text === "game" &&
        references.has(access.name.text) &&
        arg &&
        ts.isNumericLiteral(arg)
      ) {
        const target = ids.get(Number(arg.text));
        if (target !== undefined)
          edits.push([arg.getStart(file), arg.end, String(target)]);
      }
    }
    ts.forEachChild(n, visit);
  }
  visit(file);
  for (const [a, b, value] of edits.reverse())
    source = source.slice(0, a) + value + source.slice(b);
  return source;
}

function mapped(row, ids: Map<number, number>) {
  return {
    ...row,
    id: ids.get(row.id),
    parent: ids.get(row.parent) ?? row.parent,
    ...(row.script ? { script: remapScript(row.script, ids) } : {}),
  };
}

export function insertTrees(
  scene,
  rows,
  offset: number[],
  at?: number[],
  rewrite = true,
) {
  const ids = new Map<number, number>(
    rows.map((o, i) => [o.id, entityId.parse(scene.next + i)]),
  );
  const actions = rows.map((o) => {
    const { id, ...copy } = rewrite
      ? mapped(o, ids)
      : { ...o, parent: ids.get(o.parent) ?? o.parent };
    if (!ids.has(o.parent))
      copy.p = at ?? sceneVec3.parse(o.p.map((v, i) => v + offset[i]));
    return { op: "create", ...copy };
  });
  scene.batch(actions);
  return ids;
}

export function copyObjects(project, ids: number[], offset: number[]) {
  const rows = project.scene.rows(),
    picks = new Set(ids);
  if (!ids.length || picks.size !== ids.length || ids.length > 64)
    throw Error("Choose 1–64 distinct objects.");
  const selected = rows.filter((o) => picks.has(o.id));
  if (selected.length !== ids.length)
    throw Error("Selected object no longer exists.");
  // An explicitly picked descendant is copied exactly once, under its copy parent.
  const byId = new Map<number, any>(rows.map((o) => [o.id, o]));
  const forest = selected.filter((o) => {
    for (let p = o.parent; p; p = byId.get(p).parent)
      if (picks.has(p)) return false;
    return true;
  });
  for (const o of forest) {
    if (forest.length > 128)
      throw Error("A copy can contain at most 128 objects.");
    forest.push(...rows.filter((child) => child.parent === o.id));
  }
  if (forest.some((o) => o.role === "Player"))
    throw Error("Cannot duplicate the player.");
  const map = insertTrees(project.scene, forest, sceneVec3.parse(offset));
  const level = project.doc.current;
  for (const prefab of project.doc.prefabs) {
    for (const link of [...(prefab.instances ?? [])]) {
      if (link.level === level && link.ids.every((id) => map.has(id)))
        prefab.instances.push({
          level,
          ids: link.ids.map((id) => map.get(id)),
        });
    }
  }
  return { id: map.get(forest[0].id), copies: Object.fromEntries(map) };
}

export function binding(prefab, level, ids: number[]) {
  if (ids.length !== prefab.objects.length || new Set(ids).size !== ids.length)
    throw Error("Invalid prefab binding.");
  (prefab.instances ??= []).push({ level, ids });
}

// A three-way merge preserves local component fields and transform axes.
// Variable-length lists (mesh parts, tiles, dialogue) are atomic values.
function inherit(base, local, next, key = ""): any {
  if (equal(local, base)) return next;
  if (equal(next, base)) return local;
  if (["p", "r", "s"].includes(key) && [base, local, next].every(Array.isArray))
    return local.map((n, i) => inherit(base[i], n, next[i]));
  if (
    [base, local, next].every(
      (v) => v && typeof v === "object" && !Array.isArray(v),
    )
  ) {
    const result = {};
    for (const k of new Set([
      ...Object.keys(base),
      ...Object.keys(local),
      ...Object.keys(next),
    ])) {
      const v = inherit(base[k], local[k], next[k], k);
      if (v !== undefined) result[k] = v;
    }
    return result;
  }
  return local;
}

export function intact(prefab, link, byId: Map<number, any>) {
  if (
    link.ids.length !== prefab.objects.length ||
    new Set(link.ids).size !== link.ids.length
  )
    return false;
  const map = new Map(prefab.objects.map((o, i) => [o.id, link.ids[i]]));
  return prefab.objects.every((o, i) => {
    const live = byId.get(link.ids[i]);
    return (
      live && live.kind === o.kind && (!i || live.parent === map.get(o.parent))
    );
  });
}

// Called on a disposable project transaction. The caller validates all affected
// levels before swapping anything into the live project.
export function publish(doc, prefab, root: number) {
  const source = prefab.instances?.find(
    (l) => l.level === doc.current && l.ids[0] === root,
  );
  if (!source) throw Error("Select a linked root of this prefab.");
  const indexes = new Map<string, Map<number, any>>(
    doc.levels.map((l) => [l.id, new Map(l.objects.map((o) => [o.id, o]))]),
  );
  const current = indexes.get(doc.current)!;
  const old = prefab.objects;
  const reverse = new Map<number, number>(
    old.map((o, i) => [source.ids[i], o.id]),
  );
  if (
    !intact(prefab, source, current) ||
    [...current.values()].some(
      (o) => reverse.has(o.parent) && !reverse.has(o.id),
    )
  )
    throw Error("Prefab structure changed. Save a new prefab.");
  const next = source.ids.map((id, i) => {
    const row = mapped(current.get(id), reverse);
    if (!i) {
      row.parent = null;
      row.p = old[0].p;
    }
    return row;
  });
  const changes = [];
  for (const link of prefab.instances) {
    const index = indexes.get(link.level);
    if (!index || !intact(prefab, link, index))
      throw Error("Invalid prefab binding.");
    if (link === source) continue;
    const map = new Map<number, number>(old.map((o, i) => [o.id, link.ids[i]]));
    link.ids.forEach((id, i) => {
      const local = index.get(id);
      const merged = inherit(mapped(old[i], map), local, mapped(next[i], map));
      if (!i) {
        merged.p = local.p;
        merged.parent = local.parent;
      }
      if (!equal(local, merged)) {
        changes.push({
          level: link.level,
          id,
          fields: [
            ...new Set([...Object.keys(local), ...Object.keys(merged)]),
          ].filter((k) => !equal(local[k], merged[k])),
        });
        index.set(id, merged);
      }
    });
  }
  for (const l of doc.levels) l.objects = [...indexes.get(l.id)!.values()];
  prefab.objects = next;
  return { id: root, changes };
}
