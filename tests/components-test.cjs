// Playable regression with real cannon-es and the same Game used by exports.
const es = require("esbuild"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-components-"));
async function check() {
  const target = path.join(dir, "test.cjs");
  es.buildSync({
    stdin: {
      contents:
        'export * from "./simulation";export * from "./props";export * from "./triggers";export * from "./components";export * from "./harness";',
      resolveDir: require("node:path").resolve(__dirname, "../src"),
    },
    platform: "node",
    bundle: true,
    outfile: target,
  });
  const {
    Game,
    initialize,
    trigger,
    Triggers,
    Resources,
    hud,
    clockText,
    playtest,
  } = require(target);
  await initialize();
  const sample = JSON.parse(
    fs.readFileSync(
      path.join(require("node:path").resolve(__dirname, ".."), "samples", "BatteryVault.tersivo"),
      "utf8",
    ),
  );
  const game = () =>
    new Game(
      structuredClone(sample.objects).map((o) => ({
        body: "Off",
        mass: 1,
        bounce: 0.2,
        role: "None",
        ...o,
      })),
      [],
    );
  const ticks = (g, k, n) => {
    g.keys = new Set(k ? [k] : []);
    for (let i = 0; i < n; i++) g.step(1 / 60);
  };
  const g = game();
  try {
    ticks(g, null, 2);
    assert.match(hud(g.status()), /Energy: 0/);
    assert.match(hud(g.status()), /Reactor: 0:45/);
    ticks(g, "KeyD", 100);
    assert(g.player.p[0] < 1.6, "locked gate must physically stop the player");
    assert.deepEqual(g.status().flags, []);
    assert(!g.hidden.has(9));
    assert(g.physics.bodies.has(9));
    ticks(g, "KeyA", 100);
    assert.equal(g.status().meters.energy, 2);
    ticks(g, "KeyD", 180);
    assert.equal(g.status().meters.energy, 0);
    assert(g.status().flags.includes("unlocked"));
    assert(!g.physics.bodies.has(9));
    assert(g.hidden.has(9));
    assert.equal(g.result, "You win");
    assert.match(hud(g.status()), /Reactor online/);
  } finally {
    g.close();
  }
  const g2 = game();
  try {
    ticks(g2, null, 2730);
    assert.equal(g2.result, "Game over");
    assert.equal(g2.status().clock.seconds, 0);
    assert(g2.physics.bodies.has(9));
    assert.equal(g2.hidden.size, 0);
  } finally {
    g2.close();
  }
  const inputRows = sample.objects.map((o) => ({
    parent: null,
    body: "Off",
    mass: 1,
    bounce: 0.2,
    role: "None",
    ...o,
  }));
  const probe = playtest(inputRows, {
    steps: [
      { keys: ["KeyA"], frames: 76 },
      { keys: ["KeyD"], frames: 156 },
    ],
    expect: {
      result: "win",
      flag: "unlocked",
      meter: { key: "energy", value: 0 },
    },
  });
  assert.equal(probe.passed, true);
  assert(probe.clock.seconds > 0);
  assert.equal(
    playtest(inputRows, {
      steps: [{ keys: [], frames: 1 }],
      expect: { meter: { key: "missing", value: 0 } },
    }).passed,
    false,
  );
  const zone = (id, x, t) => ({
    id,
    p: [x, 0, 0],
    kind: "Sphere",
    trigger: { when: "enter", radius: 0.5, ...t },
  });
  const z = new Triggers(
    [
      zone(1, 0, { meter: { key: "x", add: 1, label: "X" } }),
      zone(8, 3, { meter: { key: "x", add: -1 }, set: "a" }),
      zone(9, 3, { meter: { key: "x", add: -1 }, set: "b" }),
    ].reverse(),
  );
  z.step({ p: [0, 0, 0] }, 0.016);
  z.step({ p: [3, 0, 0] }, 0.016);
  assert.deepEqual([...z.flags], ["a"]);
  assert.equal(z.resources.status().meters.x, 0);
  const old = new Triggers([
    zone(1, 0, { meter: { key: "x", add: 1 } }),
    zone(2, 0, { meter: { key: "x", min: 1 }, set: "spent" }),
  ]);
  old.step({ p: [0, 0, 0] }, 0.01);
  assert(!old.flags.size);
  old.step({ p: [1, 0, 0] }, 0.01);
  old.step({ p: [0, 0, 0] }, 0.01);
  assert(old.flags.has("spent"));
  assert.throws(
    () =>
      new Resources([
        { id: 1, kind: "Cube", body: "Dynamic", door: { flag: "open" } },
      ]),
  );
  assert.throws(
    () =>
      new Resources(
        Array.from({ length: 17 }, (_, i) =>
          zone(i, 0, { meter: { key: "k" + i, add: 1 } }),
        ),
      ),
  );
  assert.equal(clockText(60), "1:00");
  for (const t of [
    { clock: { seconds: 0.5, label: "Time" } },
    { meter: { key: "x", add: 1000 } },
    { clock: { seconds: 4, label: "" } },
  ])
    assert(!trigger.safeParse({ when: "enter", radius: 1, ...t }).success);
  for (const o of sample.objects)
    if (o.trigger) assert(trigger.safeParse(o.trigger).success);
  console.log(
    "PASS: physical locked door, real movement/collection/payment/win, timer loss, reset, deterministic simultaneous spends, invalid components.",
  );
}
check()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(dir, { force: true, recursive: true }));
