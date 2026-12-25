// Real renderer + native WASM scene with IPC replaced by the same batch + selection gates.
// Also launches an actual offline export of that generated scene. No network or AI bill.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  es = require("esbuild"),
  { pathToFileURL } = require("node:url"),
  { chromium } = require("playwright");
(async () => {
  const { Project, core, tmp, out, exportGame } =
    await require("./project-test.cjs").setup();
  let project = new Project(core),
    browser,
    rev = 1;
  try {
    const lib = path.join(tmp, "world-ui.cjs");
    es.buildSync({
      stdin: {
        contents: `export {batch} from "./harness";export {selectedAgent} from "./selection-agent";`,
        resolveDir: path.resolve("src"),
      },
      platform: "node",
      bundle: true,
      external: ["electron", "koffi"],
      outfile: lib,
    });
    const { batch, selectedAgent } = require(lib),
      s = project.scene,
      errors = [],
      net = [];
    const focus = selectedAgent({
      current: () => ({
        scene: s,
        projectId: project.info().id,
        sceneId: project.info().current,
        revision: rev,
      }),
      set: (a) => {
        s.run("set", a);
        rev++;
        return { ok: true };
      },
    });
    const original = s.rows();
    browser = await chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
    });
    const page = await browser.newPage({
      viewport: { width: 1360, height: 840 },
      locale: "ru-RU",
    });
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) net.push(r.url());
    });
    await page.exposeFunction("call", async (op, a) => {
      try {
        if (op === "viewState") {
          const token = String(rev);
          if (a === token) return { token, unchanged: true };
          return {
            token,
            revision: rev,
            snapshot: {
              revision: rev,
              campaign: project.info(),
              objects: s.rows(),
              assets: Object.entries(s.assets).map(([id, z]) => ({
                id,
                type: z.type,
                name: z.name,
              })),
              game: null,
              errors: [],
              collisions: [],
              platform: "linux",
              native: true,
              count: s.rows().length,
              playing: false,
              frame: 0,
              undo: !!s.past.length,
              redo: !!s.future.length,
              project: "World",
            },
          };
        }
        if (op === "selectionUpdate") return focus.update(a);
        if (op === "selectionSet") return focus.set(a);
        if (op === "apply_batch") {
          const r = batch(s, rev, a);
          rev++;
          return r;
        }
        if (op === "asset") return s.assets[a]?.data;
        if (op === "report") {
          errors.push(String(a));
          return {};
        }
        if (op === "mcpEvidence") return { external: [] };
        if (op === "profilesInit" || op === "profilesState")
          return { profiles: [] };
        if (op === "undo" || op === "redo") {
          s.run(op);
          rev++;
          return { ok: true };
        }
        return {};
      } catch (e) {
        return { error: e.message };
      }
    });
    await page.goto(pathToFileURL(path.resolve("index.html")).href);
    await page.locator("#tree button").first().waitFor();
    await page.click("#worldGeneratorOpen");
    const dialog = page.locator("#worldGenerator");
    await dialog.waitFor({ state: "visible" });
    assert.match(await dialog.innerText(), /Генератор мира/);
    assert(await dialog.locator('[name="starter"]').isChecked());
    await dialog.locator('[name="seed"]').fill("212512");
    await dialog.locator('[name="size"]').selectOption("28");
    await dialog.locator('[name="trees"]').fill("12");
    await dialog.locator('[name="buildings"]').fill("3");
    await dialog.locator('[type="submit"]').click();
    await dialog.waitFor({ state: "hidden" });
    const d = s.rows().find((o) => o.terrain);
    assert(d);
    assert(!s.rows().some((o) => o.kind === "Cube"));
    assert.equal(s.rows().filter((o) => o.kind === "Model").length, 15);
    await page.waitForFunction(
      () => document.querySelector("#terrainInspector")?.hidden === false,
    );
    assert(await page.locator("#terrainInspector").isVisible());
    assert(await page.locator("#worldGeneratorOpen").isDisabled());
    assert(!(await page.locator("#surface").isVisible()));
    await page.waitForTimeout(1200);
    const screenshot = process.env.TERSIVO_WORLD_SCREENSHOT;
    if (screenshot) await page.screenshot({ path: screenshot });
    await page
      .locator('#terrainInspector [name="biome"]')
      .selectOption("boreal");
    await page.locator('#terrainInspector [type="submit"]').click();
    for (
      let i = 0;
      i < 60 && s.rows().find((o) => o.terrain)?.terrain.biome !== "boreal";
      i++
    )
      await new Promise((r) => setTimeout(r, 50));
    assert.equal(s.rows().find((o) => o.terrain).terrain.biome, "boreal");
    await page.click("#undo");
    await page.waitForTimeout(200);
    assert.equal(s.rows().find((o) => o.terrain).terrain.biome, "temperate");
    await page.click("#undo");
    await page.waitForTimeout(200);
    assert.deepEqual(s.rows(), original);
    await page.click("#redo");
    await page.waitForFunction(
      () => document.querySelector("#worldGeneratorOpen")?.disabled === true,
    );
    assert(s.rows().some((o) => o.terrain));
    // Export from the actual generated scene, add a tiny road challenge using same rows.
    const road = s.rows().find((o) => o.terrain);
    s.run("create", {
      name: "Hiker",
      kind: "Sphere",
      role: "Player",
      p: [-5, 0.38, 0],
      s: [0.72, 0.72, 0.72],
      speed: 4,
      bounce: 0,
      character3d: { view: "third", distance: 5 },
      color: "#ff3399",
    });
    s.run("create", {
      name: "Road finish",
      kind: "Sphere",
      p: [-0.5, 0.36, 0],
      s: [0.65, 0.65, 0.65],
      color: "#ffcc42",
      trigger: { when: "enter", radius: 0.78, finish: "win" },
    });
    for (const name of [
      "player.js",
      "Dependencies.txt",
      "THREE-LICENSE",
      "LICENSE",
      "NOTICE",
    ])
      fs.copyFileSync(path.resolve("out", name), path.join(out, name));
    fs.copyFileSync("LICENSE", path.join(tmp, "LICENSE"));
    const { entry } = await exportGame(tmp, "web", s),
      game = await browser.newPage({
        viewport: { width: 800, height: 500 },
        locale: "en-US",
      });
    game.on("pageerror", (e) => errors.push(String(e)));
    game.on("request", (r) => {
      if (/^https?:/.test(r.url())) net.push(r.url());
    });
    await game.goto(pathToFileURL(entry).href);
    await game.waitForFunction(() =>
      document.querySelector("#hud").textContent.includes("Shift"),
    );
    // Terrain's green pixels are genuine WebGL framebuffer evidence in the exported scene.
    const pixels = await game.locator("canvas").evaluate(
      (canvas) =>
        new Promise((resolve) =>
          requestAnimationFrame(() => {
            const c = document.createElement("canvas");
            c.width = canvas.width;
            c.height = canvas.height;
            const ctx = c.getContext("2d");
            ctx.drawImage(canvas, 0, 0);
            const b = ctx.getImageData(0, 0, c.width, c.height).data;
            let n = 0;
            for (let i = 0; i < b.length; i += 4)
              if (
                b[i + 1] > b[i] * 1.17 &&
                b[i + 1] > b[i + 2] * 1.12 &&
                b[i + 1] > 40
              )
                n++;
            resolve(n);
          }),
        ),
    );
    assert(pixels > 1000, "terrain visible on exported player: " + pixels);
    await game.keyboard.down("d");
    await game.waitForFunction(() =>
      document.querySelector("#hud").textContent.includes("You win"),
    );
    await game.keyboard.up("d");
    if (process.env.TERSIVO_WORLD_EXPORT_SCREENSHOT)
      await game.screenshot({
        path: process.env.TERSIVO_WORLD_EXPORT_SCREENSHOT,
      });
    assert.deepEqual(errors, []);
    assert.deepEqual(net, []);
    console.log(
      "PASS native editor world settings in Russian, one-step generation & terrain edit undo/redo, actual offline WebGL world visible and keyboard road challenge won.",
    );
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    project.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
