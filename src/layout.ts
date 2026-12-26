import { z } from "zod";
import { entityId } from "./scene-values";

export const layoutAction = z.object({
  op: z.literal("layout"),
  ids: z.array(entityId).min(2).max(25),
  axis: z.enum(["x", "y", "z"]),
  mode: z.enum(["align", "distribute"]),
}).strict();

type Row = { id: number; parent?: number | null; p: number[] };

// Read a single snapshot. Never overwrite another transform in the same batch.
export function layoutEdits(rows: Row[], action: z.infer<typeof layoutAction>) {
  const { ids, axis, mode } = layoutAction.parse(action);
  if (new Set(ids).size !== ids.length) throw Error("Duplicate layout target.");
  const byId = new Map(rows.map(row => [row.id, row]));
  const targets = ids.map(id => {
    const row = byId.get(id);
    if (!row) throw Error("Selected object no longer exists.");
    return row;
  });
  if (targets.some(row => (row.parent || 0) !== (targets[0].parent || 0)))
    throw Error("Choose objects with the same parent.");
  const k = "xyz".indexOf(axis);
  if (mode === "distribute") {
    if (targets.length < 3) throw Error("Select at least three objects.");
    targets.sort((a,b) => a.p[k] - b.p[k] || a.id - b.id);
  }
  const last = targets.length - 1;
  const start = targets[0].p[k], end = targets[last].p[k];
  if (mode === "distribute" && start === end)
    throw Error("Move the endpoints apart first.");
  return targets.flatMap(({ id, p }, i) => {
    if (!i || (mode === "distribute" && i === last)) return [];
    const next = [...p];
    next[k] = mode === "align" ? start : start + (end - start) * (i / last);
    return Math.fround(next[k]) === Math.fround(p[k]) ? [] : [{ op: "set" as const, id, p: next }];
  });
}

export function resolveLayout(rows: () => Row[], actions: any[]) {
  if (!actions.some(a => a.op === "layout")) return actions;
  if (actions.length !== 1) throw Error("Use layout alone in a batch or stage.");
  const edits = layoutEdits(rows(), actions[0]);
  if (!edits.length) throw Error("Objects already arranged.");
  return edits;
}
