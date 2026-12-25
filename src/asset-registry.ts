// Canonical, binary-free description of the shipped library. Nominal size is
// an authored placement hint, never a measured mesh AABB or physics shape.
export type Vec3 = [number, number, number];
type Biome = "temperate" | "boreal" | "arid";
type Box = { parts: [{ shape: "box"; size: Vec3; offset: Vec3 }] };
type Spawn = {
  role: "tree" | "building";
  weights: Partial<Record<Biome, number>>;
  order: Partial<Record<Biome, number>>;
};
export type CatalogAsset = {
  key: string;
  id: string;
  name: string;
  description: string;
  pack: "studio" | "world";
  size: Vec3;
  tags: string[];
  aliases: string[];
  placement: "ground";
  collider: Box | null;
  spawn?: Spawn;
};
const box = (size: Vec3, height: number): Box => ({
  parts: [{ shape: "box", size, offset: [0, height, 0] }],
});
const trunk = box([0.27, 1.85, 0.27], 0.925);
const tree = ["tree", "дерево", "vegetation"],
  building = ["building", "house", "дом", "здание"];
const world = "0cf9a946-e29c-4c6e-9161-83f650459a",
  studio = "eb38e6b0-8666-4c44-849b-a5fa25ce8a";
function item(
  pack: "studio" | "world",
  suffix: string,
  key: string,
  name: string,
  description: string,
  size: Vec3,
  tags: string[],
  aliases: string[],
  collider: Box | null = null,
  spawn?: Spawn,
): CatalogAsset {
  return {
    pack,
    key,
    id: (pack === "studio" ? studio : world) + suffix,
    name,
    description,
    size,
    tags,
    aliases,
    placement: "ground",
    collider,
    spawn,
  };
}
const allBiomes = (value: number) => ({
  temperate: value,
  boreal: value,
  arid: value,
});
export const worldCatalog: CatalogAsset[] = [
  item(
    "world",
    "01",
    "cottage",
    "Orchard Cottage",
    "Plaster cottage, tiled gable roof, chimney, shutters, door and stone step",
    [2.9, 2.4, 2.2],
    building,
    ["cottage", "домик", "коттедж", "cabin"],
    box([2.15, 1.7, 1.65], 0.85),
    { role: "building", weights: allBiomes(58), order: allBiomes(2) },
  ),
  item(
    "world",
    "02",
    "lodge",
    "Timber Lodge",
    "Tall timber lodge, slate roof, stacked windows and chimney",
    [2.7, 3, 2.5],
    building,
    ["lodge", "домик", "шале"],
    box([2.15, 2.1, 1.9], 1.05),
    { role: "building", weights: allBiomes(42), order: allBiomes(1) },
  ),
  item(
    "world",
    "03",
    "oak",
    "Valley Oak",
    "Branching trunk with a broad, four-lobed leafy crown",
    [1.9, 2.9, 1.8],
    tree,
    ["oak", "дуб"],
    trunk,
    {
      role: "tree",
      weights: { temperate: 52, arid: 82 },
      order: { temperate: 1, arid: 1 },
    },
  ),
  item(
    "world",
    "04",
    "birch",
    "Silver Birch",
    "Pale striped birch with a narrow yellow-green crown",
    [1.6, 3, 1.7],
    tree,
    ["birch", "берёза"],
    trunk,
    {
      role: "tree",
      weights: { temperate: 28, boreal: 30 },
      order: { temperate: 2, boreal: 2 },
    },
  ),
  item(
    "world",
    "05",
    "meadow",
    "Meadow Island",
    "Bevelled grassy island with tufts and flowers; top near Y=0, ground below",
    [10.4, 0.8, 8.9],
    ["terrain", "ландшафт"],
    ["meadow", "island", "поляна", "остров"],
  ),
  item(
    "world",
    "06",
    "fence",
    "Split Rail",
    "Two wooden posts and rails; long axis X",
    [1.85, 0.94, 0.18],
    ["barrier", "преграда"],
    ["fence", "изгородь", "забор"],
  ),
  item(
    "world",
    "07",
    "rock",
    "Lichen Boulders",
    "Asymmetric cluster of three faceted stones",
    [1.05, 0.48, 0.86],
    ["scenery", "декорация"],
    ["rock", "boulder", "stone", "камень", "валун"],
  ),
  item(
    "studio",
    "01",
    "relay",
    "Relay Lantern",
    "Rotating field signal",
    [1, 1.17, 1],
    ["equipment", "оборудование"],
    ["relay", "lantern", "фонарь"],
  ),
  item(
    "studio",
    "02",
    "rotor",
    "Wind Rotor",
    "Three-blade wind rotor",
    [1.55, 2.24, 0.85],
    ["equipment", "оборудование"],
    ["rotor", "ветряк", "ротор"],
  ),
  item(
    "studio",
    "03",
    "pine",
    "Ridge Pine",
    "Wind-animated conifer",
    [1.3, 2.3, 1.3],
    tree,
    ["pine", "fir", "сосна", "ель", "ёлка"],
    trunk,
    {
      role: "tree",
      weights: { temperate: 20, boreal: 70, arid: 18 },
      order: { temperate: 3, boreal: 1, arid: 2 },
    },
  ),
  item(
    "studio",
    "04",
    "case",
    "Field Case",
    "Reinforced equipment case",
    [1, 0.85, 0.85],
    ["equipment", "оборудование"],
    ["case", "crate", "кейс", "ящик"],
  ),
];
const byId = new Map(worldCatalog.map((a) => [a.id, a])),
  byKey = new Map(worldCatalog.map((a) => [a.key, a]));
export const keyForAsset = (id: unknown) =>
  typeof id === "string" ? byId.get(id) : undefined;
export const assetForKey = (key: string) => byKey.get(key);
export function spawnChoices(
  catalog: readonly CatalogAsset[],
  role: Spawn["role"],
  biome: Biome,
) {
  const eligible = catalog
    .filter((a) => a.spawn?.role === role && (a.spawn.weights[biome] ?? 0) > 0)
    .sort(
      (a, b) =>
        (a.spawn!.order[biome] ?? 0) - (b.spawn!.order[biome] ?? 0) ||
        a.key.localeCompare(b.key),
    );
  return (fraction: number) => {
    const total = eligible.reduce((n, a) => n + a.spawn!.weights[biome]!, 0);
    if (!total)
      throw Error("No authored " + role + " asset for biome " + biome);
    let cumulative = 0;
    for (const a of eligible) {
      cumulative += a.spawn!.weights[biome]!;
      if (fraction < cumulative / total) return a;
    }
    return eligible[eligible.length - 1];
  };
}
// Imported model metadata is opt-in. Never infer class, geometry, collision or
// ground level from a filename or decode an asset in a hot context query.
export function projectAssetDescriptors(assets: Record<string, any>) {
  return Object.entries(assets).map(([id, a]) => {
    const known = a.type === "Model" ? keyForAsset(id) : undefined;
    if (known)
      return {
        id,
        type: a.type,
        name: a.name,
        source: "bundled",
        tags: known.tags,
        aliases: known.aliases,
        nominalSize: known.size,
        bounds: null,
        collider: known.collider,
        placement: known.placement,
      };
    const meta = a.type === "Model" ? a.metadata : undefined;
    return {
      id,
      type: a.type,
      name: a.name,
      source: "project",
      tags: meta?.tags ?? [],
      nominalSize: meta?.size ?? null,
      bounds: null,
      collider: meta?.collider ?? null,
      placement: meta?.placement ?? "asset-origin",
    };
  });
}
