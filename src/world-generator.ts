import { z } from "zod";
import {
  basin,
  sites,
  terrainSchema,
  terrainHeight,
  terrainHash,
  terrainGrid,
  ROAD_HALF,
} from "./world-terrain";
const coord = z.number().min(-10000).max(10000);
export const worldAction = terrainSchema
  .extend({
    op: z.literal("world"),
    trees: z.number().int().min(0).max(18).default(10),
    p: z.tuple([coord, coord, coord]).default([0, 0, 0]),
  })
  .strict();
// Models are referenced by stable catalog IDs. Every tree/building is a regular
// editable root mesh. No imported binary data or executable payload in a plan.
export function expandWorld(raw: unknown, catalog: readonly any[]) {
  const { op, trees, p, ...terrain } = worldAction.parse(raw),
    grid = terrainGrid(terrain),
    half = terrain.size / 2;
  const { x: lx, z: lz, r: lr, waterY } = basin(terrain);
  const out: any[] = [
    {
      op: "create",
      kind: "Floor",
      name: "Terrain · " + terrain.biome,
      p,
      r: [0, 0, 0],
      s: [1, 1, 1],
      body: "Static",
      bounce: 0,
      terrain,
    },
  ];
  const model = (
    key: string,
    name: string,
    x: number,
    z: number,
    yaw: number,
    scale: number,
    box: number[],
    offset: number[],
  ) => {
    const asset = catalog.find((c) => c.key === key)?.id;
    if (!asset) throw Error("Missing bundled world model: " + key);
    const y = terrainHeight(terrain, x, z, grid)!;
    out.push({
      op: "create",
      kind: "Model",
      name,
      asset,
      body: "Static",
      bounce: 0,
      p: [p[0] + x, p[1] + y, p[2] + z],
      r: [0, yaw, 0],
      s: [scale, scale, scale],
      collider3d: { parts: [{ shape: "box", size: box, offset }] },
    });
  };
  const village = sites(terrain);
  for (const [i, s] of village.entries()) {
    const key = terrainHash(terrain.seed, i, 790) < 0.42 ? "lodge" : "cottage";
    // Exterior-only footprint blocker. Does not advertise enterable rooms.
    model(
      key,
      (key === "lodge" ? "Lodge " : "Cottage ") + (i + 1),
      s.x,
      s.z,
      s.yaw,
      0.92,
      key === "lodge" ? [2.15, 2.1, 1.9] : [2.15, 1.7, 1.65],
      key === "lodge" ? [0, 1.05, 0] : [0, 0.85, 0],
    );
  }
  const candidates: any[] = [];
  for (let j = 0; j < Math.floor((terrain.size - 2.8) / 1.2); j++)
    for (let i = 0; i < Math.floor((terrain.size - 2.8) / 1.2); i++) {
      const x =
          -half + 1.4 + i * 1.2 + terrainHash(terrain.seed, i + 8000, j) * 0.62,
        z =
          -half + 1.4 + j * 1.2 + terrainHash(terrain.seed, i + 5000, j) * 0.62;
      if (
        Math.abs(x) > half - 1.3 ||
        Math.abs(z) > half - 1.3 ||
        Math.abs(z) < ROAD_HALF + 1.5
      )
        continue;
      // Keep the square clear around building access lanes and the actual basin.
      if (
        village.some((s) => Math.abs(s.x - x) < 2.05 && z > 0 && z < s.z + 2.6)
      )
        continue;
      if (terrain.water && Math.hypot(x - lx, z - lz) < lr * 1.23 + 1) continue;
      const h = terrainHeight(terrain, x, z, grid)!;
      if (h < (terrain.water ? waterY + 0.12 : 0)) continue;
      // Reject ridge edges with steep differences across a model-sized footprint.
      if (
        [
          [-0.7, 0],
          [0.7, 0],
          [0, -0.7],
          [0, 0.7],
        ].some(
          ([dx, dz]) =>
            Math.abs(terrainHeight(terrain, x + dx, z + dz, grid)! - h) > 0.5,
        )
      )
        continue;
      // Woodland clusters at seeded locations and a quiet central settlement.
      const rank =
        terrainHash(terrain.seed + 5, i, j) * 0.58 +
        terrainHash(terrain.seed + 12, Math.floor(x / 4), Math.floor(z / 4)) *
          0.42;
      candidates.push({ x, z, rank });
    }
  candidates.sort((a, b) => a.rank - b.rank);
  const placed: any[] = [];
  for (const c of candidates) {
    if (placed.length === trees) break;
    if (placed.some((q) => Math.hypot(c.x - q.x, c.z - q.z) < 1.76)) continue;
    const i = placed.length,
      v = terrainHash(terrain.seed + 7, i, 27),
      key =
        terrain.biome === "boreal"
          ? v < 0.7
            ? "pine"
            : "birch"
          : terrain.biome === "arid"
            ? v < 0.82
              ? "oak"
              : "pine"
            : v < 0.52
              ? "oak"
              : v < 0.8
                ? "birch"
                : "pine";
    const scale =
      (terrain.biome === "arid" ? 0.63 : 0.78) +
      terrainHash(terrain.seed + 3, i, 82) * 0.36;
    model(
      key,
      { oak: "Oak", pine: "Pine", birch: "Birch" }[key] + " " + (i + 1),
      c.x,
      c.z,
      Math.round(v * 360),
      scale,
      [0.27, 1.85, 0.27],
      [0, 0.925, 0],
    );
    placed.push(c);
  }
  if (placed.length !== trees)
    throw Error(
      "Requested vegetation does not fit. Reduce trees/buildings or enlarge the world.",
    );
  return out;
}
