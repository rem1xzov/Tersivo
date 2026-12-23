// Production editor renderer on a real scene under a test IPC dispatcher; actual offline export has no fixture/IPC.
// Observe real WebGL draw and audio scheduling, not merely a counter in the game document.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url"),
  { chromium } = require("playwright"),
  es = require("esbuild");
const root = path.join(__dirname, ".."),
  shot = process.env.TERSIVO_STUDIO_SHOTS;
async function main() {
  const { core, tmp, out, Project, exportGame } =
    await require("../tests/project-test.cjs").setup();
  let browser, project;
  try {
    const doc = JSON.parse(
      fs.readFileSync(path.join(root, "samples/WindwardStation.tersivo")),
    );
    project = new Project(core, doc);
    for (const name of [
      "player.js",
      "LICENSE",
      "NOTICE",
      "THREE-LICENSE",
      "Dependencies.txt",
    ])
      fs.copyFileSync(path.join(root, "out", name), path.join(out, name));
    fs.copyFileSync(path.join(root, "LICENSE"), path.join(tmp, "LICENSE"));
    const result = await exportGame(
      tmp,
      "web",
      project.active,
      project.serialize(),
    );
    const api = path.join(out, "visual-check.js");
    es.buildSync({
      stdin: {
        contents:
          'import {makeNode,stepModel,disposeNode} from "./visuals";globalThis.checkClip=async row=>{const n=await new Promise((ok,fail)=>{let mesh=makeNode(row,()=>ok(mesh));setTimeout(()=>fail(Error("load timed out")),5000)});const rotor=n.getObjectByName("Rotor"),at=t=>{stepModel(n,t);return rotor.quaternion.toArray().map(x=>+x.toFixed(5))};const out={clips:n.userData.clipNames,poses:[at(0),at(.8),at(.8),at(0)]};disposeNode(n);return out};',
        resolveDir: path.join(root,"src"),
      },
      platform: "browser",
      bundle: true,
      outfile: api,
    });
    browser = await chromium.launch({
      ...(process.env.CHROME_EXECUTABLE
        ? { executablePath: process.env.CHROME_EXECUTABLE }
        : {}),
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
    });
    const page = await browser.newPage({
        viewport: { width: 1180, height: 760 },
        locale: "en-US",
      }),
      errs = [],
      networks = [];
    const watches = (p) => {
      p.on("pageerror", (e) => errs.push(e.message));
      p.on("request", (r) => {
        if (/^https?:/.test(r.url())) networks.push(r.url());
      });
    };
    watches(page);
    await page.addInitScript(() => {
      globalThis.drawLog = { points: 0, voices: 0, errors: [] };
      const g = WebGL2RenderingContext.prototype,
        draw = g.drawArrays;
      g.drawArrays = function (m, s, n) {
        if (m === this.POINTS && n > 0) drawLog.points++;
        return draw.call(this, m, s, n);
      };
      const a = AudioContext.prototype,
        create = a.createOscillator;
      a.createOscillator = function (...args) {
        drawLog.voices++;
        return create.apply(this, args);
      };
    });
    await page.goto(pathToFileURL(result.entry).href);
    await page.waitForFunction(() =>
      document.querySelector("#hud").textContent.includes("0 / 1"),
    );
    await page.waitForTimeout(330);
    await page.locator("canvas").click({ position: { x: 172, y: 210 } });
    await page.waitForTimeout(150);
    if (shot) {
      fs.mkdirSync(shot, { recursive: true });
      await page.screenshot({ path: path.join(shot, "windward-game.png") });
    }
    await page.keyboard.down("w");
    await page.waitForFunction(
      () => document.querySelector("#hud").innerText.includes("You win"),
      null,
      { timeout: 15000 },
    );
    await page.keyboard.up("w");
    await page.waitForFunction(
      () => drawLog.points > 0 && drawLog.voices === 1,
    );
    await page.waitForTimeout(330);
    assert.equal(await page.evaluate(() => drawLog.voices), 1);
    await page.click("#game-audio");
    await page.keyboard.press("r");
    await page.waitForFunction(() =>
      document.querySelector("#hud").innerText.includes("0 / 1"),
    );
    await page.keyboard.down("w");
    await page.waitForFunction(() =>
      document.querySelector("#hud").innerText.includes("You win"),
    );
    await page.keyboard.up("w");
    assert.equal(
      await page.evaluate(() => drawLog.voices),
      1,
      "mute must suppress all new cues",
    );
    const ed = await browser.newPage({
      viewport: { width: 1180, height: 760 },
      locale: "ru-RU",
    });
    watches(ed);
    let rev = 1,
      selectedWrites = 0,
      scene = project.active;
    await ed.exposeFunction("call", async (op, a) => {
      if (op === "viewState") {
        const tok = String(rev);
        if (tok === a) return { unchanged: true, token: tok };
        return {
          revision: rev,
          token: tok,
          snapshot: {
            count: scene.items.size,
            revision: rev,
            objects: scene.rows(),
            game: null,
            assets: Object.entries(scene.assets).map(([id, z]) => ({
              id,
              name: z.name,
              type: z.type,
            })),
            playing: false,
            frame: 0,
            platform: "linux",
            dirty: false,
            project: "Windward",
            undo: !!scene.past.length,
            redo: false,
            errors: [],
            collisions: [],
            campaign: project.info(),
          },
        };
      }
      if (op === "asset") return scene.assets[a].data;
      if (op === "report") {
        errs.push(String(a));
        return {};
      }
      if (op === "studioAsset") {
        assert.equal(a.key, "relay");
        const id = scene.run("create", {
          kind: "Model",
          asset: doc.levels[0].objects.find((r) => r.role === "Pickup").asset,
        });
        rev++;
        return { ok: true, id };
      }
      if (op === "selectionUpdate") return {ok:true};
      if (op === "selectionSet") {
        assert.equal(a.target.revision,rev); assert.equal(a.target.projectId,project.info().id);
        assert.equal(a.target.sceneId,project.info().current);
        scene.run("set",{id:a.target.objectId,...a.patch});rev++;selectedWrites++;
        return {ok:true};
      }
      if (op === "set") {
        scene.run("set", a);
        rev++;
        selectedWrites++;
        return { ok: true };
      }
      if (op === "mcpEvidence") return { external: [] };
      if (op === "key") return { saved: false };
      return {};
    });
    await ed.goto(pathToFileURL(path.join(root, "index.html")).href);
    await ed.waitForSelector("#studioKitOpen");
    await ed.click("#studioKitOpen");
    assert.match(await ed.locator("#studioKit").innerText(), /Полевой набор/);
    assert.equal(await ed.locator("#studioKit button[data-asset]").count(), 4);
    if (shot) await ed.screenshot({ path: path.join(shot, "field-kit.png") });
    await ed.click('[data-asset="relay"]');
    await ed.locator("#studioAnimation summary").click();
    await ed.waitForFunction(
      () => document.getElementById("studioClip").options.length === 3,
    );
    assert.match(await ed.locator("#studioClip").innerText(), /Scan/);
    await ed.locator("#studioClip").selectOption("1");
    await ed.waitForTimeout(350);
    await ed.locator("#studioPreset").selectOption("Brushed copper");
    await ed.waitForTimeout(350);
    const own = scene.rows().at(-1);
    assert.equal(own.animation.clip, 1);
    assert.equal(own.metalness, 0.74);
    assert(await ed.locator("#studioEvents").isHidden());
    await ed.click("#add-component");
    await ed.click('#component-options [data-component="feedback"]');
    await ed.waitForSelector("#studioEvents summary");
    await ed.selectOption("#studioWhen", "win");
    await ed.selectOption("#studioParticles", "petals");
    await ed.selectOption("#studioSound", "bell");
    await ed.click("#studioApply");
    await ed.waitForTimeout(300);
    assert.equal(scene.rows().at(-1).feedback.sound, "bell");
    assert(selectedWrites >= 3);
    const proof = await browser.newPage();
    watches(proof);
    await proof.exposeFunction("call", (op, id) => {
      assert.equal(op, "asset");
      return scene.assets[id].data;
    });
    await proof.addScriptTag({ path: api });
    const pose = await proof.evaluate(
      (row) => checkClip(row),
      doc.levels[0].objects[1],
    );
    assert.deepEqual(pose.clips, ["Breeze"]);
    assert.notDeepEqual(pose.poses[0], pose.poses[1]);
    assert.deepEqual(pose.poses[1], pose.poses[2]);
    assert.deepEqual(pose.poses[0], pose.poses[3]);
    assert.deepEqual(networks, []);
    assert.deepEqual(errs, []);
    console.log(
      "PASS editor Field Kit / material / animation / feedback controls (RU), real glTF mixer clocks, offline playable 3D export, WebGL particle draw and 1 audio cue on actual pickup, mute/restart, 0 network requests",
    );
  } finally {
    if (browser) await browser.close();
    project?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
