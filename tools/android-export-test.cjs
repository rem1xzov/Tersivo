// Production exporter, real debug package/signature if --apk is requested; touchscreen page uses real Playwright touch events.
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict"),
  { execFileSync } = require("node:child_process"),
  { pathToFileURL } = require("node:url");
async function run() {
  const root = path.resolve(__dirname, ".."),
    temp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-android-check-")),
    apk = process.argv.indexOf("--apk"),
    output = apk === -1 ? null : process.argv[apk + 1];
  let browser;
  if (apk !== -1 && !output) throw Error("--apk needs an output APK pathname");
  try {
    const out = path.join(temp, "out");
    fs.mkdirSync(out);
    for (const n of [
      "player.js",
      "android-builder.cjs",
      "Dependencies.txt",
      "THREE-LICENSE",
      "LICENSE",
      "NOTICE",
    ])
      fs.copyFileSync(path.join(root, "out", n), path.join(out, n));
    fs.copyFileSync(path.join(root, "LICENSE"), path.join(temp, "LICENSE"));
    const api = path.join(out, "android-test-api.cjs");
    require("esbuild").buildSync({
      stdin: {
        contents:
          "export * from './export'; export {initialize} from './simulation'; export {withSceneDefaults} from './props'",
        resolveDir: path.join(root,"src"),
      },
      platform: "node",
      bundle: true,
      outfile: api,
    });
    const { exportGame, initialize, withSceneDefaults } = require(api);
    await initialize();
    const { tools } = require("../src/android-builder.cjs");
    await assert.rejects(tools({}), /ANDROID_HOME/);
    const tc = output ? await tools() : null;
    if (!output || process.env.CHROME_EXECUTABLE) {
      const { chromium } = require("playwright");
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
    }
    for (const name of ["RailRunner", "Keygate"]) {
      const d = JSON.parse(
          fs.readFileSync(
            path.join(root, "samples", name + ".tersivo"),
            "utf8",
          ),
        ),
        v2 = {
          objects: d.objects.map(withSceneDefaults),
          assets: d.assets || {},
        },
        doc = {
          id: "sample-" + name,
          title: name,
          menu: false,
          start: "one",
          levels: [
            { id: "one", name, next: null, music: null, objects: v2.objects },
          ],
          assets: v2.assets,
        };
      const pack = await exportGame(
          temp,
          output ? "android-apk" : "android-project",
          { rows: () => v2.objects, assets: v2.assets },
          doc,
        ),
        base = path.join(pack.dir, "app/src/main"),
        html = path.join(base, "assets/game/index.html");
      assert(fs.existsSync(html));
      assert(
        !fs
          .readFileSync(path.join(base, "AndroidManifest.xml"), "utf8")
          .includes("uses-permission"),
      );
      assert(
        fs.existsSync(path.join(base, "assets/licenses/Dependencies.txt")),
      );
      if (output) {
        assert.equal(path.extname(pack.entry), ".apk");
        const badging = execFileSync(
          tc.aapt2,
          ["dump", "badging", pack.entry],
          { encoding: "utf8" },
        );
        assert.match(
          badging,
          /launchable-activity: name='io.tersivo.runtime.GameActivity'/,
        );
        assert.match(badging, /targetSdkVersion:'35'/);
        assert(!badging.includes("uses-permission:"));
        assert.match(
          execFileSync(
            tc.java,
            ["-jar", tc.signer, "verify", "--verbose", pack.entry],
            { encoding: "utf8" },
          ),
          /Verified using v[23] scheme.*true/,
        );
        const files = execFileSync(tc.jar, ["tf", pack.entry], {
          encoding: "utf8",
        }).split(/\r?\n/);
        for (const n of [
          "classes.dex",
          "AndroidManifest.xml",
          "assets/game/index.html",
          "assets/licenses/Dependencies.txt",
        ])
          assert(files.includes(n), n);
        assert(!files.some((s) => /\.(p12|jks|keystore)/i.test(s)));
        if (name === "RailRunner") {
          fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
          fs.copyFileSync(pack.entry, path.resolve(output));
        }
      } else {
        assert.equal(path.basename(pack.entry), "settings.gradle");
        assert(!fs.existsSync(path.join(pack.dir, "Game-debug.apk")));
      }
      if (browser) {
        const page = await browser.newPage({
            viewport: { width: 800, height: 450 },
            hasTouch: true,
            isMobile: true,
            deviceScaleFactor: 2,
            locale: "en-US",
          }),
          errors = [],
          urls = [];
        page.on("pageerror", (e) => errors.push(String(e)));
        page.on("request", (r) => {
          if (/^https?:/.test(r.url())) urls.push(r.url());
        });
        await page.goto(pathToFileURL(html).href);
        await page.locator("#touch-pad").waitFor({ state: "visible" });
        await page
          .waitForFunction(
            () =>
              document
                .querySelector("#hud")
                ?.textContent?.includes("Use the arrows"),
            null,
            { timeout: 10000 },
          )
          .catch(async (e) => {
            throw Error(
              name +
                ": " +
                (await page.locator("#hud").innerText()) +
                " " +
                errors.join("; ") +
                " " +
                e.message,
            );
          });
        assert(
          await page
            .locator("canvas")
            .evaluate((c) => c.width <= 1280 && !!c.getContext("webgl2")),
        );
        assert.equal(
          await page.locator('[data-code="KeyW"]').isVisible(),
          name === "Keygate",
        );
        const cdp = await page.context().newCDPSession(page);
        if (name === "RailRunner") {
          // Real multi-touch, including cancel: inputs are released rather than sticking after Android interruptions.
          const left = await page.locator('[data-code="KeyA"]').boundingBox(),
            jump = await page.locator('[data-code="Space"]').boundingBox();
          const finger = (b, id) => ({
            x: b.x + b.width / 2,
            y: b.y + b.height / 2,
            id,
          });
          await cdp.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [finger(left, 1)],
          });
          await cdp.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [finger(left, 1), finger(jump, 2)],
          });
          assert.equal(await page.locator("#touch-pad [data-down]").count(), 2);
          // CDP can acknowledge touchCancel before Blink dispatches pointercancel.
          // Synchronize on both real pointer events, independent of button state.
          await page.evaluate(() => {
            const pad = document.querySelector("#touch-pad");
            const pointers = new Set();
            function cancelled(e) {
              pointers.add(e.pointerId);
              if (pointers.size === 2) {
                pad.removeEventListener("pointercancel", cancelled);
                pad.dataset.cancelledBoth = "true";
              }
            }
            pad.addEventListener("pointercancel", cancelled);
          });
          await cdp.send("Input.dispatchTouchEvent", {
            type: "touchCancel",
            touchPoints: [],
          });
          await page.locator('#touch-pad[data-cancelled-both="true"]').waitFor({state:"attached",timeout:3000});
          assert.equal(await page.locator("#touch-pad [data-down]").count(), 0);
          await page.locator("#touch-restart").tap();
          if (process.env.TERSIVO_ANDROID_SCREENSHOT)
            await page.screenshot({
              path: process.env.TERSIVO_ANDROID_SCREENSHOT,
            });
        }
        const hold = async (code, text) => {
          const b = await page
            .locator('[data-code="' + code + '"]')
            .boundingBox();
          assert(b && b.width >= 44 && b.height >= 44);
          await cdp.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [
              { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 },
            ],
          });
          try {
            await page.waitForFunction(
              (text) =>
                document.getElementById("hud").textContent.includes(text),
              text,
              { timeout: 16000 },
            );
          } catch (e) {
            throw Error(
              name +
                " expected " +
                text +
                ", observed " +
                (await page.locator("#hud").innerText()),
            );
          } finally {
            await cdp.send("Input.dispatchTouchEvent", {
              type: "touchEnd",
              touchPoints: [],
            });
          }
        };
        if (name === "Keygate") await hold("KeyA", "Key found");
        await hold("KeyD", "You win");
        await page.locator("#touch-restart").tap();
        await page.waitForFunction(
          () => !document.getElementById("hud").textContent.includes("You win"),
        );
        await page.setViewportSize({ width: 360, height: 720 });
        await page.waitForFunction(
          () =>
            document.querySelector("#touch-restart").getBoundingClientRect()
              .right <= 361,
        );
        assert.deepEqual(errors, []);
        assert.deepEqual(urls, []);
        await page.close();
      }
      console.log(
        "PASS " +
          name +
          " " +
          (output
            ? "offline debug APK: SDK link, DEX, alignment/signature, manifest and licenses"
            : "Android source project") +
          (browser ? " + mobile WebGL touch-only win/restart" : ""),
      );
    }
  } finally {
    if (browser) await browser.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
