// Runs the actual bundled renderer in Chromium; replaces only Electron IPC with
// a revisioned fixture. Set CHROME_EXECUTABLE for a system Chromium binary.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({
    ...(process.env.CHROME_EXECUTABLE
      ? { executablePath: process.env.CHROME_EXECUTABLE }
      : {}),
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 800 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("http://tersivo.test/**", (route) => {
      const file = new URL(route.request().url()).pathname;
      if (file !== "/index.html" && file !== "/out/view.js")
        return route.fulfill({ status: 404, body: "" });
      return route.fulfill({
        body: fs.readFileSync(path.join(__dirname, file.slice(1))),
        contentType: file.endsWith(".js") ? "text/javascript" : "text/html",
      });
    });
    await page.addInitScript(() => {
      const common = {
        p: [0, 0.5, 0],
        r: [0, 0, 0],
        s: [1, 1, 1],
        role: "None",
        body: "Off",
        speed: 4,
        mass: 1,
        bounce: 0.2,
        light: "Directional",
        intensity: 2,
        script: "",
        parent: null,
      };
      const objects = [
        {
          ...common,
          id: 1,
          kind: "Floor",
          name: "Floor",
          p: [0, -0.1, 0],
          s: [9, 0.2, 9],
        },
        { ...common, id: 2, kind: "Cube", name: "Cube" },
        { ...common, id: 3, kind: "Light", name: "Sun", p: [1, 3, 2] },
      ];
      let rev = 1,
        frame = 0,
        playing = false;
      window.stats = { polls: 0, full: 0, draws: 0 };
      const gl = WebGL2RenderingContext.prototype,
        clear = gl.clear;
      gl.clear = function (...args) {
        window.stats.draws++;
        return clear.apply(this, args);
      };
      window.call = async (op, a) => {
        if (op === "key") return { saved: false };
        if (op === "report") {
          throw Error(String(a));
        }
        if (op === "viewState") {
          window.stats.polls++;
          if (playing) frame++;
          const token = rev + ":" + frame;
          if (a === token) return { token, unchanged: true };
          window.stats.full++;
          return {
            revision: rev,
            token,
            snapshot: structuredClone({
              objects,
              assets: [],
              collisions: [],
              errors: [],
              project: "Fixture",
              native: true,
              platform: "linux",
              dirty: false,
              playing,
              count: objects.length,
              undo: false,
              redo: false,
              frame,
              game: playing
                ? {
                    player: 2,
                    hidden: [],
                    result: "",
                    objective: "Find the key",
                  }
                : null,
            }),
          };
        }
        if (op === "set") {
          Object.assign(
            objects.find((o) => o.id === a.id),
            a,
          );
          rev++;
          return { ok: true };
        }
        if (op === "play" || op === "stop") {
          playing = op === "play";
          rev++;
          return { ok: true };
        }
        throw Error("Unexpected IPC op: " + op);
      };
    });
    await page.goto("http://tersivo.test/index.html");
    await page.waitForSelector("#tree button");
    await page.waitForTimeout(500);
    const a = await page.evaluate(() => ({ ...window.stats }));
    await page.waitForTimeout(800);
    const b = await page.evaluate(() => ({ ...window.stats }));
    assert(b.polls > a.polls, "idle probes stopped");
    assert.equal(b.full, a.full, "idle scene snapshots");
    assert.equal(b.draws, a.draws, "idle GL clears");
    await page.evaluate(
      () => (window.firstTreeNode = document.querySelector("#tree button")),
    );
    await page.locator("#tree button").first().click();
    await page.waitForFunction(() =>
      document.querySelector("#title").textContent.startsWith("Floor"),
    );
    assert(
      await page.evaluate(
        () => window.firstTreeNode === document.querySelector("#tree button"),
      ),
      "selection rebuilt hierarchy",
    );
    await page.evaluate(() => window.call("set", { id: 1, p: [1, -0.1, 0] }));
    await page.waitForFunction(
      () => document.getElementById("p0").value === "1",
    );
    assert(
      await page.evaluate(
        () => window.firstTreeNode === document.querySelector("#tree button"),
      ),
      "transform rebuilt hierarchy",
    );
    const viewport = await page.locator("#port").boundingBox();
    await page.mouse.move(viewport.x + 50, viewport.y + 50);
    const startDraws = await page.evaluate(() => window.stats.draws);
    await page.mouse.wheel(0, 120);
    await page.waitForFunction((n) => window.stats.draws > n, startDraws);
    await page.click("#play");
    await page.waitForFunction(() =>
      document.getElementById("hud").textContent.includes("Find the key"),
    );
    await page.click("#stop");
    await page.waitForFunction(
      () => document.getElementById("mode").textContent === "Perspective",
    );
    await page.click("#exportGame");
    assert.equal(await page.locator("#win").isVisible(), false);
    assert(await page.locator("#web").isVisible());
    assert.deepEqual(errors, []);
    console.log(
      "PASS actual editor renderer: selection, transform, orbit, play, objective HUD, stop, Linux export options. Idle probe delta:",
      {
        polls: b.polls - a.polls,
        fullSnapshots: b.full - a.full,
        glClears: b.draws - a.draws,
      },
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
