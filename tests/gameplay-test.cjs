// Run from any host: node gameplay-test.cjs. Exercises shipped Game and QuickJS
// (same path called by the editor and both types of export). No network or GPU.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const esbuild = require("esbuild");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-rules-"));
const entry = path.join(dir, "rules.cjs");
esbuild.buildSync({
  stdin: {
    contents:
      'export * from "./simulation";export * from "./compile";export * from "./props";export * from "./triggers";export * from "./generator";',
    resolveDir: require("node:path").resolve(__dirname, "../src"),
  },
  platform: "node",
  bundle: true,
  format: "cjs",
  outfile: entry,
});
const { Game, initialize, compile, trigger, Triggers, hud, generate } = require(
  entry,
);
const sample = JSON.parse(
  fs.readFileSync(path.join(require("node:path").resolve(__dirname, ".."), "samples", "Keygate.tersivo")),
);
const norm = (row) => ({
  role: "None",
  body: "Off",
  mass: 1,
  bounce: 0.2,
  p: [0, 0.5, 0],
  r: [0, 0, 0],
  s: [1, 1, 1],
  ...row,
});
const make = (raw) => {
  const rows = structuredClone(raw).map(norm);
  for (const row of rows) if (row.trigger) trigger.parse(row.trigger);
  return new Game(rows, compile(rows));
};
function tick(g, key, n) {
  g.keys = new Set(key ? [key] : []);
  for (let i = 0; i < n; i++) g.step(1 / 60);
}
async function run() {
  await initialize();
  require("./gameplay-architecture.cjs").simulate(Game,compile);
  const design = {
    layout: "route",
    title: "Quest",
    message: "Key then gate",
    floor: "#323940",
    player: "#aaffbb",
    speed: 3,
    checkpoints: [
      { name: "Key", x: -2, z: 0, color: "#ffcc44", objective: "Find key" },
      { name: "Gate", x: 2, z: 0, color: "#44ccee", objective: "Reach exit" },
    ],
  };
  const generated = generate(design);
  assert.equal(generated.replace, true);
  assert(
    generated.actions.every((a) => a.op === "create") &&
      generated.actions.length <= 25,
  );
  let g = make(generated.actions.map((a, i) => ({ ...a, id: i + 1 })));
  try {
    tick(g, null, 3);
    assert.equal(g.status().objective, "Find key");
    tick(g, "KeyD", 42);
    assert.equal(g.result, "");
    tick(g, "KeyA", 84);
    assert.deepEqual(g.status().flags, ["checkpoint_1"]);
    assert.equal(g.status().objective, "Reach exit");
    tick(g, "KeyD", 90);
    assert.equal(g.result, "You win");
  } finally {
    g.close();
  }
  assert.throws(() =>
    generate({
      ...design,
      checkpoints: [design.checkpoints[0], design.checkpoints[0]],
    }),
  );
  assert.throws(() =>
    generate({
      ...design,
      checkpoints: [
        design.checkpoints[0],
        { ...design.checkpoints[1], x: 0, z: 0 },
      ],
    }),
  );
  const classic = generate({
    layout: "ring",
    message: "Collect them",
    title: "Orbit",
    player: "#aaffbb",
    floor: "#223344",
    prize: "#ffff22",
    speed: 4,
    count: 6,
    hazards: 2,
  });
  assert.equal(classic.actions.filter((x) => x.role === "Pickup").length, 6);
  g = make(sample.objects);
  try {
    tick(g, null, 5);
    assert.match(hud(g.status()), /Touch the gold/);
    tick(g, "KeyD", 42);
    assert.equal(g.result, "");
    assert.equal(g.score, 0);
    tick(g, "KeyA", 84);
    assert.deepEqual(g.status().flags, ["have_key"]);
    assert.match(hud(g.status()), /Key found/);
    assert.equal(g.result, "");
    tick(g, "KeyD", 90);
    assert.equal(g.result, "You win");
    assert.equal(g.total, 0);
    assert.match(hud(g.status()), /Gate unlocked/);
  } finally {
    g.close();
  }
  g = make(sample.objects);
  try {
    tick(g, null, 2);
    assert.deepEqual(g.status().flags, []);
    assert.equal(
      g.status().objective,
      "Touch the gold key on the left, then the blue beacon on the right.",
    );
  } finally {
    g.close();
  }
  const object = (id, rule) => ({
    id,
    kind: "Cube",
    p: [0, 0, 0],
    trigger: { when: "enter", radius: 1, ...rule },
  });
  for (const zones of [
    [object(2, { require: "key", finish: "win" }), object(3, { set: "key" })],
    [object(3, { set: "key" }), object(2, { require: "key", finish: "win" })],
  ]) {
    const t = new Triggers(zones);
    assert.equal(t.step({ p: [0, 0, 0] }), undefined);
    assert.deepEqual([...t.flags], ["key"]);
    t.step({ p: [2, 0, 0] });
    assert.equal(t.step({ p: [0, 0, 0] }), "win");
  }
  const t = new Triggers([
    object(1, { when: "leave", finish: "lose", once: false }),
    object(2, { when: "leave", finish: "win" }),
  ]);
  assert.equal(t.step({ p: [2, 0, 0] }), undefined);
  for (let i = 0; i < 2; i++) {
    assert.equal(t.step({ p: [0, 0, 0] }), undefined);
    assert.equal(t.step({ p: [2, 0, 0] }), "lose");
  }
  assert.throws(
    () => new Triggers([{ ...object(1, { set: "ok" }), parent: 8 }]),
  );
  for (const v of [
    { radius: 0 },
    { set: "a b" },
    { finish: "destroy" },
    { message: "a".repeat(121) },
  ])
    assert.equal(
      trigger.safeParse({ when: "enter", radius: 1, set: "ok", ...v }).success,
      false,
    );
  assert.equal(trigger.safeParse({ when: "enter", radius: 1 }).success, false);
  // 0.0.4 collection + QuickJS animation behavior remains intact.
  g = make([
    ...sample.objects.slice(0, 4),
    norm({
      id: 9,
      kind: "Sphere",
      role: "Pickup",
      script: "const spin: number=12;self.r[1]+=dt*spin;",
    }),
  ]);
  try {
    tick(g, null, 1);
    assert.equal(g.score, 1);
    assert.equal(g.result, "You win");
    assert.ok(g.rows[4].r[1] > 0);
  } finally {
    g.close();
  }
  console.log(
    "PASS: Generated route and classic ring; Keygate locked / unlock / win / reset; flag timing, exit events, loss priority, invalid rules, legacy pickups and QuickJS.",
  );
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(dir, { recursive: true, force: true }));
