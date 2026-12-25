// Real ECS/WASM, Cannon, semantic query and provider plan parser. No paid model.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  es = require("esbuild");
(async () => {
  const { Project, core, tmp } = await require("./project-test.cjs").setup();
  const lib = path.join(tmp, "world.cjs");
  es.buildSync({
    stdin: {
      contents: `export {expandPlaces} from "./semantic-catalog";export {terrainHeight,terrainGrid,terrainSchema,basin} from "./world-terrain";export {batch,previewPlaytest,editContext,queryScene} from "./harness";export {agent} from "./agent";export {makeTerrain} from "./terrain-render";export {Scene} from "./scene";`,
      resolveDir: path.resolve("src"),
    },
    platform: "node",
    bundle: true,
    external: ["electron", "koffi"],
    alias: {
      esengine: path.resolve(
        process.env.TERSIVO_CORE || "engine",
        "sdk/dist/index.js",
      ),
    },
    outfile: lib,
  });
  const {
    expandPlaces,
    terrainHeight,
    terrainGrid,
    basin,
    batch,
    editContext,
    queryScene,
    previewPlaytest,
    agent,
    makeTerrain,
    Scene,
  } = require(lib);
  const spec = {
    op: "world",
    seed: 212512,
    size: 28,
    biome: "temperate",
    relief: 1.6,
    water: true,
    roads: true,
    trees: 12,
    buildings: 3,
    p: [2, 0, -1],
  };
  const acts = expandPlaces([spec]),
    land = acts[0],
    cfg = land.terrain;
  assert.equal(acts.length, 16);
  assert.deepEqual(acts, expandPlaces([spec]));
  assert.notDeepEqual(acts, expandPlaces([{ ...spec, seed: 1 }]));
  assert.throws(() => expandPlaces([{ ...spec, size: 6000 }]));
  assert.throws(() => expandPlaces([{ ...spec, trees: 19 }]));
  assert.throws(
    () =>
      expandPlaces([
        spec,
        ...Array.from({ length: 10 }, () => ({ op: "create", kind: "Group" })),
      ]),
    /25 expanded/,
  );
  const group = makeTerrain(cfg),
    ground = group.getObjectByName("Ground"),
    pos = ground.geometry.attributes.position,
    g = terrainGrid(cfg),
    n = cfg.size,
    half = n / 2;
  assert.equal(pos.count, (n + 1) ** 2);
  assert.equal(ground.geometry.index.count, n * n * 6);
  for (let i = 0; i < pos.count; i++)
    assert(
      Math.abs(pos.getY(i) - terrainHeight(cfg, pos.getX(i), pos.getZ(i))) <
        1e-5,
    );
  assert.equal(group.children.filter((o) => o.name === "Road").length, 4);
  assert(group.getObjectByName("Lake (visual water)"));
  assert(terrainHeight(cfg, basin(cfg).x, basin(cfg).z) < -0.7);
  assert.equal(terrainHeight(cfg, 3, 0), 0);
  assert.equal(terrainHeight(cfg, 100, 0), null);
  for (const o of acts.slice(1))
    assert.equal(o.p[1], terrainHeight(cfg, o.p[0] - 2, o.p[2] + 1));
  let p = new Project(core, { objects: [], version: 2 });
  let copy;
  const orig = globalThis.fetch;
  try {
    const s = p.scene,
      initial = s.rows(),
      empty = s.assets;
    const result = previewPlaytest(
      s,
      5,
      {
        preview: { revision: 5, actions: [spec] },
        steps: [{ keys: [], frames: 2 }],
      },
      () => new Scene(core, s.rows(), s.assets),
    );
    assert.equal(result.preview, true);
    assert.equal(result.complete, true);
    assert.deepEqual(s.rows(), initial);
    assert.equal(s.assets, empty);
    assert.throws(
      () => batch(s, 5, { revision: 4, actions: [spec] }),
      /changed/,
    );
    assert.throws(
      () =>
        batch(s, 5, {
          revision: 5,
          actions: [spec, { op: "set", id: 654321, name: "No" }],
        }),
      /Action 17/,
    );
    assert.equal(s.assets, empty);
    assert.deepEqual(s.rows(), initial);
    let captured;
    globalThis.fetch = async (_, opt) => {
      captured = JSON.parse(opt.body);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  message: "Generated",
                  actions: [spec],
                }),
              },
            },
          ],
        }),
      );
    };
    const response = await agent(
      {
        url: "http://127.0.0.1:41235/v1/chat/completions",
        format: "Chat",
        model: "fixture",
        prompt: "Generate a world",
        design: false,
      },
      editContext(s.rows(), "world", [], [], false),
    );
    assert(captured.messages[0].content.includes('"op":"world"'));
    assert.deepEqual(response.actions, acts);
    const b = batch(s, 5, { revision: 5, actions: [spec] }),
      id = b.results[0].id;
    assert.equal(s.rows().length, 16);
    assert(s.rows().every((o) => o.body === "Static"));
    const context = queryScene(s.rows(), 6, {
      detail: "spatial",
      ids: [id],
      heights: [
        [2, -1],
        [2 + basin(cfg).x, -1 + basin(cfg).z],
        [100, 100],
      ],
    });
    assert.equal(context.heights[0].y, 0);
    assert(context.heights[1].y < -0.7);
    assert.equal(context.heights[2].terrainId, null);
    assert.equal(context.objects[0].terrain.seed, spec.seed);
    assert.equal(context.objects[0].bounds.max[0], 16);
    assert(context.objects[0].bounds.min[1] < -1);
    assert.throws(
      () => batch(s, 6, { revision: 6, actions: [spec] }),
      /Only one terrain/,
    );
    assert.throws(() => s.run("set", { id, s: [2, 1, 2] }), /Terrain needs/);
    const snapshot = s.rows();
    s.run("undo");
    assert.deepEqual(s.rows(), initial);
    s.run("redo");
    assert.deepEqual(s.rows(), snapshot);
    copy = new Project(core, p.serialize());
    assert.deepEqual(copy.scene.rows(), snapshot);
    copy.close();
    copy = null;
    // A Sphere, capsule Player and a box must stand on actual triangular relief, not a
    // guessed flat floor. Player traverses an incline and reaches expected height.
    const player = s.run("create", {
      name: "Hiker",
      kind: "Sphere",
      role: "Player",
      p: [-5, 0.6, -1],
      s: [0.72, 0.72, 0.72],
      speed: 3,
      bounce: 0,
      character3d: { view: "third" },
      collider3d: { parts: [{ shape: "sphere", size: [1, 1, 1] }] },
    });
    const box = s.run("create", {
      kind: "Cube",
      body: "Dynamic",
      p: [-7, 3, 10],
      s: [0.6, 0.6, 0.6],
      bounce: 0,
    });
    const lake = s.run("create", {
      kind: "Sphere",
      body: "Dynamic",
      p: [2 + basin(cfg).x, 2, -1 + basin(cfg).z],
      s: [0.5, 0.5, 0.5],
      bounce: 0,
    });
    // Remove obstacle models only for this physical probe (they remain validated in snapshot above).
    for (const row of s.rows())
      if (row.kind === "Model") s.run("delete", { id: row.id });
    s.run("play");
    const game = s.game,
      shape = game.physics.bodies.get(id).shapes[0];
    assert(Array.isArray(shape.data) && shape.elementSize === 1);
    for (let t = 0; t < 100; t++) s.tick(1 / 60);
    const gp = game.player.p;
    assert(Math.abs(gp[1] - 0.36) < 0.12, JSON.stringify(gp));
    game.keys.add("KeyW");
    for (let t = 0; t < 160; t++) s.tick(1 / 60);
    game.keys.clear();
    for (let t = 0; t < 50; t++) s.tick(1 / 60);
    const moved = game.player.p,
      expected = terrainHeight(cfg, moved[0] - 2, moved[2] + 1);
    assert(moved[2] < -5, JSON.stringify(moved));
    assert(
      Math.abs(moved[1] - (expected + 0.36)) < 0.2,
      JSON.stringify({ moved, expected }),
    );
    assert(moved[1] > 0.5, "hiker climbed slopes");
    const water = game.rows.find((o) => o.id === lake);
    assert(
      water.p[1] < -0.6,
      "water is not a collider; basin ground supports sphere: " +
        JSON.stringify(water.p),
    );
    assert(water.p[1] > -2);
    const crate = game.rows.find((o) => o.id === box),
      h = terrainHeight(cfg, crate.p[0] - 2, crate.p[2] + 1);
    assert(
      h !== null && crate.p[1] >= h && crate.p[1] < h + 0.8,
      "box contacts terrain: " + JSON.stringify(crate.p),
    );
    s.run("stop");
    assert.equal(s.rows().find((o) => o.id === player).p[2], -1);
    console.log(
      "PASS deterministic world expansion, provider fixture -> native scene, preview/rollback/stale, semantic terrain heights, editable rows and save/reopen/undo; genuine physical slope, basin and box contacts.",
    );
  } finally {
    globalThis.fetch = orig;
    copy?.close();
    p.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
