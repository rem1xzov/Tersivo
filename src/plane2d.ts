import { z } from "zod";
const integer = (min: number, max: number) =>
  z.number().int().min(min).max(max);
export const props2d = {
  camera2d: z
    .object({ height: z.number().min(2).max(64) })
    .strict()
    .nullable()
    .optional(),
  sprite2d: z
    .object({
      columns: integer(1, 16),
      rows: integer(1, 16),
      frames: integer(1, 256),
      fps: integer(1, 30),
    })
    .strict()
    .refine((v) => v.frames <= v.columns * v.rows, {
      message: "More frames than atlas cells",
    })
    .nullable()
    .optional(),
  tilemap2d: z
    .object({
      cells: z
        .array(z.string().regex(/^[.#]{1,32}$/))
        .min(1)
        .max(32),
      size: z.number().min(0.25).max(4),
    })
    .strict()
    .refine((v) => v.cells.every((r) => r.length === v.cells[0].length), {
      message: "Tile rows must have the same width",
    })
    .nullable()
    .optional(),
};
export function validate2D(id, o, items) {
  if (o.camera2d) {
    if (
      o.kind !== "Camera" ||
      o.parent ||
      (o.p && o.p[2] <= 0.1) ||
      o.r.some((x) => x !== 0)
    )
      throw Error(
        "2D camera must be a root camera at positive Z with zero rotation",
      );
    for (const [other, row] of items)
      if (other !== id && row.camera2d)
        throw Error("Only one 2D camera is allowed per scene");
  }
  if (o.sprite2d && (o.kind !== "Cube" || o.tilemap2d))
    throw Error("2D sprite requires a cube without a tilemap");
  if (o.tilemap2d) {
    if (
      o.kind !== "Cube" ||
      o.parent ||
      o.body !== "Static" ||
      o.r.some((x) => x !== 0) ||
      (o.s && o.s.some((x) => x !== 1)) ||
      (o.p && o.p[2] !== 0) ||
      (o.role && o.role !== "None") ||
      o.script
    )
      throw Error(
        "Tilemap requires a static root cube at Z 0, unit scale and no rotation, role or script",
      );
    let count = 1;
    for (const [other, row] of items)
      if (other !== id && row.tilemap2d) count++;
    if (count > 8) throw Error("At most eight tilemaps per scene");
  }
}
// Greedy merging of adjacent filled cells with equal horizontal spans. Coordinates
// are bottom-left local grid units; authoring text is read top row first.
export function tileRects(cells: string[]) {
  const result = [],
    active = new Map();
  for (let y = 0; y < cells.length; y++) {
    const row = cells[cells.length - 1 - y];
    const keep = new Set();
    for (let x = 0; x < row.length;) {
      if (row[x] !== "#") {
        x++;
        continue;
      }
      const start = x;
      while (x < row.length && row[x] === "#") x++;
      const w = x - start,
        key = `${start}/${w}`;
      keep.add(key);
      let rect = active.get(key);
      if (!rect) {
        rect = { x: start, y, w, h: 0 };
        result.push(rect);
        active.set(key, rect);
      }
      rect.h++;
    }
    for (const key of active.keys()) if (!keep.has(key)) active.delete(key);
  }
  return result;
}
