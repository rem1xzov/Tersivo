const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  es = require("esbuild");
const root = path.join(__dirname, ".."),
  sample = () =>
    JSON.parse(
      fs.readFileSync(path.join(root, "samples/WindwardStation.tersivo")),
    );
async function main() {
  const { setup } = require("../tests/project-test.cjs"),
    { core, tmp, out, Project } = await setup();
  let p;
  try {
    const lib = path.join(out, "studio-asset-api.cjs");
    es.buildSync({
      stdin: {
        contents:
          'export {studioAsset} from "./studio-kit";export {loadAsset} from "./assets";',
        resolveDir: path.join(root,"src"),
      },
      platform: "node",
      bundle: true,
      outfile: lib,
      logLevel: "error",
    });
    const { studioAsset, loadAsset } = require(lib),
      doc = sample();
    p = new Project(core, doc);
    const scene = p.active;
    for (const key of ["relay", "rotor", "pine", "case"]) {
      const { id, ...asset } = studioAsset(key);
      assert.deepEqual(asset, doc.assets[id]);
      const g = JSON.parse(Buffer.from(asset.data.split(",")[1], "base64"));
      assert.match(g.asset.copyright, /MIT/);
      assert(g.buffers.every((b) => b.uri.startsWith("data:")));
      assert(g.meshes.length >= 2);
      const triangles = g.meshes
        .flatMap((m) => m.primitives)
        .reduce((s, v) => s + g.accessors[v.attributes.POSITION].count / 3, 0);
      assert(triangles >= 12 && triangles < 3000);
      assert.equal(
        g.animations?.length || 0,
        key === "relay" ? 2 : key === "case" ? 0 : 1,
      );
      const file = path.join(tmp, key + ".gltf");
      fs.writeFileSync(file, JSON.stringify(g));
      assert.equal(loadAsset(file, "Model").data, asset.data);
    }
    assert.throws(() => studioAsset("__proto__"));
    scene.run("set", { id: 2, animation: { clip: -1, speed: 1 } });
    assert.equal(scene.rows()[1].animation.clip, -1);
    assert.throws(() =>
      scene.run("set", { id: 2, animation: { clip: 0, speed: 50 } }),
    );
    assert.throws(() =>
      scene.run("set", {
        id: 2,
        feedback: {
          event: "win",
          particles: "sparks",
          sound: "chime",
          volume: 12,
        },
      }),
    );
    assert.throws(() =>
      scene.run("set", {
        id: 2,
        feedback: {
          event: "win",
          particles: "net",
          sound: "chime",
          volume: 0.5,
        },
      }),
    );
    scene.run("undo");
    p.play();
    p.active.game.keys.add("KeyW");
    for (let i = 0; i < 200 && !p.active.game.result; i++) p.tick(1 / 60);
    assert.equal(p.active.game.result, "You win");
    assert.equal(p.active.game.score, 1);
    p.stop();
    assert.deepEqual(
      new Set(Object.keys(p.serialize().assets)),
      new Set(Object.keys(doc.assets)),
    );
    console.log(
      "PASS Field Kit license/provenance, 4 embedded importable glTFs, clip/event schema and limits, sample 3D collection and save",
    );
  } finally {
    p?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
