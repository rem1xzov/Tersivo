import { z } from "zod";

// Authoring addresses (x,row) are top-left; world coordinates originate at the
// bottom-left of the grid. A legacy single layer is read without rewriting
// projects on load. Collision and drawing project the same source of truth.
export const MAX_LAYERS = 4;
const grid = z
  .array(z.string().regex(/^[#.]{1,32}$/))
  .min(1)
  .max(32)
  .refine(
    (rows) => rows.every((r) => r.length === rows[0].length),
    "Tile rows must have the same width",
  );
const size = z.number().min(0.25).max(4);
export const tileLayer = z
  .object({
    name: z.string().trim().min(1).max(32),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
    solid: z.boolean(),
    cells: grid,
  })
  .strict();
export type TileLayer = z.infer<typeof tileLayer>;
export const tilemap = z.union([
  z.object({ size, cells: grid }).strict(),
  z
    .object({ size, layers: z.array(tileLayer).min(1).max(MAX_LAYERS) })
    .strict()
    .refine(
      ({ layers }) =>
        layers.every(
          (l) =>
            l.cells.length === layers[0].cells.length &&
            l.cells[0]?.length === layers[0].cells[0]?.length,
        ),
      "Tile layers must share one grid size",
    ),
]);
export type Tilemap = z.infer<typeof tilemap>;
export const BASE_COLOR = "#34786f";
export function tileLayers(map: Tilemap, color?: string): TileLayer[] {
  return "layers" in map
    ? map.layers
    : [
        {
          name: "Ground",
          color: color || BASE_COLOR,
          solid: true,
          cells: map.cells,
        },
      ];
}
// Explicit cell lookup: summary pages intentionally omit dense grids.
export const tileWindow = z
  .object({
    id: z.number().int().positive(),
    layer: z
      .number()
      .int()
      .min(0)
      .max(MAX_LAYERS - 1),
    x: z.number().int().min(0).max(31).default(0),
    row: z.number().int().min(0).max(31).default(0),
    width: z.number().int().min(1).max(16).default(16),
    height: z.number().int().min(1).max(16).default(16),
  })
  .strict();
export function readTileWindow(
  map: Tilemap,
  q: z.infer<typeof tileWindow>,
  color?: string,
) {
  const layer = tileLayers(map, color)[q.layer];
  if (!layer || q.x >= layer.cells[0].length || q.row >= layer.cells.length)
    throw Error("Tile window is outside the tilemap.");
  return {
    id: q.id,
    layer: q.layer,
    name: layer.name,
    color: layer.color,
    solid: layer.solid,
    x: q.x,
    row: q.row,
    cells: layer.cells
      .slice(q.row, q.row + q.height)
      .map((line) => line.slice(q.x, q.x + q.width)),
  };
}
export function tileSummary(map: Tilemap) {
  const layers = tileLayers(map);
  return {
    rows: layers[0].cells.length,
    columns: layers[0].cells[0].length,
    size: map.size,
    layers: layers.map((l) => ({ name: l.name, solid: l.solid })),
  };
}
// Cardinal mask names match canvas rows, not +Y world units.
export const NORTH = 1,
  EAST = 2,
  SOUTH = 4,
  WEST = 8;
export function tileMask(cells: string[], x: number, row: number) {
  return (
    (cells[row - 1]?.[x] === "#" ? NORTH : 0) |
    (cells[row]?.[x + 1] === "#" ? EAST : 0) |
    (cells[row + 1]?.[x] === "#" ? SOUTH : 0) |
    (cells[row]?.[x - 1] === "#" ? WEST : 0)
  );
}
export function mergedCells(map: Tilemap, collisionOnly: boolean) {
  const all = tileLayers(map),
    use = all.filter((l) => !collisionOnly || l.solid);
  if (use.length === 1) return use[0].cells;
  return all[0].cells.map((row, y) =>
    Array.from(row, (_, x) =>
      use.some((l) => l.cells[y][x] === "#") ? "#" : ".",
    ).join(""),
  );
}
export function resizeCells(cells: string[], w: number, h: number) {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    w > 32 ||
    h < 1 ||
    h > 32
  )
    throw Error("Invalid tile grid size.");
  // Keep the grid origin at the bottom-left even when its height changes.
  return Array.from({ length: h }, (_, i) =>
    (cells[i + cells.length - h] || "").slice(0, w).padEnd(w, "."),
  );
}
export function paintCell(
  cells: string[],
  x: number,
  row: number,
  fill: boolean,
) {
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(row) ||
    x < 0 ||
    row < 0 ||
    row >= cells.length ||
    x >= cells[row].length
  )
    return false;
  const s = cells[row],
    value = fill ? "#" : ".";
  if (s[x] === value) return false;
  cells[row] = s.slice(0, x) + value + s.slice(x + 1);
  return true;
}
