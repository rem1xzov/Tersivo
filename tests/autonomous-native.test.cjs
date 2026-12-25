const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  { pathToFileURL } = require("node:url");
async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-auto-native-"));
  let scene;
  try {
    const coreRoot = path.resolve(process.env.TERSIVO_CORE || "engine");
    require("esbuild").buildSync({
      stdin: {
        resolveDir: require("node:path").resolve(__dirname, "../src"),
        loader: "ts",
        contents:
          'export * from "./autonomous-agent";export * from "./autonomous-provider";export * from "./harness";export {Scene} from "./scene";export {initialize} from "./simulation";',
      },
      external: ["koffi"],
      alias: { esengine: coreRoot + "/sdk/dist/index.js" },
      bundle: true,
      format: "cjs",
      platform: "node",
      outfile: dir + "/runtime.cjs",
      logLevel: "error",
    });
    const src = coreRoot + "/build/wasm/public/sdk/";
    fs.copyFileSync(src + "esengine.js", dir + "/esengine.mjs");
    const {
      createAutonomousAgent,
      requestPlan,
      playtest,
      editContext,
      Scene,
      initialize,
    } = require(dir + "/runtime.cjs");
    await initialize();
    const native = await (
      await import(pathToFileURL(dir + "/esengine.mjs").href)
    ).default({ wasmBinary: fs.readFileSync(src + "esengine.wasm") });
    scene = new Scene(native);
    assert(scene.world.hasCpp);
    let revision = 0;
    const api = createAutonomousAgent({
      capture: () => ({ revision, rows: scene.rows(), next: scene.next }),
      unchanged: (b) => revision === b.revision,
      context: (rows, p) => editContext(rows, p, [], [], false),
      stage: (b) => {
        const s = new Scene(native, b.rows);
        s.next = b.next;
        return s;
      },
      test: playtest,
      model: (cfg, k, input, signal, onUsage) =>
        requestPlan(cfg, k, input, signal, onUsage, () => ""),
      commit: (b, actions) => {
        assert.equal(revision, b.revision);
        scene.batch(actions);
        revision++;
      },
    });
    const call=async (op, a) => {
      if (op === "state")
        return { objects: scene.rows(), count: scene.rows().length };
      if (op === "undo") {
        scene.run("undo");
        revision++;
        return;
      }
      return {
        autoPlan: api.start,
        autoApprove: api.approve,
        autoStatus: api.status,
      }[op](a);
    };
    await require("./autonomous-e2e.cjs").scenario(call);
    await require("./script-run-e2e.cjs")(call);
  } finally {
    scene?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
