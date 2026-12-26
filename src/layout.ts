import { z } from "zod";
import { entityId, sceneVec3 } from "./scene-values";

const common = {
  op: z.literal("layout"),
  ids: z.array(entityId).min(2).max(25),
};
const axis = z.enum(["x", "y", "z"]);
export const layoutAction = z.union([
  z.object({ ...common, axis, mode: z.enum(["align", "distribute"]) }).strict(),
  z.object({
    ...common, axis, mode: z.enum(["shift", "step"]),
    amount: z.number().finite().min(-1e6).max(1e6).refine(n => n !== 0),
  }).strict(),
  z.object({
    ...common, ids: common.ids.max(24), mode: z.literal("group"),
    name: z.string().trim().min(1).max(64).optional(),
  }).strict(),
]);

type Row = { id: number; parent?: number | null; p: number[] };

// Read a single snapshot. Never overwrite another transform in the same batch.
export function layoutEdits(rows: Row[], action: z.infer<typeof layoutAction>, nextId?: number) {
  const parsed = layoutAction.parse(action);
  const { ids, mode } = parsed;
  if (new Set(ids).size !== ids.length) throw Error("Duplicate layout target.");
  const byId = new Map(rows.map(row => [row.id, row]));
  const targets = ids.map(id => {
    const row = byId.get(id);
    if (!row) throw Error("Selected object no longer exists.");
    return row;
  });
  if (targets.some(row => (row.parent || 0) !== (targets[0].parent || 0)))
    throw Error("Choose objects with the same parent.");
  if (parsed.mode === "group") {
    // Identity rotation and scale make this a translation in the common
    // parent's space, including under nonuniform or zero ancestor scales.
    const pivot = targets[0];
    const parent = entityId.parse(nextId);
    if (byId.has(parent)) throw Error("Group ID already exists.");
    return [
      { op: "create", kind: "Group", name: parsed.name ?? "Group",
        parent: pivot.parent ?? null, p: [...pivot.p] },
      ...targets.map(row => ({
        op: "set", id: row.id, parent,
        p: sceneVec3.parse(row.p.map((n,k) => n - pivot.p[k])),
      })),
    ];
  }
  const k = "xyz".indexOf(parsed.axis);
  if (mode === "distribute") {
    if (targets.length < 3) throw Error("Select at least three objects.");
    targets.sort((a,b) => a.p[k] - b.p[k] || a.id - b.id);
  }
  const last = targets.length - 1;
  const start = targets[0].p[k], end = targets[last].p[k];
  if (mode === "distribute" && start === end)
    throw Error("Move the endpoints apart first.");
  return targets.flatMap(({ id, p }, i) => {
    if ((!i && mode !== "shift") || (mode === "distribute" && i === last)) return [];
    const next = [...p];
    switch (parsed.mode) {
      case "shift": next[k] += parsed.amount; break;
      case "step": next[k] = start + i * parsed.amount; break;
      case "align": next[k] = start; break;
      case "distribute": next[k] = start + (end - start) * (i / last); break;
    }
    sceneVec3.parse(next);
    return Math.fround(next[k]) === Math.fround(p[k]) ? [] : [{ op: "set" as const, id, p: next }];
  });
}

export function resolveLayout(rows: () => Row[], actions: any[], nextId?: number) {
  if (!actions.some(a => a.op === "layout")) return actions;
  if (actions.length !== 1) throw Error("Use layout alone in a batch or stage.");
  const edits = layoutEdits(rows(), actions[0], nextId);
  if (!edits.length) throw Error("Objects already arranged.");
  return edits;
}
