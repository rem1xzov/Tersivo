// Production ECS + cannon + Three AnimationMixer; no network, clock mocks, or model.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  es = require("esbuild");
(async () => {
  const { Project, core, tmp } = await require("./project-test.cjs").setup();
  let project = new Project(core);
  try {
    const scene = project.scene,
      original = scene.rows();
    const set = (a) => scene.run("set", a);
    set({ id: 1, s: [100, 0.2, 100] });
    set({
      id: 2,
      p: [0, 1.05, 0],
      s: [1, 1, 1],
      role: "Player",
      character3d: {
        view: "third",
        distance: 3,
        eyeHeight: 0.5,
        runMultiplier: 2,
      },
      collider3d: { parts: [{ shape: "capsule", size: [0.6, 1.8, 0.6] }] },
    });
    const door = scene.run("create", {
      kind: "Cube",
      name: "Arch",
      p: [0, 1, -2],
      s: [1, 1, 1],
      body: "Static",
      collider3d: {
        parts: [
          { shape: "box", size: [0.4, 2, 1], offset: [-1, 0, 0] },
          { shape: "box", size: [0.4, 2, 1], offset: [1, 0, 0] },
          { shape: "box", size: [2.4, 0.4, 1], offset: [0, 1.6, 0] },
        ],
      },
    });
    const wall = scene.run("create", {
      kind: "Cube",
      name: "Wall",
      p: [0, 1, -5],
      s: [1, 1, 1],
      body: "Static",
      collider3d: { parts: [{ shape: "box", size: [8, 3, 0.4] }] },
    });
    assert.throws(
      () => set({ id: 3, character3d: { view: "third" } }),
      /Player/,
    );
    assert.throws(
      () =>
        set({ id: 3, p: [0, 0, 10], r: [0, 0, 0], camera2d: { height: 8 } }),
      /side camera/,
    );
    assert.throws(() => set({ id: 2, collider3d: { parts: [] } }));
    const saved = scene.rows(),
      copy = new Project(core, project.serialize());
    assert.deepEqual(copy.scene.rows(), saved);
    copy.close();
    scene.run("play");
    const g = scene.game;
    const run = (keys, n) => {
      g.keys = new Set(keys);
      for (let i = 0; i < n; i++) scene.tick(1 / 60);
      return g.status().character;
    };
    assert.equal(g.physics.bodies.get(2).shapes.length, 3);
    assert.equal(run([], 90).motion, "idle");
    const start = g.player.p[2];
    assert.equal(run(["KeyW"], 10).motion, "walk");
    const walk = g.player.p[2];
    assert.equal(run(["ShiftLeft", "KeyW"], 10).motion, "run");
    assert.ok((walk - g.player.p[2]) / (start - walk) > 1.85);
    run(["KeyW"], 100);
    assert.ok(
      g.player.p[2] < -3.8 && g.player.p[2] > -4.9,
      JSON.stringify(g.player.p),
    ); // through arch, stops at wall
    assert.ok(
      g.physics.hits.some((c) => c.includes(wall)),
      "wall contact",
    );
    assert.equal(run(["Space"], 1).motion, "jump");
    const y = g.player.p[1];
    run([], 8);
    assert.ok(g.player.p[1] > y + 0.2);
    assert.equal(run(["KeyV"], 5).view, "first");
    assert.equal(run(["KeyV"], 5).view, "first");
    run([], 1);
    assert.equal(run(["KeyV"], 1).view, "third");
    run(["ArrowLeft"], 44);
    run(["KeyW"], 30);
    assert.ok(g.player.p[0] < -1);
    scene.run("stop");
    assert.deepEqual(scene.rows(), saved);
    assert.ok(!original.some((o) => o.character3d));
    const lib = path.join(tmp, "motion.cjs");
    es.buildSync({
      stdin: {
        contents:
          'export * from "./character-animation"; export {positionCharacterCamera} from "./character3d";export * as three from "three";',
        resolveDir: path.resolve("src"),
      },
      outfile: lib,
      bundle: true,
      platform: "node",
    });
    const {
      three: T,
      locomotionIndices,
      moveClip,
      positionCharacterCamera,
    } = require(lib);
    const clips = ["idle", "walk", "run", "jump"].map(
      (n, i) =>
        new T.AnimationClip(n, 1, [
          new T.NumberKeyframeTrack(".position[x]", [0, 1], [i, i]),
        ]),
    );
    const root = new T.Object3D(),
      mixer = new T.AnimationMixer(root),
      a = {
        mixer,
        clips,
        motionIndices: locomotionIndices(clips),
        last: -1,
        base: 0,
        current: 0,
        speed: 1,
      };
    moveClip(a, 0, "idle");
    moveClip(a, 0.01, "walk");
    moveClip(a, 0.06, "walk");
    assert(root.position.x > 0 && root.position.x < 1);
    moveClip(a, 0.3, "walk");
    assert(Math.abs(root.position.x - 1) < 0.001);
    moveClip(a, 0.31, "run");
    moveClip(a, 0.6, "run");
    assert(Math.abs(root.position.x - 2) < 0.001);
    moveClip(a, 0.61, "jump");
    moveClip(a, 0.9, "jump");
    assert(Math.abs(root.position.x - 3) < 0.001);
    moveClip(a, 0);
    assert.equal(root.position.x, 0);
    const cam = new T.PerspectiveCamera(),
      row = saved.find((r) => r.id === 2),
      st = { view: "first", yaw: 0, pitch: 0 };
    positionCharacterCamera(cam, row, st);
    assert.deepEqual(cam.position.toArray(), [
      row.p[0],
      row.p[1] + 0.5,
      row.p[2],
    ]);
    positionCharacterCamera(cam, row, { ...st, view: "third" });
    assert.equal(cam.position.z, row.p[2] + 3);
    console.log(
      "PASS: native scene save/reopen, real compound doorway + wall, walk/run/jump & camera, crossfading clips and Stop restore.",
    );
  } finally {
    project.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
