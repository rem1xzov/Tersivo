// The same semantic query and zod shape that the editor MCP dispatches. Native
// registry integration (including revision/identity fences) is in semantic-scene-test.
const assert = require("node:assert/strict"),
  test = require("node:test");
const tmp = require("node:fs").mkdtempSync(
  require("node:path").join(require("node:os").tmpdir(), "tersivo-diags-"),
);
const out = tmp + "/runtime.cjs";
require("esbuild").buildSync({
  stdin: {
    resolveDir: require("node:path").resolve(__dirname, "../src"),
    contents: `export {semanticPage} from "./semantic-scene";export {diagnosticRequest} from "./spatial-request";export {Physics} from "./physics";export {terrainHeight} from "./world-terrain";`,
    loader: "ts",
  },
  bundle: true,
  format: "cjs",
  platform: "node",
  outfile: out,
  logLevel: "error",
});
const { semanticPage, Physics, terrainHeight } = require(out);
const { after } = require("node:test");
after(() => require("node:fs").rmSync(tmp, { force: true, recursive: true }));
const row = (id, data = {}) => ({
  id,
  kind: "Cube",
  name: "named " + id,
  p: [0, 0, 0],
  s: [1, 1, 1],
  r: [0, 0, 0],
  mass: 1,
  bounce: 0.2,
  ...data,
});
const floor = row(1, {
  kind: "Floor",
  p: [0, -0.5, 0],
  s: [20, 1, 20],
  body: "Static",
});
const d = (r, diagnostics) =>
  semanticPage(r, 7, { revision: 7, limit: 1, diagnostics }).diagnostics;
