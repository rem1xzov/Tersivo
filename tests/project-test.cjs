// Requires the real Esengine SDK/WASM, as provided by the normal build.
const es = require("esbuild"),
  fs = require("fs"),
  path = require("path"),
  os = require("os"),
  assert = require("node:assert/strict"),
  { pathToFileURL } = require("url");
async function setup(
  buildDir = path.resolve(process.env.TERSIVO_OUT || "out"),
) {
  const root = path.resolve(process.env.TERSIVO_CORE || "engine"),
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-project-")),
    out = path.join(tmp, "out");
  fs.mkdirSync(out);
  const target = path.join(out, "main.cjs");
  es.buildSync({
    stdin: {
      contents:
        'export {campaignController} from "./campaign-api";export {repairContext,applyRows} from "./scene-delta";export {editContext} from "./harness";export {Project} from "./project";export {exportGame} from "./export";export {initialize} from "./simulation";export {checkWav} from "./wav";export {saveProjectDocument} from "./project-io";',
      resolveDir: require("node:path").resolve(__dirname, "../src"),
    },
    platform: "node",
    bundle: true,
    alias: { esengine: path.join(root, "sdk/dist/index.js") },
    outfile: target,
    logLevel: "error",
  });
  const mod = require(target),
    factory = (
      await import(pathToFileURL(path.join(buildDir, "esengine.mjs")).href)
    ).default;
  await mod.initialize();
  const core = await factory({
    wasmBinary: fs.readFileSync(path.join(buildDir, "esengine.wasm")),
  });
  return { ...mod, core, out, tmp };
}
const sample = () =>
  JSON.parse(
    fs.readFileSync(
      path.join(require("node:path").resolve(__dirname, ".."), "samples/TwinBeacons.tersivo"),
      "utf8",
    ),
  );
module.exports = { setup, sample };
if (require.main === module)
  (async () => {
    const { Project, checkWav, saveProjectDocument, core, tmp } = await setup();
    const p = new Project(core, sample());
    const original = p.scene.rows();
    try {
      await require("./procedural-mesh.test.cjs").main();
      await require("./scene-contract.test.cjs").exercise(Project,core,tmp);
      require("./gameplay-architecture.cjs").projects(Project,core);
      require("./deleted-objects.cjs").exercise(Project,core);
      assert.equal(p.info().start, "east");
      const prefab = p.edit({ op: "prefabSave", entityId: 5, name: "Beacon" });
      assert.equal(p.info().prefabs.length, 2);
      const added = p.edit({ op: "addScene", name: "Third" }).id;
      const group = p.scene.run("create", { kind: "Group", name: "Group" });
      p.scene.run("create", { kind: "Cube", name: "Child", parent: group });
      const pp = p.edit({ op: "prefabSave", entityId: group, name: "Joined" });
      const placed = p.edit({ op: "prefabPlace", id: pp.id, at: [3, 0, 0] }).id;
      assert(
        p.scene.rows().some((o) => o.parent === placed && o.name === "Child"),
      );
      p.scene.run("undo");
      assert(!p.scene.items.has(placed));
      p.scene.run("redo");
      assert(p.scene.items.has(placed));
      p.edit({ op: "switchScene", id: "east" });
      assert.deepEqual(p.scene.rows(), original);
      p.play();
      assert.throws(() => p.edit({ op: "addScene", name: "No" }));
      p.active.game.keys.add("KeyD");
      for (let i = 0; i < 120 && p.info().preview === "east"; i++)
        p.tick(1 / 60);
      assert.equal(p.info().preview, "west");
      assert.equal(p.info().current, "east");
      p.active.game.keys.add("KeyA");
      for (let i = 0; i < 120; i++) p.tick(1 / 60);
      assert.equal(p.active.game.result, "You win");
      p.stop();
      assert.deepEqual(p.scene.rows(), original);
      p.edit({ op: "renameScene", id: added, name: "Archive" });
      const file = path.join(tmp, "Reopen.tersivo");
      saveProjectDocument(file, p.serialize());
      saveProjectDocument(file, p.serialize());
      const saved = JSON.parse(fs.readFileSync(file, "utf8"));
      const rebuilt = new Project(core, saved);
      try {
        assert.equal(rebuilt.info().levels[2].name, "Archive");
        assert.equal(rebuilt.info().prefabs.length, 3);
        assert.equal(
          rebuilt.info().levels[1].music,
          Object.keys(saved.assets)[0],
        );
      } finally {
        rebuilt.close();
      }
      const legacy = new Project(
        core,
        JSON.parse(
          fs.readFileSync(path.join(require("node:path").resolve(__dirname, ".."), "samples/BatteryVault.tersivo")),
        ),
      );
      assert(!legacy.info().menu);
      assert.equal(legacy.info().levels.length, 1);
      legacy.close();
      assert.throws(() => new Project(core, { ...saved, start: "missing" }));
      assert.throws(() =>
        p.edit({ op: "music", id: "west", asset: "missing" }),
      );
      assert.throws(() => p.edit({ op: "linkWin", id: "east", to: "missing" }));
      assert.throws(() => p.edit({ op: "prefabPlace", id: "missing" }));
      const audio = Buffer.from(
        Object.values(saved.assets)[0].data.split(",")[1],
        "base64",
      );
      assert(checkWav(audio));
      assert.throws(() => checkWav(Buffer.alloc(12)));
      const tooLong = Buffer.from(audio);
      tooLong.writeUInt32LE(999999, 40);
      assert.throws(() => checkWav(tooLong));
      console.log(
        "PASS: real C++/WASM scene transitions, skip-to-end win/reset isolation, v2 import, v3 reopen, parented prefabs+undo/redo, bounded music, invalid links.",
      );
    } finally {
      p.close();
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  })().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
