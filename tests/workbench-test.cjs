// Layout smoke for the real Three.js renderer with local sample scene and IPC fixture.
// Capture comparable PNGs using SCREENSHOT_DIR. BEFORE_DIR can point at a built v0.0.5 checkout.
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const sample = JSON.parse(
  fs.readFileSync(path.join(require("node:path").resolve(__dirname, ".."), "samples", "Keygate.tersivo")),
);
const routeTypes = {
  "/index.html": "text/html",
  "/out/view.js": "text/javascript",
  "/out/view.css": "text/css",
  "/out/logo.png": "image/png",
};
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    for (const [label, app] of [
      ["before", process.env.BEFORE_DIR],
      ["after", require("node:path").resolve(__dirname, "..")],
    ]) {
      if (!app) continue;
      const p = await b.newPage({
        viewport: { width: 1440, height: 900 },
        locale: "en-US",
      });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.route("http://workbench.test/**", (route) => {
        const name = new URL(route.request().url()).pathname;
        if (!routeTypes[name]) return route.fulfill({ status: 404 });
        return route.fulfill({
          body: fs.readFileSync(path.join(app, name.slice(1))),
          contentType: routeTypes[name],
        });
      });
      await p.addInitScript((sample) => {
        const base = {
          p: [0, 0, 0],
          r: [0, 0, 0],
          s: [1, 1, 1],
          role: "None",
          body: "Off",
          mass: 1,
          speed: 4,
          bounce: 0.2,
          light: "Directional",
          intensity: 2,
          script: "",
          parent: null,
        };
        const snapshot = {
          objects: sample.objects.map((o) => ({ ...base, ...o })),
          project: "Keygate.tersivo",
          assets: [],
          errors: [],
          dirty: false,
          platform: "linux",
          native: true,
          collisions: [],
          game: null,
          undo: false,
          redo: false,
          playing: false,
          count: sample.objects.length,
          frame: 0,
          update: "",
        };
        window.call = async (op, arg) => {
          if (op === "viewState")
            return arg === "f"
              ? { token: "f", unchanged: true }
              : {
                  token: "f",
                  revision: 1,
                  snapshot: structuredClone(snapshot),
                };
          if (op === "state") return structuredClone(snapshot);
          if (op === "report") throw new Error(String(arg));
          if (op === "key") return { saved: false };
          if (op === "ask")
            return {
              message: "Long reply. ".repeat(120),
              actions: Array.from({ length: 14 }, () => ({
                op: "create",
                kind: "Cube",
              })),
            };
          return {};
        };
      }, sample);
      await p.goto("http://workbench.test/index.html");
      // No implicit object selection in 0.0.8. Interact just as the user does,
      // and assert the resulting active inspector before measuring both layouts.
      await p.locator("#tree button").filter({hasText: "Runner"}).click();
      await p.waitForSelector("#tree button.active");
      await p.waitForFunction(() =>
        document.querySelector("#project").textContent.includes("Keygate"),
      );
      for (const [w, h] of [
        [1440, 900],
        [940, 600],
      ]) {
        await p.setViewportSize({ width: w, height: h });
        await p.evaluate(
          () =>
            new Promise((r) =>
              requestAnimationFrame(() => requestAnimationFrame(r)),
            ),
        );
        const d = await p.evaluate(() => {
          const ids = [
            "left",
            "agent",
            "right",
            "port",
            "library",
            "play",
            "stop",
            "current",
            "ask",
            "remove",
          ];
          const rect = (id) =>
            document
              .querySelector("#" + id)
              .getBoundingClientRect()
              .toJSON();
          return {
            rects: Object.fromEntries(ids.map((id) => [id, rect(id)])),
            xScroll: document.documentElement.scrollWidth > innerWidth,
            lastText: document.querySelector("#reply").textContent,
            lastTitle: document.querySelector("#title").textContent,
            canvas: document.querySelector("#port canvas").width,
            okBrand: document.querySelector("header img").naturalWidth > 0,
          };
        });
        if (label === "after") {
          assert(!d.xScroll);
          assert(d.okBrand);
          assert(d.rects.port.width >= 400 && d.rects.port.height >= 320);
          assert(d.canvas >= 400);
          assert.equal(d.rects.agent.width,0,"agent starts in separate closed dock");
          assert(d.rects.right.x >= d.rects.port.right);
          assert(d.rects.library.y >= d.rects.left.bottom, "project dock below hierarchy");
          assert(d.rects.library.y >= d.rects.port.bottom);
          assert(d.rects.play.x >= 0 && d.rects.stop.right <= w);
          assert(d.lastTitle.includes("2"));
        }
        if (process.env.SCREENSHOT_DIR) {
          fs.mkdirSync(process.env.SCREENSHOT_DIR, { recursive: true });
          await p.screenshot({
            path: path.join(
              process.env.SCREENSHOT_DIR,
              label + "-" + w + ".png",
            ),
          });
        }
      }
      if (label === "after") {
        await p.locator("#agentDockTab").click();
        await p.locator("#current").click();
        assert(await p.locator("#settings").isVisible());
        assert(!(await p.locator("#settings #language").count()),"language belongs in general settings");
        await p.keyboard.press("Escape");
        await p.click("#openPreferences");
        assert(await p.locator("#preferences").isVisible());
        await p.locator("#updateCheck").focus();
        await p.keyboard.press("Shift+Tab");
        await p.keyboard.press("Tab");
        assert(
          await p
            .locator("#updateCheck")
            .evaluate((e) => e.matches(":focus-visible")),
        );
        await p.keyboard.press("Escape");
        await p.locator("#consoleTab").click();
        assert(await p.locator("#log").isVisible());
        assert(!(await p.locator("#library").isVisible()));
        await p.locator("#libraryTab").click();
        assert(await p.locator("#library button").first().isVisible());
        await p.locator("#tree button").first().click();
        await p.waitForFunction(() =>
          document.querySelector("#title").textContent.includes("1"),
        );
        // A long generated plan and its JSON must not push approval below a 940x600 window.
        await p.click("#agentDockTab");
        await p.locator("#prompt").fill("Large scene request. ".repeat(70));
        await p.locator("#ask").click();
        await p.waitForSelector("#apply");
        await p.click("#summary");
        for (const [w, h] of [
          [940, 600],
          [1440, 900],
        ]) {
          await p.setViewportSize({ width: w, height: h });
          const fit = await p.evaluate(() => {
            const rect = (id) =>
              document.getElementById(id).getBoundingClientRect();
            const parent = rect("agent"),
              thread = document.getElementById("agentThread");
            const fits = ["apply", "discard"].every((id) => {
              const r = rect(id);
              return (
                r.width > 0 &&
                r.bottom <= parent.bottom &&
                r.right <= parent.right &&
                r.y >= rect("agentThread").bottom
              );
            });
            return {
              fits,
              scrolls: thread.scrollHeight > thread.clientHeight,
              answerNotTruncated:
                document.getElementById("reply").clientHeight >=
                document.getElementById("reply").scrollHeight,
            };
          });
          assert(fit.fits && fit.scrolls && fit.answerNotTruncated);
        }
        await p.click("#expandAgent");
        assert(!(await p.locator("#left").isVisible()));
        await p.click("#expandAgent");
        assert(await p.locator("#left").isVisible());
        await p.click("#discard");
        await p.setViewportSize({ width: 940, height: 600 });
        const footer = await p.locator("#ask").boundingBox(),
          input = await p.locator("#prompt").boundingBox();
        assert(
          footer.y + footer.height <= 600 && input.y + input.height <= footer.y,
        );
      }
      assert.deepEqual(errors, []);
      await p.close();
      console.log("PASS workbench", label, "1440x900 and 940x600");
    }
  } finally {
    await b.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
