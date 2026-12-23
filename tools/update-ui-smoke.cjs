// Exercise the real update UI and both languages in the shipped editor markup.
// IPC is the only substituted boundary; update-feed-smoke covers the real driver.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { chromium } = require("playwright");
(async () => {
  const root = path.resolve(__dirname, "..");
  const js = require("esbuild").buildSync({
    stdin: {
      contents: `import {renderUpdater} from './updater-renderer';import {setLanguage} from './i18n';Object.assign(window,{renderUpdater,setLanguage});`,
      resolveDir: path.join(root,"src"),
    },
    platform: "browser",
    bundle: true,
    write: false,
  }).outputFiles[0].text;
  const browser = await chromium.launch(
    process.env.CHROME_EXECUTABLE
      ? { executablePath: process.env.CHROME_EXECUTABLE }
      : {},
  );
  try {
    const page = await browser.newPage();
    const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
    await page.route("https://tersivo.test/**", (route) => {
      switch (new URL(route.request().url()).pathname) {
        case "/index.html":
          return route.fulfill({ contentType: "text/html", body: html });
        case "/out/view.js":
          return route.fulfill({ contentType: "text/javascript", body: js });
        case "/out/view.css":
          return route.fulfill({
            contentType: "text/css",
            body: fs.readFileSync(path.join(root, "src/editor.css")),
          });
        default:
          return route.fulfill({ status: 404, body: "" });
      }
    });
    await page.goto("https://tersivo.test/index.html");
    await page.evaluate(() => {
      window.requests = [];
      window.call = async (op, a) => {
        window.requests.push([op, a]);
        if (a === "update")
          return new Promise((resolve) => {
            window.finishUpdate = () => resolve(window.fixture);
          });
        return window.fixture;
      };
    });
    async function set(phase, fields = {}, dirty = false, playing = false) {
      await page.evaluate(
        ([phase, fields, dirty, playing]) => {
          window.fixture = {
            phase,
            mode: "native",
            version: "0.0.7",
            current: "0.0.6",
            manual: true,
            percent: 0,
            ...fields,
          };
          window.renderUpdater(window.fixture, dirty, playing);
        },
        [phase, fields, dirty, playing],
      );
    }
    await set("available");
    assert.equal(
      await page.locator("#updateAction").innerText(),
      "Update and restart",
    );
    await page.locator("#updateAction").click();
    await set("downloading", { percent: 43, restartOnReady: true });
    assert.equal(
      await page.locator("#updateAction").innerText(),
      "Install later",
    );
    await page.evaluate(() => {
      const draft = document.createElement("textarea");
      document.body.appendChild(draft);
      draft.dispatchEvent(new Event("input", { bubbles: true }));
      window.finishUpdate();
      draft.remove();
    });
    assert.equal(
      await page.locator("#updateProgress").evaluate((p) => p.value),
      43,
    );
    await set("ready", {}, true);
    assert(await page.locator("#updateAction").isDisabled());
    assert.match(
      await page.locator("#updateStatus").innerText(),
      /Save your project/,
    );
    await set("ready", {}, false, true);
    assert(await page.locator("#updateAction").isDisabled());
    await set("ready");
    assert(!(await page.locator("#updateAction").isDisabled()));
    await page.evaluate(() => window.setLanguage("ru"));
    assert.equal(
      await page.locator("#updateAction").innerText(),
      "Перезапустить и установить",
    );
    await page.locator("#updateAction").click();
    await set("available", { mode: "manual" });
    assert.equal(
      await page.locator("#updateAction").innerText(),
      "Открыть релиз",
    );
    await page.locator("#updateAction").click();
    await page.evaluate(() => document.querySelector("#preferences").showModal());
    await page.locator("#updateCheck").click();
    assert.deepEqual(await page.evaluate(() => window.requests), [
      ["updater", "update"],
      ["updater", "defer"],
      ["updater", "install"],
      ["updater", "open"],
      ["updater", "check"],
    ]);
    console.log(
      "PASS editor update banner, settings, progress, unsaved/playing guard, Russian switch, manual Linux action",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
