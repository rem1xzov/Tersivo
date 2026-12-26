// The same authored Windward Station and actual Three.js renderer, before/after.
// Only Electron IPC is replaced; scene data and edits come from the production Project and real WASM.
const assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs"),
  { pathToFileURL } = require("node:url"),
  { chromium } = require("playwright");
const root = path.join(__dirname, ".."),
  shots = process.env.SCREENSHOT_DIR;
async function go() {
  const { core, tmp, Project } = await require("../tests/project-test.cjs").setup();
  const project = new Project(
    core,
    JSON.parse(
      fs.readFileSync(path.join(root, "samples/WindwardStation.tersivo")),
    ),
  );
  const fresh = new Project(core);
  const browser = await chromium.launch({
    ...(process.env.CHROME_EXECUTABLE
      ? { executablePath: process.env.CHROME_EXECUTABLE }
      : {}),
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  try {
    for (const [stamp, dir] of [
      ["before", process.env.BEFORE_DIR],
      ["after", process.env.WORKSPACE_DIR || root],
    ]) {
      if (!dir) continue;
      for (const [w, h, locale] of [
        [1440, 900, "en-US"],
        [940, 600, "ru-RU"],
      ]) {
        const page = await browser.newPage({
            viewport: { width: w, height: h },
            locale,
          }),
          errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        let rev = 1,
          active = project;
        await page.exposeFunction("call", async (op, a) => {
          if (op === "new") {
            active = fresh;
            rev++;
            return { ok: true };
          }
          if (op === "viewState") {
            const tok = String(rev);
            if (tok === a) return { unchanged: true, token: tok };
            const scene = active.active;
            return {
              token: tok,
              revision: rev,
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
                project: active === fresh ? "Untitled" : "Windward Station",
                undo: !!scene.past.length,
                redo: false,
                errors: [],
                collisions: [],
                campaign: active.info(),
              },
            };
          }
          if (op === "asset") return active.active.assets[a].data;
          if (op === "report") {
            errors.push(String(a));
            return {};
          }
          if (op === "key") return { saved: false };
          if (op === "mcpEvidence") return { external: [] };
          if (op === "set") {
            active.active.run("set", a);
            rev++;
            return { ok: true };
          }
          return {};
        });
        await page.goto(pathToFileURL(path.join(dir, "index.html")).href);
        await page
          .locator("#tree button")
          .filter({ hasText: "Wind tower" })
          .click();
        await page.waitForFunction(() =>
          document.querySelector("#project").textContent.includes("Windward"),
        );
        await page.waitForTimeout(500);
        if (shots) {
          fs.mkdirSync(shots, { recursive: true });
          await page.screenshot({
            path: path.join(shots, stamp + "-" + w + ".png"),
          });
          if (stamp === "after" && w === 1440)
            fs.copyFileSync(
              path.join(shots, "after-1440.png"),
              path.join(shots, "hero.png"),
            );
        }
        if (stamp === "after") {
          const layout = await page.evaluate(() => {
            const r = (id) =>
              document.getElementById(id).getBoundingClientRect();
            return {
              center: (r("play").x + r("stop").right) / 2,
              viewport: r("port").width,
              height: r("port").height,
              over: document.documentElement.scrollWidth > innerWidth,
              left: r("left").right,
              port: r("port").x,
              bottom: r("bottomDock").y,
              inspector: r("right").x,
            };
          });
          assert(Math.abs(layout.center - w / 2) <= 2);
          assert(layout.viewport > 380 && layout.height >= 310);
          assert(
            !layout.over &&
              layout.left <= layout.port &&
              layout.port < layout.inspector,
          );
          assert.equal(await page.locator("#agent").isVisible(), false);
          assert(await page.locator("#openPreferences").isVisible());
          await page.click("#hierarchyFilter");
          assert.equal(
            await page
              .locator("#hierarchyFilter")
              .evaluate((e) => getComputedStyle(e).outlineStyle),
            "none",
          );
          await page.keyboard.press("Tab");
          assert(
            await page.evaluate(
              () =>
                document.documentElement.dataset.input === "keyboard" &&
                getComputedStyle(document.activeElement).outlineStyle !==
                  "none",
            ),
          );
          await page.fill("#hierarchyFilter", "wind tower");
          assert.equal(await page.locator("#tree button:visible").count(), 1);
          await page.fill("#hierarchyFilter", "");
          await page.click('[data-folder="models"]');
          assert.equal(
            await page.locator("#library button:visible:not(#createProceduralMesh)").count(),
            5,
          );
          // Older before snapshots intentionally have no procedural tile; new editor must expose it.
          if (stamp === "after") assert(await page.locator("#createProceduralMesh").isVisible());
          await page.click("#assetList");
          await page.fill("#assetFilter", "rotor");
          assert.equal(
            await page.locator("#library button:visible").count(),
            1,
          );
          await page.fill("#assetFilter", "zz-no-hit-zz");
          assert(await page.locator("#noAssets").isVisible());
          await page.click("#menu-window");
          await page
            .locator('#editorMenu [data-command="agentDockTab"]')
            .click();
          assert(await page.locator("#prompt").isVisible());
          assert(!(await page.locator("#library").isVisible()));
          assert(await page.locator("#tree").isVisible());
          await page.click("#consoleTab");
          assert(await page.locator("#log").isVisible());
          await page.click("#objectAsk");
          assert(await page.locator("#prompt").isVisible());
          assert.equal(await page.locator("#task").inputValue(), "selected");
          await page.click("#expandAgent");
          assert(!(await page.locator("#left").isVisible()));
          assert(!(await page.locator("#right").isVisible()));
          assert(!(await page.locator("main").isVisible()));
          const fullDock = await page.locator("#bottomDock").boundingBox();
          assert(fullDock && fullDock.width >= w - 24, "expanded agent occupies the complete workspace");
          assert(await page.locator("#prompt").isVisible());
          await page.click("#expandAgent");
          assert(await page.locator("#left").isVisible());
          assert(await page.locator("#right").isVisible());
          await page.locator("#agentDockTab").focus();
          await page.keyboard.press("Home");
          assert(await page.locator("#projectAssets").isVisible());
          await page.click("#menu-file");
          await page.keyboard.press("ArrowDown");
          assert(
            await page
              .locator('#editorMenu [data-command="new"]')
              .evaluate((e) => e === document.activeElement),
          );
          await page.keyboard.press("Escape");
          assert(
            await page
              .locator("#menu-file")
              .evaluate((e) => e === document.activeElement),
          );
          // Exercise real keyboard access to editor-wide preferences, independent
          // of screenshot capture and without opening the provider/key dialog.
          await page.keyboard.press("Control+,");
          assert(await page.locator("#preferences").isVisible());
          assert(!(await page.locator("#settings").isVisible()));
          assert(await page.locator("#preferences #language").isVisible());
          await page.keyboard.press("Escape");
          if (shots && (await page.locator("#preferences").count())) {
            await page.fill("#assetFilter", "");
            await page.click('[data-folder="all"]');
            await page.click("#assetGrid");
            await page.click("#new");
            await page
              .locator("#tree button")
              .filter({ hasText: /Cube|Куб/ })
              .click();
            await page.waitForSelector("#add-component:visible");
            await page.screenshot({
              path: path.join(shots, "cube-" + w + ".png"),
            });
            await page.click("#openPreferences");
            await page.waitForSelector("#preferences:visible");
            await page.screenshot({
              path: path.join(shots, "settings-" + w + ".png"),
            });
            await page.keyboard.press("Escape");
            await page.click("#objectAsk");
            await page.waitForSelector("#prompt:visible");
            await page.screenshot({
              path: path.join(shots, "agent-" + w + ".png"),
            });
          }
          if (locale === "ru-RU") {
            assert.equal(await page.locator("#menu-file").innerText(), "Файл");
            assert.equal(
              await page.locator("#agentDockTab").innerText(),
              "Агент",
            );
          }
        }
        assert.deepEqual(errors, []);
        await page.close();
        console.log("PASS", stamp, w, h, locale, "Windward editor workspace");
      }
    }
  } finally {
    await browser.close();
    fresh.close();
    project.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
go().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
