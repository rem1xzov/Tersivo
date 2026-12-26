const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-profile-"));
const entry = path.join(tmp, "profiler.cjs");
require("esbuild").buildSync({
  stdin: {
    contents:
      'export * from "./runtime-profiler";export * from "./simulation";export * from "./compile";',
    resolveDir: path.resolve(__dirname, "../src"),
  },
  outfile: entry,
  bundle: true,
  platform: "node",
  format: "cjs",
});
const { RuntimeProfiler, Game, compile, initialize } = require(entry);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("bounded samples, nearest-rank p95, scoped and opt-in memory, stale sessions", () => {
  let t = 0,
    reads = 0;
  let m = { rssBytes: 65536, heapUsedBytes: 10, heapTotalBytes: 20 };
  const p = new RuntimeProfiler(
    () => t,
    () => {
      reads++;
      return m;
    },
    () => ({ freeBytes: 80, totalBytes: 100 }),
  );
  const owner = {},
    game = {};
  assert.deepEqual(p.read(owner), { version: 1, phase: "off" });
  assert.equal(p.bind(owner, game), undefined);
  assert.equal(reads, 0);
  const id = p.start(owner, game, "intro");
  assert.equal(reads, 1);
  assert.equal(p.start(owner, game, "intro"), id);
  assert.equal(p.bind(owner, game), p);
  assert.deepEqual(p.read(owner).systemMemory, {
    freeBytes: 80,
    totalBytes: 100,
  });
  assert.equal(p.read(owner).viewport.fps, null);
  assert.equal(p.read(owner).simulation.stepMs, null);
  assert.equal(p.appendFrames({}, id, [1]), false);
  assert.equal(p.appendFrames(owner, id, [20, 0]), false);
  assert.equal(p.appendFrames(owner, id, Array(181).fill(1)), false);
  assert.equal(p.appendFrames(owner, id, [Infinity]), false);
  assert.equal(p.appendFrames(owner, id, [Number.MIN_VALUE]), false);
  p.appendFrames(owner, id, [20, 20, 10, 30]);
  let v = p.read(owner);
  assert.equal(v.viewport.fps, 50);
  assert.deepEqual(v.viewport.frameMs, { mean: 20, p95: 30, max: 30 });
  p.appendFrames(owner, id, Array(180).fill(25));
  for (let i = 0; i < 190; i++) {
    const f = p.begin();
    f.physicsMs = i;
    f.scriptsMs = i * 0.1;
    f.scripts.set(12, 1);
    f.scripts.set(7, 3);
    p.end(f, i);
  }
  v = p.read(owner);
  assert.equal(v.viewport.frames, 180);
  assert.equal(v.viewport.fps, 40);
  assert.equal(v.simulation.steps, 180);
  assert.deepEqual(v.simulation.stepMs, { mean: 99.5, p95: 180, max: 189 });
  assert.equal(v.simulation.topScripts[0].id, 7);
  assert.equal(v.simulation.topScripts[0].totalMs, 540);
  t = 999;
  p.read(owner);
  assert.equal(reads, 1);
  t = 1000;
  p.read(owner);
  assert.equal(reads, 2);
  assert.equal(p.stop(owner, id), true);
  assert.equal(p.read(owner).phase, "stopped");
  assert.equal(p.appendFrames(owner, id, [2]), false);
  const id2 = p.start(owner, game, "intro");
  assert.notEqual(id, id2);
  assert.equal(p.stop(owner, id), false);
  assert.equal(p.read(owner).viewport.frames, 0);
  p.bind(owner, {});
  assert.equal(p.read(owner).phase, "stopped");
  p.bind({}, game);
  assert.equal(p.read(owner).phase, "off");
  m = { ...m, rssBytes: NaN };
  p.start(owner, game, "intro");
  assert.equal(p.read(owner).editorMainMemory, null);
});

test("capture observes the same real Cannon + QuickJS simulation without changing its result", async () => {
  await initialize();
  const base = {
    role: "None",
    body: "Off",
    mass: 1,
    bounce: 0.2,
    p: [0, 0, 0],
    r: [0, 0, 0],
    s: [1, 1, 1],
  };
  const rows = [
    {
      ...base,
      id: 1,
      name: "floor",
      kind: "Floor",
      body: "Static",
      p: [0, -0.5, 0],
      s: [8, 1, 8],
    },
    {
      ...base,
      id: 2,
      name: "moving",
      kind: "Cube",
      p: [0, 3, 0],
      body: "Dynamic",
    },
    {
      ...base,
      id: 3,
      name: "spinner",
      kind: "Cube",
      p: [4, 0, 1],
      script: "const spin: number=12;self.r[1]+=dt*spin;",
    },
  ];
  const code = compile(rows),
    owner = {},
    p = new RuntimeProfiler(
      () => performance.now(),
      () => {
        const m = process.memoryUsage();
        return {
          rssBytes: m.rss,
          heapUsedBytes: m.heapUsed,
          heapTotalBytes: m.heapTotal,
        };
      },
    );
  const a = new Game(structuredClone(rows), code, true),
    b = new Game(structuredClone(rows), code, true);
  try {
    p.start(owner, b, "intro");
    b.profiler = p.bind(owner, b);
    for (let n = 0; n < 12; n++) {
      a.step(1 / 60);
      b.step(1 / 60);
    }
    const report = p.read(owner);
    assert.deepEqual(a.rows, b.rows);
    assert(a.rows[1].p[1] < 3);
    assert(a.rows[2].r[1] > 0);
    assert.equal(report.simulation.steps, 12);
    assert(report.simulation.physicsMs.mean > 0);
    assert(report.simulation.scriptsMs.mean > 0);
    assert(report.editorMainMemory.rssBytes > 0);
    assert.equal(report.simulation.topScripts[0].id, 3);
    assert.equal(report.simulation.topScripts[0].activeSteps, 12);
    assert.equal(report.viewport.fps, null);
    assert(!JSON.stringify(report).includes("spinner"));
  } finally {
    a.close();
    b.close();
  }
});
