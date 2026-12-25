// Exercise the real offline exported player in Chromium: controls, camera switch, contact, victory.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  { pathToFileURL } = require("node:url"),
  { chromium } = require("playwright");
(async () => {
  const { Project, core, tmp, out, exportGame } =
      await require("./project-test.cjs").setup(),
    p = new Project(core);
  let browser;
  try {
    const scene = p.scene;
    scene.run("set", { id: 1, s: [20, 0.2, 20] });
    scene.run("set", {
      id: 2,
      p: [0, 0.51, 0],
      s: [1, 1, 1],
      color: "#ff3399",
      role: "Player",
      speed: 4,
      character3d: { view: "third" },
      collider3d: { parts: [{ shape: "capsule", size: [0.6, 1, 0.6] }] },
    });
    scene.run("create", {
      kind: "Cube",
      name: "Exit",
      color: "#efb104",
      p: [0, 0.5, -4],
      trigger: { when: "enter", radius: 0.6, finish: "win" },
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
    const { entry } = await exportGame(tmp, "web", scene);
    browser = await chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
    });
    const page = await browser.newPage({
        viewport: { width: 720, height: 500 },
        locale: "en-US",
      }),
      errors = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("request", (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url());
    });
    await page.goto(pathToFileURL(entry).href);
    await page.waitForFunction(() =>
      document.querySelector("#hud").textContent.includes("Shift"),
    );
    const colored = (surface = page) =>
      surface.locator("canvas").evaluate((canvas) => {
        // Copy the WebGL framebuffer immediately after a render using rAF. These
        // magenta pixels belong to the avatar, not the HUD or an animation timer.
        return new Promise((ok) =>
          requestAnimationFrame(() => {
            const copy = document.createElement("canvas");
            copy.width = canvas.width;
            copy.height = canvas.height;
            const c = copy.getContext("2d");
            c.drawImage(canvas, 0, 0);
            const v = c.getImageData(0, 0, copy.width, copy.height).data;
            let n = 0;
            for (let i = 0; i < v.length; i += 4)
              if (
                v[i] > v[i + 1] * 1.6 &&
                v[i + 2] > v[i + 1] * 1.15 &&
                v[i] > 70
              )
                n++;
            ok(n);
          }),
        );
      });
    let pixels = await colored();
    assert(pixels > 40, "Third-person avatar visible, pixels=" + pixels);
    await page.keyboard.down("v");
    await page.waitForTimeout(300);
    await page.keyboard.up("v");
    pixels = await colored();
    assert.equal(pixels, 0, "First-person hides avatar");
    await page.keyboard.down("Shift");
    await page.keyboard.down("w");
    await page.waitForFunction(
      () => document.querySelector("#hud").textContent.includes("You win"),
      null,
      { timeout: 13000 },
    );
    await page.keyboard.up("w");
    await page.keyboard.up("Shift");
    const mobile = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      locale: "en-US",
    });
    mobile.on("pageerror", (e) => errors.push(String(e)));
    await mobile.goto(pathToFileURL(entry).href);
    const swap = mobile.locator('#touch-pad [data-code="KeyV"]');
    await swap.waitFor({ state: "visible" });
    for (const first of [true, false, true]) {
      await swap.tap();
      let count;
      for (let attempt = 0; attempt < 15; attempt++) {
        count = await colored(mobile);
        if (first ? count === 0 : count > 40) break;
      }
      assert(
        first ? count === 0 : count > 40,
        "Tap should toggle camera once; pixels=" + count,
      );
    }
    await mobile.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log(
      "PASS exported offline 3D game: real avatar pixels -> first person, sprint input -> win.",
    );
  } finally {
    await browser?.close();
    p.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