const cor = (from, to, radius = 0.25, height = 1.5) => ({
  corridor: { from, to, radius, height },
});
test("floating, touching, negative bases, bounds overlaps, missing support and ID ordering", () => {
  const rows = [
    floor,
    row(2, { p: [2, 1.7, -1] }),
    row(3, { p: [0, 0.5, 0] }),
    row(4, { p: [0, 0.4, 0] }),
    row(5, { p: [40, 30, 40] }),
    row(6, { kind: "Model", asset: "88a67518-c427-46f8-b5ef-ee7e88b02560" }),
  ];
  const result = d(rows, { subjects: [6, 5, 4, 3, 2, 2] });
  assert.deepEqual(
    result,
    d([...rows].reverse(), { subjects: [2, 3, 4, 5, 6] }),
  );
  const [floating, standing, sunk, lone, model] = result.subjects;
  assert.deepEqual(floating.support, { status: "gap", surfaceId: 1, gap: 1.2 });
  assert.deepEqual(standing.support, {
    status: "contact",
    surfaceId: 1,
    gap: 0,
  });
  assert.deepEqual(standing.boundsOverlapIds, [4]);
  assert.deepEqual(sunk.boundsOverlapIds, [1, 3]);
  assert.equal(sunk.support.status, "surface-above-base");
  assert.equal(lone.support.status, "no-surface");
  assert.equal(model.support.status, "unknown");
  assert.equal(result.coverage.unknownVisuals, 1);
});
test("visual envelopes respect mirrored, rotated parent and recipe origin; no name or geometry shortcut", () => {
  const rows = [
    floor,
    row(2, { kind: "Group", p: [4, 0, 0], s: [-1, 2, 1], r: [0, 90, 0] }),
    row(3, { parent: 2, p: [1, 0.5, 0] }),
    row(4, { p: [4, 1, 1] }),
    row(5, {
      kind: "Model",
      p: [7, 1, 0],
      mesh: { parts: [{ shape: "box", s: [1, 0.5, 1], p: [0, 1, 0] }] },
    }),
  ];
  assert.deepEqual(
    d(rows, { subjects: [3] }).subjects[0].boundsOverlapIds,
    [4],
  );
  const recipe = semanticPage(rows, 3, {
    detail: "spatial",
    ids: [5],
    diagnostics: { subjects: [5] },
  });
  assert.equal(recipe.objects[0].mesh.parts, 1);
  assert.deepEqual(recipe.objects[0].bounds, {
    min: [6.5, 1.75, -0.5],
    max: [7.5, 2.25, 0.5],
  });
  assert.equal(recipe.diagnostics.subjects[0].support.gap, 1.75);
});
test("straight clearance uses body roles, openings, headroom and compound parts", () => {
  const pillar = (x) => ({
    shape: "box",
    offset: [x, 1.5, 0],
    size: [0.5, 3, 0.6],
  });
  const rows = [
    floor,
    row(2, {
      kind: "Model",
      body: "Static",
      collider3d: {
        parts: [
          pillar(-1),
          pillar(1),
          { shape: "box", size: [2.5, 0.4, 0.6], offset: [0, 2.8, 0] },
        ],
      },
    }),
    row(3, { p: [0, 1, 0], kind: "Sphere", body: "Static", role: "Pickup" }),
    row(4, { p: [0, 1, 0], role: "Player", body: "Static" }),
    row(5, { p: [0, 1, 0], role: "Hazard", body: "Static" }),
  ];
  const report = (radius, height) =>
    d(rows, cor([0, 0, -2], [0, 0, 2], radius, height)).corridor;
  assert.equal(report(0.3, 1.8).status, "clear");
  assert.deepEqual(report(0.8, 1.8).blockingIds, [2]);
  assert.equal(report(0.8, 1.8).status, "blocked");
  assert.deepEqual(report(0.3, 2.75).blockingIds, [2]);
  assert.equal(d(rows, cor([0, 3, -2], [0, 3, 2])).corridor.status, "clear");
  const actual = new Physics(rows);
  assert.equal(actual.bodies.get(4).mass, 1);
  assert(!actual.bodies.has(3));
  assert(!actual.bodies.has(5));
  assert.equal(actual.bodies.get(2).shapes.length, 3);
  assert.equal(report(0.3, 2.75).first.evidence, "solid-box");
});
test("rotated collider AABB is only possible and ray does not stand on its empty corner", () => {
  const scene = [
    row(1, { body: "Static", s: [4, 1, 0.2], p: [0, 0.5, 0], r: [0, 45, 0] }),
    row(2, { p: [1.1, 2, 1.1], s: [0.1, 0.2, 0.1] }),
  ];
  assert.equal(
    d(scene, { subjects: [2] }).subjects[0].support.status,
    "no-surface",
  );
  const c = d(scene, cor([1.1, 0, 1.1], [1.2, 0, 1.2], 0.1, 0.6)).corridor;
  assert.equal(c.status, "possible");
  assert.deepEqual(c.possibleIds, [1]);
  assert.deepEqual(c.blockingIds, []);
});
test("terrain support is the measured triangular surface, not water or the terrain bounding box", () => {
  const t = {
    seed: 23,
    size: 16,
    relief: 1.8,
    water: true,
    roads: true,
    biome: "boreal",
    buildings: 0,
  };
  const surface = terrainHeight(t, 4.16, -4.8);
  const rows = [
    row(1, { kind: "Floor", p: [-5, 1, 8], terrain: t, body: "Static" }),
    row(2, { p: [-0.84, 1 + surface + 0.5, 3.2] }),
    row(3, { p: [20, 0, 0] }),
  ];
  const s = d(rows, { subjects: [2, 3] }).subjects;
  assert.equal(s[0].support.status, "contact");
  assert.equal(s[1].support.status, "no-surface");
  assert.equal(
    d(rows, cor([-0.84, -0.5, 3.2], [-0.84, -0.5, 4])).corridor.status,
    "possible",
  );
  assert.equal(
    d(rows, cor([-6, 1, 8], [-4, 1, 8], 0.1, 1.8)).corridor.status,
    "clear",
    "flat road remains clear beside higher hills",
  );
});
test("budget exhaustion, strict options and 2D corridor are never misreported as clear", () => {
  const qc = cor([-2, 0, 0], [2, 0, 0]);
  assert.equal(
    d(
      Array.from({ length: 513 }, (_, i) => row(i + 1)),
      qc,
    ).coverage.reason,
    "row-limit",
  );
  assert.equal(
    d(
      Array.from({ length: 257 }, (_, i) => row(i + 1, { body: "Static" })),
      qc,
    ).coverage.reason,
    "body-limit",
  );
  const s = d(
    Array.from({ length: 65 }, (_, i) =>
      row(i + 1, {
        body: "Static",
        collider3d: { parts: Array(8).fill({ shape: "box", size: [1, 1, 1] }) },
      }),
    ),
    qc,
  );
  assert.equal(s.coverage.reason, "shape-limit");
  assert.equal(s.corridor.status, "unknown");
  assert.equal(
    d([floor, row(3, { kind: "Camera", camera2d: { height: 10 } })], qc)
      .coverage.reason,
    "corridor-3d-only",
  );
  assert.throws(() => d([floor], { subjects: [9] }), /Unknown entity/);
  assert.throws(() => d([floor], {}));
  assert.throws(() => d([floor], { subjects: Array(9).fill(1) }));
  assert.throws(() => d([floor], cor([0, 0, 0], [0, 0, 0], 0)));
  const dense = Array.from({ length: 95 }, (_, i) =>
    row(i + 1, { body: "Static", name: "long".repeat(12) }),
  );
  const page = semanticPage(dense, 9, {
    detail: "spatial",
    limit: 32,
    diagnostics: { subjects: [1, 2, 3, 4, 5, 6, 7, 8], ...qc },
  });
  assert(page.diagnostics.subjects[0].omittedOverlaps > 0);
  assert(page.diagnostics.corridor.omittedHits > 0);
  assert(Buffer.byteLength(JSON.stringify(page)) <= 12288);
});
