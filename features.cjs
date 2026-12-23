const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
let T;
function model(dir, glb) {
  const geo = glb
    ? new T.IcosahedronGeometry(0.84)
    : new T.TorusGeometry(0.68, 0.24, 10, 30).toNonIndexed();
  const attrs = ["position", "normal", "uv"].map((k) => geo.attributes[k]);
  const bytes = Buffer.concat(attrs.map((a) => Buffer.from(a.array.buffer)));
  let offset = 0;
  const doc = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [
      {
        primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 } }],
      },
    ],
    buffers: [{ byteLength: bytes.length }],
    bufferViews: attrs.map((a) => {
      const view = {
        buffer: 0,
        byteOffset: offset,
        byteLength: a.array.byteLength,
      };
      offset += view.byteLength;
      return view;
    }),
    accessors: attrs.map((a, i) => ({
      bufferView: i,
      componentType: 5126,
      count: a.count,
      type: i === 2 ? "VEC2" : "VEC3",
      ...(!i ? { min: [-1, -1, -1], max: [1, 1, 1] } : {}),
    })),
  };
  if (!glb) {
    doc.buffers[0].uri = "ring.bin";
    fs.writeFileSync(path.join(dir, "ring.bin"), bytes);
    fs.writeFileSync(path.join(dir, "Ring.gltf"), JSON.stringify(doc));
    return;
  }
  const raw = JSON.stringify(doc);
  const json = Buffer.from(raw.padEnd(Math.ceil(raw.length / 4) * 4));
  const words = (...n) => Buffer.from(new Uint32Array(n).buffer);
  fs.writeFileSync(
    path.join(dir, "Gem.glb"),
    Buffer.concat([
      words(
        0x46546c67,
        2,
        28 + json.length + bytes.length,
        json.length,
        0x4e4f534a,
      ),
      json,
      words(bytes.length, 0x004e4942),
      bytes,
    ]),
  );
}
module.exports = async function (app, page, tool) {
  T = await import("three");
  const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "tersivo-"));
  model(dir, true);
  model(dir, false);
  async function pick(file, button) {
    await app.evaluate(({ dialog }, f) => {
      dialog.showOpenDialogSync = () => [f];
    }, file);
    await page.click(button);
  }
  await page.click("#save");
  await page.click("#new");
  await page.waitForTimeout(100);
  await tool("set", {
    id: 2,
    p: [0, 0.75, 0],
    body: "Static",
    color: "#ffffff",
  });
  await page.locator("#tree button").nth(1).click();
  await pick(path.resolve("out/logo.png"), "#load");
  await pick(path.join(dir, "Gem.glb"), "#import");
  await pick(path.join(dir, "Ring.gltf"), "#import");
  const { objects } = await tool("state");
  const [gem, ring] = objects.filter((o) => o.kind === "Model");
  assert.equal((await tool("assets")).length, 3);
  const group = await tool("create", {
    kind: "Group",
    name: "Gallery",
    p: [0, 1, 0],
  });
  await tool("set", {
    id: gem.id,
    parent: group.id,
    p: [-1.95, 0, 0],
    color: "#64dabc",
    roughness: 0.36,
    metalness: 0.2,
  });
  await tool("set", {
    id: ring.id,
    parent: group.id,
    p: [1.95, 0, 0],
    r: [0, 35, 0],
    color: "#ff9355",
    roughness: 0.4,
  });
  await tool("set", { id: 4, intensity: 3, color: "#ffefdc" });
  const ball = await tool("create", {
    kind: "Sphere",
    body: "Dynamic",
    p: [0, 3, -2],
    bounce: 0.15,
    mass: 2,
  });
  await app.evaluate(
    ({ dialog }, f) => {
      dialog.showSaveDialogSync = () => f;
      dialog.showOpenDialogSync = () => [f];
    },
    path.join(dir, "Gallery.tersivo"),
  );
  await page.click("#save");
  fs.mkdirSync("dist", { recursive: true });
  fs.copyFileSync(path.join(dir, "Gallery.tersivo"), "dist/Gallery.tersivo");
  await page.click("#new");
  await page.click("#open");
  const restored = await tool("state");
  assert.equal(restored.objects.find((o) => o.id === ring.id).parent, group.id);
  assert.equal(restored.assets.length, 3);
  assert(restored.objects.find((o) => o.id === 2).texture);
  await page.waitForTimeout(700);
  await page.locator("#tree button").filter({ hasText: "Gem.glb" }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: "gallery.png" });
  await tool("play");
  await page.waitForTimeout(1650);
  const after = await tool("state");
  const y = after.objects.find((o) => o.id === ball.id).p[1];
  console.log("Sphere", y, "contacts", after.collisions, after.errors);
  assert(Math.abs(y - 0.5) < 0.05);
  assert(
    (await tool("collisions")).some(
      (pair) => pair.includes(ball.id) && pair.includes(1),
    ),
  );
  await tool("stop");
  assert.equal(
    (await tool("state")).objects.find((o) => o.id === ball.id).p[1],
    3,
  );
  assert.deepEqual(await tool("errors"), []);
};
