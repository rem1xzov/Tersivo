const { setup, sample } = require("./project-test.cjs");
const es = require("esbuild"),
  fs = require("fs"),
  path = require("path"),
  assert = require("node:assert/strict"),
  { chromium } = require("playwright"),
  { pathToFileURL } = require("url");
(async () => {
  const buildDir = path.resolve(process.env.TERSIVO_OUT || "out"),
    { core, Project, exportGame, out, tmp } = await setup(buildDir);
  let browser, p;
  try {
    p = new Project(core, sample());
    es.buildSync({
      entryPoints: ["src/player.ts"],
      platform: "browser",
      bundle: true,
      external: ["fs"],
      outfile: path.join(out, "player.js"),
      logLevel: "error",
    });
    for (const name of [
      "NOTICE",
      "LICENSE",
      "Dependencies.txt",
      "THREE-LICENSE",
    ])
      fs.copyFileSync(path.join(buildDir, name), path.join(out, name));
    fs.copyFileSync("LICENSE", path.join(tmp, "LICENSE"));
    const { entry } = await exportGame(tmp, "web", p.scene, p.serialize());
    browser = await chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: [
        "--enable-unsafe-swiftshader",
        "--use-angle=swiftshader",
        "--use-gl=angle",
      ],
    });
    const page = await browser.newPage({
        viewport: { width: 720, height: 440 },
        locale: "en-US",
      }),
      errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.addInitScript(() => {
      window.audioDecoded = false;
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        const r = play.apply(this, arguments);
        r.then(() => {
          window.audioDecoded = this.duration > 0 && this.duration <= 120;
        }).catch(() => {});
        return r;
      };
    });
    const wait = (s) =>
      page.waitForFunction(
        (s) => document.getElementById("hud")?.textContent.includes(s),
        s,
        { timeout: 20000 },
      );
    await page.goto(pathToFileURL(entry).href);
    await page.locator("#game-start").click();
    await wait("East dock");
    await page.keyboard.down("d");
    await wait("West dock");
    await page.keyboard.up("d");
    await page.waitForFunction(() => window.audioDecoded);
    await page.reload();
    await page.locator("#game-continue").click();
    await wait("West dock");
    await page.locator("#game-pause").click();
    await page.locator("#game-resume").click();
    await page.keyboard.down("a");
    await wait("You win");
    await page.keyboard.up("a");
    assert(
      (await page.locator("#hud").innerText()).includes(
        "Both beacons are online!",
      ),
    );
    await page.locator("#game-pause").click();
    await page.locator("#game-start").click();
    await wait("East dock");
    const sampleDir = process.env.TERSIVO_PROJECT_SHOTS;
    if (sampleDir) {
      fs.mkdirSync(sampleDir, { recursive: true });
      await page.screenshot({
        path: path.join(sampleDir, "TwinBeacons-Play.png"),
      });
      await page.locator("#game-pause").click();
      await page.screenshot({
        path: path.join(sampleDir, "TwinBeacons-Menu.png"),
      });
    }
    // Real editor panel → bounded command handlers → real native scene. Only the Electron dialog/IPC is omitted here.
    const panel = await browser.newPage({
      viewport: { width: 800, height: 720 },
    });
    const ui = es.buildSync({
      stdin: {
        contents:
          'import {syncProjectPanel} from "./project-panel";import {setLanguage} from "./i18n";Object.assign(window,{syncProjectPanel,setLanguage})',
        resolveDir: require("node:path").resolve(__dirname, "../src"),
      },
      platform: "browser",
      bundle: true,
      write: false,
      loader: { ".css": "empty" },
      logLevel: "error",
    }).outputFiles[0].text;
    await panel.setContent('<div id="tree"></div>');
    await panel.exposeFunction("request", async (op, a) => {
      if (op === "project_edit") return p.edit(a);
      if (op === "asset") return p.scene.assets[a]?.data;
      throw Error("unexpected op " + op);
    });
    await panel.exposeFunction("info", () => ({
      campaign: p.info(),
      assets: Object.entries(p.scene.assets).map(([id, a]) => ({
        id,
        type: a.type,
        name: a.name,
      })),
      playing: false,
    }));
    await panel.addScriptTag({ content: ui });
    await panel.evaluate(async () => {
      window.call = async (op, a) => {
        const r = await window.request(op, a);
        window.syncProjectPanel(await window.info(), 2);
        return r;
      };
      window.syncProjectPanel(await window.info(), 2);
    });
    await panel.locator("#project-levels summary").click();
    await panel.locator("#pj-name").fill("Bridge");
    await panel.locator("#pj-add").click();
    await panel.waitForFunction(
      () =>
        document.querySelector("#pj-level").selectedOptions[0].textContent ===
        "Bridge",
    );
    await panel.locator("#pj-name").fill("Block");
    await panel.locator("#pj-save-prefab").click();
    await panel.waitForFunction(() =>
      [...document.querySelector("#pj-prefab").options].some(
        (o) => o.text === "Block",
      ),
    );
    await panel.locator("#pj-prefab").selectOption({ label: "Block" });
    const before = p.scene.rows().length;
    await panel.locator("#pj-place").click();
    await panel.waitForFunction(
      () => document.querySelector("output").textContent === "Saved",
    );
    assert.equal(p.scene.rows().length, before + 1);
    await panel.evaluate(() => window.setLanguage("ru"));
    assert.equal(
      await panel.locator("#project-levels summary").innerText(),
      "Уровни проекта",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS: real exported WebGL game start → win/next → WAV playback → reload/continue → pause/resume → final win → new game. Native editor panel adds a level, saves/places a prefab; RU binding verified.",
    );
  } finally {
    await browser?.close();
    p?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
