// Real project import/save/fork, project-review transaction, in-editor Play and export paths.
// Requires the same built SDK/WASM and assets as tests/project-test.cjs.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  es = require("esbuild");
const { setup, sample } = require("./project-test.cjs");
const layout = [
  { id: "lives", kind: "health" },
  { id: "bag", kind: "inventory", anchor: "top-right" },
  { id: "mission", kind: "objective" },
  { id: "read", kind: "button", label: "Field journal", action: "openMenu" },
  { id: "interact", kind: "button", action: "interact" },
  {
    id: "title",
    kind: "label",
    label: "<b>Journal</b>",
    screen: "menu",
    anchor: "center",
  },
];
module.exports.layout = layout;
async function test() {
  const { core, out, tmp, Project, exportGame, saveProjectDocument } =
    await setup();
  let p = new Project(core, sample()),
    rev = 3;
  try {
    const cjs = path.join(out, "tx.cjs");
    es.buildSync({
      stdin: {
        contents:
          'export {projectTransactions,campaignGraph} from "./campaign-harness";export {GameUiSession,gameUILayout} from "./game-ui";',
        resolveDir: path.resolve("src"),
      },
      outfile: cjs,
      alias: {
        esengine: path.resolve(
          process.env.TERSIVO_CORE || "engine",
          "sdk/dist/index.js",
        ),
      },
      bundle: true,
      external: ["electron"],
      platform: "node",
      logLevel: "error",
    });
    const {
      campaignGraph,
      projectTransactions,
      GameUiSession,
      gameUILayout,
    } = require(cjs);
    const tx = projectTransactions({
      get: () => ({ p, revision: rev }),
      swap: (n) => {
        p = n;
        return ++rev;
      },
    });
    assert.deepEqual(p.info().ui, []);
    assert.equal(p.info().uiMenu, false);
    const good = gameUILayout.parse(layout);
    for (const a of [
      [...layout, layout[0]],
      [{ id: "bad", kind: "button", action: "launch" }],
      [{ id: "bad", kind: "label", label: "" }],
      [{ id: "bad", kind: "health", css: "url(example)" }],
      [{ id: "bad", kind: "button", action: "closeMenu", screen: "hud" }],
      Array.from({ length: 17 }, (_, i) => ({ id: "n" + i, kind: "health" })),
    ])
      assert.equal(gameUILayout.safeParse(a).success, false);
    const pack = (rev) => ({
      revision: rev,
      actions: [{ op: "setGameUI", widgets: layout }],
    });
    let q = tx.propose(pack(rev), "MCP");
    assert.equal(q.status, "awaiting_user");
    assert.deepEqual(p.info().ui, []);
    assert.equal(tx.review().changes[0].action.op, "setGameUI");
    assert.equal(tx.decision(q.id, false).status, "declined");
    q = tx.propose(pack(rev), "MCP");
    assert.equal(tx.decision(q.id, true).status, "committed");
    assert.deepEqual(campaignGraph(p, rev).ui, good);
    tx.revert();
    assert.deepEqual(p.doc.ui, []);
    assert.throws(
      () =>
        p.edit({ op: "setGameUI", widgets: [], projectId: "old", base: [] }),
      /changed/,
    );
    p.edit({
      op: "setGameUI",
      widgets: layout,
      base: [],
      projectId: p.info().id,
    });
    assert.throws(
      () =>
        p.edit({
          op: "setGameUI",
          widgets: [],
          base: [],
          projectId: p.info().id,
        }),
      /changed/,
    );
    const f = path.join(tmp, "UI.tersivo");
    saveProjectDocument(f, p.serialize());
    const clone = new Project(core, JSON.parse(fs.readFileSync(f, "utf8")));
    assert.deepEqual(clone.info().ui, good);
    clone.close();
    p.play();
    assert.equal(p.gameUiInput({ widget: "bogus" }), false);
    assert.equal(p.gameUiInput({ widget: "read" }), true);
    assert(p.info().uiMenu);
    const time = p.active.game.time;
    p.tick(1 / 60);
    assert.equal(time, p.active.game.time);
    assert.equal(p.gameUiInput({ widget: "interact" }), false);
    assert.equal(p.gameUiInput({ dismiss: true }), true);
    p.tick(1 / 60);
    assert(p.active.game.time > time);
    p.stop();
    assert(!p.info().uiMenu);
    const sess = new GameUiSession(),
      game = { keys: new Set(["KeyW"]) };
    let keys;
    assert(sess.dispatch(good, { widget: "interact" }, game));
    sess.step(game, () => {
      keys = [...game.keys];
    });
    assert.deepEqual(keys, ["KeyW", "KeyE"]);
    assert.deepEqual([...game.keys], ["KeyW"]);
    sess.step(game, () => {
      keys = [...game.keys];
    });
    assert.deepEqual(keys, ["KeyW"]);
    for (const name of [
      "NOTICE",
      "LICENSE",
      "Dependencies.txt",
      "THREE-LICENSE",
      "player.js",
      "android-builder.cjs",
    ])
      fs.copyFileSync(
        path.resolve(process.env.TERSIVO_OUT || "out", name),
        path.join(out, name),
      );
    fs.copyFileSync("LICENSE", path.join(tmp, "LICENSE"));
    const snapshotTitle = p.info().title;
    const writing = exportGame(tmp, "web", p.scene, p.serialize());
    // Simulate another editor command while the export awaits filesystem I/O.
    p.edit({op:"menu",title:"Later revision",enabled:true});
    p.edit({op:"setGameUI",widgets:[]});
    const file = await writing;
    const doc = fs.readFileSync(file.entry, "utf8"),
      raw = doc.match(
        /<script type="application\/json" id="data">([^<]+)<\/script>/,
      )[1];
    console.log("Export title:",JSON.parse(raw).title,"expected:",snapshotTitle);
    assert.equal(JSON.parse(raw).title,snapshotTitle);
    assert.deepEqual(JSON.parse(raw).ui, good);
    assert(raw.includes("\\u003cb>Journal"));
    console.log(
      "PASS game UI schema, reviewed agent proposal/decline/rollback, local edit + stale guard, disk reopen, paused preview, one-step interaction, HTML export.",
    );
  } finally {
    p.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
if (require.main === module)
  test().catch((e) => {
    console.error(e);
    process.exit(1);
  });
