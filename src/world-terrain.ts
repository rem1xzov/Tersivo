import { z } from "zod";

const seed = z.number().int().min(0).max(0xffffffff);
export const terrainSchema = z
  .object({
    seed,
    size: z.number().int().min(16).max(48).multipleOf(4),
    biome: z.enum(["temperate", "boreal", "arid"]),
    relief: z.number().min(0).max(4),
    water: z.boolean().default(false),
    roads: z.boolean().default(true),
    buildings: z.number().int().min(0).max(3).default(0),
  })
  .strict();
export const terrainProps = { terrain: terrainSchema.nullable().optional() };
export type Terrain = z.infer<typeof terrainSchema>;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Integer hash, no global RNG/time or platform-dependent state.
export function terrainHash(seed: number, x: number, z: number) {
  let n = (seed ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(z, 0x85ebca77)) | 0;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function noise(seed: number, x: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(z),
    fx = smooth(0, 1, x - i),
    fz = smooth(0, 1, z - j);
  return mix(
    mix(terrainHash(seed, i, j), terrainHash(seed, i + 1, j), fx),
    mix(terrainHash(seed, i, j + 1), terrainHash(seed, i + 1, j + 1), fx),
    fz,
  );
}
export function basin(c: Terrain) {
  return {
    x: 0.26 * c.size,
    z: -0.3 * c.size,
    r: 0.14 * c.size,
    waterY: -0.36,
  };
}
// Site centers face the road (-Z). The pad and all connecting lanes are leveled.
export function sites(c: Terrain) {
  const spacing = c.size * 0.23;
  return Array.from({ length: c.buildings || 0 }, (_, i) => ({
    x: (i - ((c.buildings || 0) - 1) / 2) * spacing,
    z: Math.max(3.35, c.size * 0.215),
    yaw: 180,
  }));
}
export const ROAD_HALF = 1.2;
function reliefAt(c: Terrain, x: number, z: number) {
  const s = c.size,
    b = basin(c),
    distance = Math.hypot(x - b.x, z - b.z);
  // Two octaves, predominantly smooth and never steeper than typical walkable slopes.
  let h =
    c.relief *
    (0.67 * noise(c.seed, x / (s * 0.31), z / (s * 0.31)) +
      0.33 * noise(c.seed + 1, x / (s * 0.17), z / (s * 0.17))) *
    0.95;
  // A soft lowland through the center, with an intentionally flat southern village pad.
  const pad = Math.max(0, Math.abs(x) - s * 0.32, z - s * 0.32, -z);
  const spine = smooth(2, Math.max(4, s * 0.18), Math.abs(z));
  h *= Math.min(spine, smooth(0, Math.max(2, s * 0.1), pad));
  // Unlike a blue object on a floor, the lake is a genuine recessed basin. A
  // nonzero basin depth is retained with relief=0, if explicitly requested.
  if (c.water) {
    const t = smooth(b.r * 0.34, b.r * 1.12, distance);
    h = mix(-1.25, t > 0 ? h : 0, t);
  }
  return Math.round(h * 10000) / 10000;
}
// Cannon heightfield local X,Y,Z maps to world X,-Z,Y. Cell diagonals in
// render, sample and cannon share the *same* lower/upper triangular surface.
export function terrainGrid(c: Terrain) {
  const half = c.size / 2,
    n = c.size + 1;
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => reliefAt(c, i - half, half - j)),
  );
}
export function terrainHeight(
  c: Terrain,
  x: number,
  z: number,
  grid?: number[][],
): number | null {
  const n = c.size,
    h = n / 2,
    u = x + h,
    v = h - z;
  if (
    !Number.isFinite(u) ||
    !Number.isFinite(v) ||
    u < 0 ||
    u > n ||
    v < 0 ||
    v > n
  )
    return null;
  const i = Math.min(n - 1, Math.floor(u)),
    j = Math.min(n - 1, Math.floor(v)),
    fx = u - i,
    fz = v - j;
  const read = (x: number, y: number) =>
    grid ? grid[x][y] : reliefAt(c, x - h, h - y);
  const a = read(i, j),
    b = read(i + 1, j),
    d = read(i, j + 1);
  return fx + fz <= 1
    ? a + (b - a) * fx + (d - a) * fz
    : read(i + 1, j + 1) +
        (d - read(i + 1, j + 1)) * (1 - fx) +
        (b - read(i + 1, j + 1)) * (1 - fz);
}
export function terrainBounds(c: Terrain) {
  const h = terrainGrid(c).flat(),
    d = c.size / 2;
  return {
    min: [-d, Math.min(-1.52, ...h), -d],
    max: [d, Math.max(...h) + 0.045, d],
  };
}
export function terrainEvidence(o: any) {
  const c = o.terrain as Terrain,
    h = c.size / 2;
  return {
    seed: c.seed,
    size: c.size,
    biome: c.biome,
    relief: c.relief,
    water: c.water,
    roads: c.roads,
    buildings: c.buildings,
    surface:
      "Static triangular heightfield; water is a visual surface over colliding basin ground.",
    ...(c.roads
      ? {
          mainRoad: {
            start: [o.p[0] - h, o.p[1], o.p[2]],
            end: [o.p[0] + h, o.p[1], o.p[2]],
            width: ROAD_HALF * 2,
          },
        }
      : {}),
    ...(c.water
      ? {
          waterPlaneY: o.p[1] + basin(c).waterY,
          basinCenter: [o.p[0] + basin(c).x, o.p[2] + basin(c).z],
        }
      : {}),
  };
}
export function validateTerrain(id: number, o: any, items: Map<number, any>) {
  if (o.terrain) {
    if (
      o.kind !== "Floor" ||
      o.parent ||
      (o.body ?? "Static") !== "Static" ||
      o.r.some((x) => x !== 0) ||
      (o.s && o.s.some((x) => x !== 1)) ||
      (o.role && o.role !== "None") ||
      o.script ||
      o.collider3d ||
      o.tilemap2d ||
      o.sprite2d ||
      o.door
    )
      throw Error(
        "Terrain needs a static root Floor with unit scale, zero rotation and no role, script or other collider.",
      );
    for (const [key, row] of items)
      if (key !== id && (row.terrain || row.camera2d))
        throw Error("Only one terrain is supported per 3D level.");
  }
  if (
    o.camera2d &&
    [...items.entries()].some(([key, row]) => key !== id && row.terrain)
  )
    throw Error("Only one terrain is supported per 3D level.");
}
