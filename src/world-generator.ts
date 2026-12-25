import { spawnChoices, type CatalogAsset } from "./asset-registry";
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
export function expandWorld(raw: unknown, catalog: readonly CatalogAsset[]) {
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
  const building = spawnChoices(catalog, "building", terrain.biome),
    vegetation = spawnChoices(catalog, "tree", terrain.biome);
  const model = (
    item: CatalogAsset,
    index: number,
    x: number,
    z: number,
    yaw: number,
    scale: number,
  ) => {
    if (!item.collider)
      throw Error(
        "Generated exterior requires an authored collider: " + item.key,
      );
    const y = terrainHeight(terrain, x, z, grid)!;
    out.push({
      op: "create",
      kind: "Model",
      name: item.key[0].toUpperCase() + item.key.slice(1) + " " + (index + 1),
      asset: item.id,
      body: "Static",
      bounce: 0,
      p: [p[0] + x, p[1] + y, p[2] + z],
      r: [0, yaw, 0],
      s: [scale, scale, scale],
      collider3d: structuredClone(item.collider),
    });
  };
  const village = sites(terrain);
  for (const [i, s] of village.entries()) {
    model(
      building(terrainHash(terrain.seed, i, 790)),
      i,
      s.x,
      s.z,
      s.yaw,
      0.92,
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
      item = vegetation(v);
    const scale =
      (terrain.biome === "arid" ? 0.63 : 0.78) +
      terrainHash(terrain.seed + 3, i, 82) * 0.36;
    model(item, i, c.x, c.z, Math.round(v * 360), scale);
    placed.push(c);
  }
  if (placed.length !== trees)
    throw Error(
      "Requested vegetation does not fit. Reduce trees/buildings or enlarge the world.",
    );
  return out;
}
