const assert = require("node:assert/strict"),
  es = require("esbuild"),
  fs = require("node:fs"),
  path = require("node:path");
const { setup } = require("./project-test.cjs");
const state = (name, property, keys, loop = false) => ({
  name,
  duration: 1,
  loop,
  tracks: [{ property, interpolation: "linear", keys }],
});
const graph = () => ({
  initial: "Closed",
  states: [
    state(
      "Closed",
      "r.y",
      [
        [0, 0],
        [1, 60],
      ],
      true,
    ),
    state("Open", "r.y", [
      [0, 90],
      [1, 90],
    ]),
  ],
  transitions: [
    {
      from: "Closed",
      to: "Open",
      when: { on: "held", key: "KeyE" },
      blend: 0.2,
    },
    {
      from: "Open",
      to: "Closed",
      when: { on: "flag", flag: "reset" },
      blend: 0,
    },
  ],
});
const ui = () => ({
  initial: "Appear",
  states: [
    state("Appear", "ui.opacity", [
      [0, 0],
      [1, 1],
    ]),
  ],
  transitions: [],
});
async function main() {
  const { Project, core, tmp } = await setup();
  const p = new Project(core);
  try {
    const bundle = path.join(tmp, "timeline.cjs");
    es.buildSync({
      stdin: {
        contents:
          'export * from "./timeline";export {batch,playtest,queryScene,editContext} from "./harness";export {initialize} from "./simulation";export {gameUILayout} from "./game-ui";',
        resolveDir: path.resolve("src"),
      },
      outfile: bundle,
      platform: "node",
      bundle: true,
      logLevel: "error",
    });
    const {
      TimelinePlayer,
      sampleTrack,
      sceneTimeline,
      uiTimeline,
      batch,
      playtest,
      queryScene,
      editContext,
      initialize,
      gameUILayout,
    } = require(bundle);
    await initialize();
    const close = (a, b) => assert(Math.abs(a - b) < 1e-6, `${a} vs ${b}`),
      empty = new Set();
    for (const [interp, expect] of [
      ["linear", 0.25],
      ["smooth", 0.15625],
      ["step", 0],
    ]) {
      const tr = {
        interpolation: interp,
        keys: [
          [0, 0],
          [1, 1],
        ],
      };
      close(sampleTrack(tr, 0.25), expect);
      close(sampleTrack(tr, 1), 1);
      close(sampleTrack(tr, 2), 1);
    }
    const end = graph();
    end.transitions[0].when = { on: "end" };
    const t = new TimelinePlayer(end, () => 0);
    for (let i = 0; i < 60; i++) t.step(1 / 60, empty, empty);
    assert.equal(t.name, "Open");
    close(t.pose["r.y"], 60);
    t.step(0.1, empty, empty);
    close(t.pose["r.y"], 75);
    t.step(0.1, empty, new Set(["reset"]));
    assert.equal(t.name, "Closed");
    close(t.pose["r.y"], 0);
    const release = graph();
    release.transitions[0].when = { on: "released", key: "KeyD" };
    const keyPlayer = new TimelinePlayer(release, () => 0);
    keyPlayer.step(0.1, new Set(["KeyD"]), empty);
    assert.equal(keyPlayer.name, "Closed");
    keyPlayer.step(0.1, empty, empty);
    assert.equal(keyPlayer.name, "Open");
    const baseline = graph();
    baseline.transitions[0].blend = 0;
    baseline.states[1].tracks[0].property = "p.x";
    const basePlayer = new TimelinePlayer(baseline, (k) =>
      k === "r.y" ? 17 : 1,
    );
    basePlayer.step(0.1, new Set(["KeyE"]), empty);
    close(basePlayer.pose["r.y"], 17);
    close(basePlayer.pose["p.x"], 90);
    assert(
      sceneTimeline.safeParse(graph()).success &&
        uiTimeline.safeParse(ui()).success,
    );
    assert(
      !sceneTimeline.safeParse(ui()).success &&
        !uiTimeline.safeParse(graph()).success,
    );
    for (const mutate of [
      (g) => g.states[0].tracks[0].keys.push([0.2, 0]),
      (g) => g.states[0].tracks.push(g.states[0].tracks[0]),
      (g) => (g.states[0].tracks[0].keys[1][0] = 2),
      (g) => (g.transitions[0].to = "Ghost"),
      (g) => g.transitions.push(g.transitions[0]),
      (g) => (g.transitions[0].blend = 30),
      (g) => (g.states[1].name = g.states[0].name),
      (g) => (g.states[0].tracks[0].property = "globalThis.x"),
      (g) => (g.states[0].tracks[0].property = "s.x"),
    ]) {
      const g = graph();
      mutate(g);
      assert(!sceneTimeline.safeParse(g).success);
    }
    const over = graph();
    over.states = Array.from({ length: 6 }, (_, i) =>
      state(
        i ? "S" + i : "Closed",
        "p.y",
        Array.from({ length: 48 }, (_, k) => [k / 47, k]),
      ),
    );
    over.transitions = [];
    assert(!sceneTimeline.safeParse(over).success);
    const sc = p.scene,
      id = sc.run("create", { kind: "Cube", name: "Hinge", r: [0, 14, 0] });
    const apply = (revision, action) =>
      batch(sc, revision, { revision, actions: [action] });
    apply(1, { op: "set", id, timeline: graph() });
    // Reading or moving a validated component must not copy its authored arrays;
    // a replacement is revalidated and does not retain references to user input.
    const map = { cells: [".#", "##"], size: 1 };
    const tileId = sc.run("create", {
      kind: "Cube",
      body: "Static",
      p: [0, 0, 0],
      tilemap2d: map,
    });
    const same = sc.items.get(tileId).tilemap2d,
      oldAnim = sc.items.get(id).timeline;
    map.cells[0] = "XX";
    assert.equal(same.cells[0], ".#");
    sc.set({ id: tileId, p: [1, 0, 0] });
    sc.set({ id, p: [1, 0, 0] });
    assert.equal(sc.items.get(tileId).tilemap2d, same);
    assert.equal(sc.items.get(id).timeline, oldAnim);
    assert.throws(() =>
      sc.set({ id: tileId, tilemap2d: { size: 1, cells: ["#", "##"] } }),
    );
    assert.equal(sc.items.get(tileId).tilemap2d, same);
    const changed = { size: 2, cells: ["##", ".#"] };
    sc.set({ id: tileId, tilemap2d: changed });
    changed.cells[0] = "XX";
    assert.equal(sc.items.get(tileId).tilemap2d.cells[0], "##");
    sc.run("delete", { id: tileId });
    const row = () => sc.rows().find((o) => o.id === id);
    assert(
      !("keys" in queryScene(sc.rows(), 1, { ids: [id] }).objects[0].timeline),
    );
    assert.deepEqual(
      queryScene(sc.rows(), 1, { ids: [id] }).objects[0].timeline.states,
      ["Closed", "Open"],
    );
    const ctx = editContext(sc.rows(), "Hinge", [], [], false);
    assert(JSON.stringify(ctx).includes('"Closed"'));
    assert.deepEqual(
      ctx.objects.find((o) => o.id === id).timelineGraph,
      graph(),
    );
    const check = (rs, steps, expect) =>
      playtest(rs, { steps, expect: { timeline: expect } });
    const steps = [
      {
        keys: [],
        frames: 30,
        expect: {
          timeline: { id, state: "Closed", property: "r.y", value: 30 },
        },
      },
      { keys: ["KeyE"], frames: 1 },
      { keys: [], frames: 12 },
    ];
    const result = check(sc.rows(), steps, {
      name: "Hinge",
      state: "Open",
      property: "r.y",
      value: 90,
    });
    assert.equal(result.passed, true, JSON.stringify(result));
    assert.equal(result.observed.timeline.value, 90);
    assert.equal(
      check(sc.rows(), steps, { id, state: "Open", property: "p.x", value: 0 })
        .passed,
      false,
    );
    assert.equal(
      check(sc.rows(), steps, { id, state: "Closed" }).passed,
      false,
    );
    const twin = sc.run("create", {
      kind: "Cube",
      name: "Hinge",
      timeline: graph(),
    });
    assert.equal(
      check(sc.rows(), steps, { name: "Hinge", state: "Open" }).passed,
      false,
    );
    sc.run("delete", { id: twin });
    assert.throws(() => sc.run("set", { id, body: "Static" }));
    assert.throws(() =>
      sc.run("set", { id, spin: { axis: "y", degreesPerSecond: 10 } }),
    );
    assert.throws(() => sc.run("set", { id, script: "self.r[1]=0;" }));
    assert.equal(row().body, "Off");
    assert.deepEqual(row().timeline, graph());
    sc.run("set", { id, timeline: null });
    assert.equal(row().timeline, null);
    sc.run("undo");
    assert.deepEqual(row().timeline, graph());
    p.edit({
      op: "setGameUI",
      widgets: [
        { id: "notice", kind: "label", label: "ready", timeline: ui() },
      ],
    });
    assert(
      !gameUILayout.safeParse([
        { id: "bad", kind: "label", label: "Oops", timeline: graph() },
      ]).success,
    );
    const before = JSON.stringify(row()),
      saved = p.serialize(),
      reopened = new Project(core, structuredClone(saved));
    try {
      reopened.play();
      for (let i = 0; i < 30; i++) reopened.tick(1 / 60);
      close(reopened.active.rows().find((o) => o.id === id).r[1], 30);
      close(reopened.active.game.status().widgetPose.notice["ui.opacity"], 0.5);
      reopened.active.game.keys.add("KeyE");
      for (let i = 0; i < 14; i++) reopened.tick(1 / 60);
      close(reopened.active.rows().find((o) => o.id === id).r[1], 90);
      reopened.stop();
      assert.equal(
        JSON.stringify(reopened.scene.rows().find((o) => o.id === id)),
        before,
      );
    } finally {
      reopened.close();
    }
    console.log(
      "PASS timeline: strict budgets/ownership, curves, guarded crossfades, native persistence/stop/edit/undo, agent summary and measured assertions, HUD.",
    );
  } finally {
    p.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
module.exports = { graph, ui, main };
if (require.main === module)
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
