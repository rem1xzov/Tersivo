// Real cannon-es and native Estella C++/WASM. No stub editor state, AI or cloud.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
async function test() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-platformer-"));
  try {
    const eng = path.resolve(process.env.TERSIVO_CORE || "engine"),
      sdk = path.join(eng, "sdk/dist/index.node.js"),
      root = require("node:path").resolve(__dirname, ".."),
      artifact = path.join(temp, "test.cjs");
    require("esbuild").buildSync({
      stdin: {
        contents: `export * from './tilemap';export * from './collider-geometry';export * from './semantic-scene';export * from './platformer2d';export * from './plane2d';export * from './render2d';export * from './visuals';export * from './simulation';export * from './scene';export * from './assets';`,
        resolveDir: path.join(root, "src"),
      },
      platform: "node",
      bundle: true,
      alias: { esengine: sdk },
      outfile: artifact,
    });
    const {
      tileMask,
      mergedCells,
      resizeCells,
      makeTiles2D,
      makeColliderBody,
      semanticPage,
      platformerTemplate,
      props2d,
      tileRects,
      sizeCamera2D,
      stepSprite,
      makeCamera2D,
      makeSprite2D,
      Game,
      Scene,
      library,
      initialize,
    } = require(artifact);
    const source = platformerTemplate(),
      other = platformerTemplate();
    other.objects[0].name = "Changed";
    assert.notEqual(source.objects[0].name, other.objects[0].name);
    assert.deepEqual(
      { version: 2, ...source },
      JSON.parse(
        fs.readFileSync(path.join(root, "samples/RailRunner.tersivo")),
      ),
    );
    library.parse(source.assets);
    for (const a of Object.values(source.assets)) {
      const buf = Buffer.from(a.data.split(",")[1], "base64");
      assert.equal(buf.readUInt32BE(0), 0x89504e47);
      assert.equal(buf.readUInt32BE(16) % 4, 0);
    }
    assert(
      !props2d.sprite2d.safeParse({ columns: 1, rows: 1, frames: 2, fps: 3 })
        .success,
    );
    for (const cells of [
      ["#.", "..."],
      ["*"],
      ["#".repeat(33)],
      [],
      Array(33).fill("#"),
    ])
      assert(!props2d.tilemap2d.safeParse({ cells, size: 1 }).success);
    for (let seed = 0; seed < 48; seed++) {
      const cells = Array.from({ length: 5 }, (_, y) =>
        Array.from({ length: 9 }, (_, x) =>
          Math.sin((x * 217 + y + 19) * Math.pow(2, seed % 17) + seed) > 0.1
            ? "#"
            : ".",
        ).join(""),
      );
      const out = cells.map((r) => Array(r.length).fill("."));
      for (const a of tileRects(cells))
        for (let y = a.y; y < a.y + a.h; y++)
          for (let x = a.x; x < a.x + a.w; x++) {
            const r = cells.length - y - 1;
            assert.equal(out[r][x], ".");
            out[r][x] = "#";
          }
      assert.deepEqual(
        out.map((r) => r.join("")),
        cells,
      );
    }
    assert.deepEqual(tileRects(["####", "####"]), [{ x: 0, y: 0, w: 4, h: 2 }]);
    const camera = makeCamera2D(8);
    assert(sizeCamera2D(camera, 2));
    assert.equal(camera.left, -8);
    assert.equal(camera.right, 8);
    assert.equal(camera.top, 4);
    const spec = { columns: 4, rows: 1, frames: 4, fps: 8 };
    const n = makeSprite2D({ sprite2d: spec }, null, () => {});
    stepSprite(n, spec, 0.25);
    assert.equal(n.userData.atlasFrame, 2);
    assert.equal(n.geometry.attributes.uv.getX(0), 0.5);
    stepSprite(n, spec, 0.5);
    assert.equal(n.geometry.attributes.uv.getX(0), 0);
    const wasm = path.join(eng, "build/wasm/public/sdk"),
      { pathToFileURL } = require("node:url");
    const js = fs.existsSync(path.join(wasm, "esengine.mjs"))
      ? path.join(wasm, "esengine.mjs")
      : path.join(temp, "esengine.mjs");
    if (js.startsWith(temp))
      fs.copyFileSync(path.join(wasm, "esengine.js"), js);
    const core = await (
      await import(pathToFileURL(js).href)
    ).default({
      wasmBinary: fs.readFileSync(path.join(wasm, "esengine.wasm")),
    });
    await initialize();
    const scene = new Scene(core, source.objects, source.assets);
    const rows = scene.rows();
    assert.equal(scene.registry.entityCount(), source.objects.length);
    assert.equal(rows.find((o) => o.id === 1).camera2d.height, 7.4);
    assert.throws(() => scene.run("set", { id: 2, s: [2, 1, 1] }), /Tilemap/);
    const terrain = {
      name: "Rail",
      color: "#39666a",
      solid: true,
      cells: ["....", "####"],
    };
    const scenery = {
      name: "Mist",
      color: "#6f8eab",
      solid: false,
      cells: [".#..", "#..."],
    };
    const layered = { size: 0.5, layers: [terrain, scenery] };
    for (const bad of [
      { ...layered, cells: terrain.cells },
      { size: 1, layers: [] },
      { size: 1, layers: Array(5).fill(terrain) },
      { size: 0.2, layers: [terrain] },
      { size: 1, layers: [terrain, { ...scenery, cells: [".."] }] },
      { size: 1, layers: [{ ...terrain, solid: "yes" }] },
      { size: 1, layers: [{ ...terrain, color: "red" }] },
    ])
      assert(!props2d.tilemap2d.safeParse(bad).success);
    assert.deepEqual(resizeCells(["##", "#."], 3, 3), ["...", "##.", "#.."]);
    assert.deepEqual(resizeCells(["##", "#."], 1, 1), ["#"]);
    for (let expected = 0; expected < 16; expected++) {
      const row1 = "." + (expected & 1 ? "#" : ".") + ".",
        row2 = (expected & 8 ? "#" : ".") + "#" + (expected & 2 ? "#" : "."),
        row3 = "." + (expected & 4 ? "#" : ".") + ".";
      assert.equal(tileMask([row1, row2, row3], 1, 1), expected);
    }
    scene.run("set", { id: 2, tilemap2d: layered });
    const updated = scene.rows().find((o) => o.id === 2);
    assert.deepEqual(updated.tilemap2d, layered);
    assert.deepEqual(mergedCells(layered, true), ["....", "####"]);
    assert.deepEqual(mergedCells(layered, false), [".#..", "####"]);
    assert.deepEqual(
      mergedCells(
        { size: 1, layers: [{ ...terrain, solid: false }, scenery] },
        true,
      ),
      ["....", "...."],
    );
    const solid = makeColliderBody(updated, true);
    assert.equal(solid.shapes.length, 1);
    assert.equal(solid.shapes[0].halfExtents.x, 1);
    assert.equal(
      makeColliderBody(
        { ...updated, tilemap2d: { size: 1, layers: [scenery] } },
        true,
      ),
      null,
    );
    const union = makeColliderBody(
      {
        ...updated,
        tilemap2d: { size: 1, layers: [terrain, { ...terrain, solid: true }] },
      },
      true,
    );
    assert.equal(union.shapes.length, 1);
    const mesh = makeTiles2D(updated),
      under = makeTiles2D({
        ...updated,
        tilemap2d: { size: 0.5, layers: [scenery, terrain] },
      });
    // Covering the same cells in a different order changes their actual RGB buffer.
    assert.notDeepEqual(
      mesh.geometry.attributes.color.array,
      under.geometry.attributes.color.array,
    );
    for (const m of [mesh, under]) {
      assert(m.isMesh && m.geometry.attributes.position.count > 0);
      m.geometry.dispose();
      m.material.dispose();
    }
    const probe = semanticPage(scene.rows(), 3, {
      ids: [2],
      tiles: { id: 2, layer: 1, x: 1, row: 0, width: 2, height: 2 },
    });
    assert.deepEqual(probe.tiles, {
      id: 2,
      layer: 1,
      name: "Mist",
      color: "#6f8eab",
      solid: false,
      x: 1,
      row: 0,
      cells: ["#.", ".."],
    });
    assert.equal(probe.objects[0].tilemap2d.layers[0].name, "Rail");
    assert.throws(
      () => semanticPage(scene.rows(), 3, { tiles: { id: 2, layer: 3 } }),
      /outside/,
    );
    assert.throws(() =>
      semanticPage(scene.rows(), 3, { tiles: { id: 2, layer: 0, width: 17 } }),
    );
    assert.throws(
      () => semanticPage(scene.rows(), 3, { tiles: { id: 3, layer: 0 } }),
      /no tilemap/,
    );
    scene.run("undo", {});
    assert.deepEqual(
      scene.rows().find((o) => o.id === 2).tilemap2d,
      rows.find((o) => o.id === 2).tilemap2d,
    );
    // Reparent an unrelated mesh with 2D components in the scene: validation must not assume meta rows carry direct p/s fields.
    scene.run("set", { id: 7, parent: 8 });
    scene.run("undo", {});
    scene.close();
    const newGame = () => new Game(structuredClone(rows), []);
    const game = newGame();
    assert.equal(game.status().planar, true);
    const p = game.player;
    for (let i = 0; i < 120; i++) game.step(1 / 120);
    assert(Math.abs(p.p[1] - 1.5) < 0.05, "landed on tile collider");
    const body = game.physics.bodies.get(p.id);
    assert.equal(body.linearFactor.z, 0);
    game.keys.add("KeyW");
    for (let i = 0; i < 25; i++) game.step(1 / 120);
    assert(Math.abs(p.p[2]) < 1e-8, "depth locked even with movement input");
    let peak = p.p[1];
    game.keys = new Set(["Space"]);
    for (let i = 0; i < 120; i++) {
      game.step(1 / 120);
      peak = Math.max(peak, p.p[1]);
    }
    assert(peak > 2.6, "grounded jump");
    assert(Math.abs(p.p[1] - 1.5) < 0.1, "landed after jump");
    game.keys = new Set(["KeyD"]);
    for (let i = 0; i < 420 && !game.result; i++) game.step(1 / 120);
    assert.equal(game.result, "You win");
    assert.equal(game.score, 3);
    game.close();
    const hole = structuredClone(rows);
    hole.find((o) => o.id === 2).tilemap2d.cells = ["...."];
    const falling = new Game(hole, []);
    for (let i = 0; i < 360 && !falling.result; i++) falling.step(1 / 120);
    assert.equal(falling.result, "Game over");
    falling.close();
    const legacy = new Game(
      rows.filter((o) => !o.camera2d),
      [],
    );
    assert.equal(legacy.planar, false);
    assert.equal(legacy.physics.bodies.get(legacy.player.id).linearFactor.z, 1);
    legacy.close();
    console.log(
      "PASS 2D: native/WASM layered round trip + undo; 16 autotile variants; overlapping/decorative collider union; bounded MCP tile slices; legacy 3D; bounded tile/atlas schema; 48 collision grids; orthographic frustum; animated UVs; grounded jump, depth lock, three pickups, win and fall loss",
    );
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
