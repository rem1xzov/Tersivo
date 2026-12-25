import * as T from "three";
import {
  basin,
  sites,
  terrainGrid,
  terrainHash,
  ROAD_HALF,
  type Terrain,
} from "./world-terrain";
const PALETTE = {
  temperate: {
    low: 0x758e4c,
    high: 0x405e39,
    sand: 0xb1a475,
    road: 0xbc9a72,
    rim: 0x615344,
    water: 0x477f99,
  },
  boreal: {
    low: 0x56766c,
    high: 0x8c9b89,
    sand: 0xadb5a2,
    road: 0x9d8c77,
    rim: 0x4d5650,
    water: 0x43788c,
  },
  arid: {
    low: 0xbfa475,
    high: 0x927c54,
    sand: 0xe2c396,
    road: 0x826b4d,
    rim: 0x8a6249,
    water: 0x4e8d95,
  },
};
// Mesh winding follows world +Y, and the same diagonal used by Cannon. Keep
// height data procedural and small; it is not duplicated as vertices in project JSON.
export function makeTerrain(c: Terrain) {
  const n = c.size,
    h = n / 2,
    mesh = new T.Group(),
    grid = terrainGrid(c),
    { waterY } = basin(c),
    palette = PALETTE[c.biome];
  const pos: number[] = [],
    colors: number[] = [],
    indices: number[] = [],
    low = new T.Color(palette.low),
    high = new T.Color(palette.high),
    sand = new T.Color(palette.sand);
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const y = grid[i][j];
      pos.push(i - h, y, h - j);
      const base = low
        .clone()
        .lerp(
          high,
          Math.min(
            1,
            Math.max(0, y / Math.max(1, c.relief)) * 0.78 +
              terrainHash(c.seed + 75, i, j) * 0.16,
          ),
        );
      if (c.water && y < waterY + 0.26)
        base.lerp(
          sand,
          1 - Math.max(0, Math.min(1, (y - waterY + 0.04) / 0.3)),
        );
      colors.push(base.r, base.g, base.b);
    }
  const at = (i: number, j: number) => i * (n + 1) + j;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const a = at(i, j),
        b = at(i + 1, j),
        d = at(i, j + 1),
        e = at(i + 1, j + 1);
      indices.push(a, b, d, e, d, b);
    }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const ground = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }),
  );
  ground.receiveShadow = true;
  ground.name = "Ground";
  mesh.add(ground);
  // Decorative rim closes the finite terrain slab without pretending to make a
  // solid volume collider. Physics is the bounded heightfield top surface.
  const border: number[] = [];
  const skirt = (a: number, b: number) => {
    const [x1, y1, z1] = pos.slice(a * 3, a * 3 + 3),
      [x2, y2, z2] = pos.slice(b * 3, b * 3 + 3);
    const bottom = -1.52;
    border.push(
      x1,
      y1,
      z1,
      x2,
      y2,
      z2,
      x1,
      bottom,
      z1,
      x2,
      y2,
      z2,
      x2,
      bottom,
      z2,
      x1,
      bottom,
      z1,
    );
  };
  for (let i = 0; i < n; i++) {
    skirt(at(i, 0), at(i + 1, 0));
    skirt(at(n, i), at(n, i + 1));
    skirt(at(n - i, n), at(n - i - 1, n));
    skirt(at(0, n - i), at(0, n - i - 1));
  }
  const rimGeo = new T.BufferGeometry();
  rimGeo.setAttribute("position", new T.Float32BufferAttribute(border, 3));
  rimGeo.computeVertexNormals();
  const rim = new T.Mesh(
    rimGeo,
    new T.MeshStandardMaterial({
      color: palette.rim,
      roughness: 1,
      side: T.DoubleSide,
    }),
  );
  rim.name = "Terrain edge";
  mesh.add(rim);
  // Entire road is inside a flat lowland; branch paths are also on the flat
  // building pad. At h=.035 there is no contested collision surface.
  const strip = (
    length: number,
    width: number,
    x: number,
    z: number,
    angle = 0,
  ) => {
    const road = new T.Mesh(
      new T.PlaneGeometry(length, width),
      new T.MeshStandardMaterial({ color: palette.road, roughness: 1 }),
    );
    road.rotation.set(-Math.PI / 2, 0, angle);
    road.position.set(x, angle ? 0.042 : 0.032, z);
    road.receiveShadow = true;
    road.name = "Road";
    mesh.add(road);
  };
  if (c.roads) {
    strip(n, ROAD_HALF * 2, 0, 0);
    for (const s of sites(c)) {
      const start = ROAD_HALF - 0.07,
        end = s.z - 0.77;
      if (end > start)
        strip(end - start, 1.05, s.x, (end + start) / 2, Math.PI / 2);
    }
  }
  if (c.water) {
    const b = basin(c),
      d = b.r * 2.35;
    // Depth-tested plane stays behind every region of raised land (actual dry shoreline).
    const water = new T.Mesh(
      new T.PlaneGeometry(d, d),
      new T.MeshStandardMaterial({
        color: palette.water,
        roughness: 0.24,
        metalness: 0.08,
      }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(b.x, b.waterY, b.z);
    water.name = "Lake (visual water)";
    water.receiveShadow = true;
    mesh.add(water);
  }
  return mesh;
}
