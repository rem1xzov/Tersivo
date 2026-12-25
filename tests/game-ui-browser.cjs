// The same designer and native Project update used by the desktop renderer, then
// a real (offline, WebGL) HTML5 export. No model or external server is required.
const { setup, sample } = require("./project-test.cjs");
const { layout } = require("./game-ui.test.cjs");
const es = require("esbuild"),
  fs = require("fs"),
  path = require("path"),
  assert = require("node:assert/strict"),
  { chromium } = require("playwright"),
  { pathToFileURL } = require("url");
(async () => {
  const { Project, exportGame, out, tmp, core } = await setup();
  let p = new Project(core, sample()),
    browser;
  try {
    p.edit({ op: "setGameUI", widgets: layout });
    for (const name of [
      "NOTICE",
      "LICENSE",
      "Dependencies.txt",
      "THREE-LICENSE",
      "player.js",
    ])
      fs.copyFileSync(
        path.resolve(process.env.TERSIVO_OUT || "out", name),
        path.join(out, name),
      );
    fs.copyFileSync("LICENSE", path.join(tmp, "LICENSE"));
    browser = await chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: [
        "--enable-unsafe-swiftshader",
        "--use-angle=swiftshader",
        "--use-gl=angle",
      ],
    });
    const editor = await browser.newPage({
        locale: "ru",
        viewport: { width: 940, height: 600 },
      }),
      errors = [];
    editor.on("pageerror", (e) => errors.push(String(e)));
    const ui = es.buildSync({
      stdin: {
        contents:
          'import {syncProjectPanel} from "./project-panel";import {initLocale} from "./i18n";initLocale();Object.assign(window,{syncProjectPanel});',
        resolveDir: path.resolve("src"),
      },
      platform: "browser",
      bundle: true,
      write: false,
      loader: { ".css": "empty" },
      logLevel: "error",
    }).outputFiles[0].text;
    await editor.setContent(
      '<div id="tree"></div><div id="port" style="position:relative;width:540px;height:340px"></div>',
    );
    await editor.exposeFunction("request", (op, a) => {
      if (op === "project_edit") return p.edit(a);
      if (op === "gameUIInput") return p.gameUiInput(a);
      throw Error(op);
    });
    await editor.exposeFunction("state", () => ({
      campaign: p.info(),
      assets: [],
      playing: !!p.active.game,
      game: p.active.game?.status(),
    }));
    await editor.addStyleTag({ path: path.resolve("src/game-ui-editor.css") });
    await editor.addScriptTag({ content: ui });
    await editor.evaluate(async () => {
      window.refresh = async () =>
        window.syncProjectPanel(await window.state(), null);
      window.call = async (op, a) => {
        const r = await window.request(op, a);
        await window.refresh();
        return r;
      };
      await window.refresh();
    });
    await editor.locator("#project-levels>summary").click();
    await editor
      .getByRole("button", { name: "Редактор интерфейса игры" })
      .click();
    await editor.getByRole("button", { name: "Добавить виджет" }).click();
    await editor.locator("#gw-label").fill("Read <marks> as text");
    await editor.selectOption("#gw-anchor", "bottom-left");
    assert(
      (await editor
        .locator('#gw-preview [data-id="widget-1"]')
        .textContent()) === "Read <marks> as text",
    );
    await editor.getByRole("button", { name: "Показать меню" }).click();
    assert.equal(
      await editor.locator('#gw-preview [data-id="title"]').innerText(),
      "<b>Journal</b>",
    );
    assert.equal(
      await editor.locator('#gw-preview [data-id="title"] b').count(),
      0,
    );
    await editor.getByRole("button", { name: "Сохранить интерфейс" }).click();
    await editor.waitForSelector("#game-ui-designer", { state: "hidden" });
    assert.equal(p.info().ui.at(-1).anchor, "bottom-left");
    // A cancelled draft is not an edit.
    await editor.locator("#game-ui-edit").click();
    await editor.locator("#gw-delete").click();
    await editor.locator("#gw-close").click();
    assert.equal(p.info().ui.length, layout.length + 1);
    p.play();
    await editor.evaluate(() => window.refresh());
    await editor.locator('#port [data-id="read"]').click();
    assert.equal(p.info().uiMenu, true);
    await editor.locator("#port .gw-close").click();
    assert.equal(p.info().uiMenu, false);
    p.stop();
    await editor.evaluate(() => window.refresh());
    const html = await exportGame(tmp, "web", p.scene, p.serialize());
    const page = await browser.newPage({
      locale: "en",
      viewport: { width: 800, height: 580 },
    });
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(pathToFileURL(html.entry).href);
    await page.locator("#game-start").click();
    await page.locator('body>.game-widgets [data-id="widget-1"]').waitFor();
    await page.locator('[data-id="read"]').click();
    await page.locator(".gw-close").waitFor();
    assert.equal(
      await page.locator("body>.game-widgets").getAttribute("data-menu"),
      "true",
    );
    assert.equal(
      await page.locator('[data-id="title"]').innerText(),
      "<b>Journal</b>",
    );
    await page.keyboard.press("Escape");
    await page.locator('[data-id="read"]').waitFor();
    assert(
      await page
        .locator('[data-id="read"]')
        .evaluate((el) => document.activeElement === el),
    );
    assert.equal(
      await page.locator('[data-id="lives"] progress').isHidden(),
      true,
    );
    assert.match(
      await page.locator('[data-id="bag"]').innerText(),
      /Not available/,
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS localized designer: add, anchor, preview, save/cancel; native Play custom menu; standalone HTML export with real canvas, safe text, journal, Escape, focus recovery.",
    );
  } finally {
    await browser?.close();
    p.close();
    fs.rmSync(tmp, { force: true, recursive: true });
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
