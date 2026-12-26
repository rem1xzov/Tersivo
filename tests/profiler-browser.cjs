// Local editor DOM and real Three.js viewport with production profiler/Cannon/QuickJS.
// IPC is provided in process for this portable smoke; the installed suite uses
// the same assertions over the real Electron IPC and stdio MCP.
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, ".."),
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-profiler-browser-"));
const entry = path.join(tmp, "host.cjs");
require("esbuild").buildSync({
  stdin: {
    contents:
      'export * from "./profiler-host";export * from "./simulation";export * from "./compile";',
    resolveDir: path.join(root, "src"),
  },
  outfile: entry,
  bundle: true,
  platform: "node",
  format: "cjs",
});
const { runtimeProfiler: p, Game, compile, initialize } = require(entry);
(async () => {
  let browser, game;
  try {
    await initialize();
    const sample = JSON.parse(
      fs.readFileSync(path.join(root, "samples/Keygate.tersivo")),
    );
    const rows = sample.objects.map((o) => ({
      parent: null,
      p: [0, 0, 0],
      r: [0, 0, 0],
      s: [1, 1, 1],
      role: "None",
      light: "Directional",
      intensity: 2,
      body: "Off",
      mass: 1,
      speed: 4,
      bounce: 0.2,
      script: "",
      ...o,
    }));
    const owner = {},
      errors = [];
    game = new Game(rows, compile(rows));
    let frame = 0;
    const snapshot = () => ({
      objects: rows,
      project: "Keygate.tersivo",
      assets: [],
      errors: [],
      dirty: false,
      platform: "linux",
      native: false,
      collisions: [],
      game: game.status(),
      undo: false,
      redo: false,
      playing: true,
      count: rows.length,
      frame,
      revision: 1,
      update: "",
    });
    const ops = [];
    const call = (op, a) => {
      switch (op) {
        case "viewState":
          game.profiler = p.bind(owner, game);
          game.step(1 / 60);
          return { token: String(++frame), revision: 1, snapshot: snapshot() };
        case "state":
          return snapshot();
        case "runtime_profile":
          return p.read(owner);
        case "profilerStart":
          return { captureId: p.start(owner, game, "intro") };
        case "profilerStop":
          return { ok: p.stop(owner, a.captureId) };
        case "profilerFrames":
          return { ok: p.appendFrames(owner, a.captureId, a.intervals) };
        case "report":
          throw Error(String(a));
        default:
          ops.push(op);
          return {};
      }
    };
    browser = await chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: ["--enable-unsafe-swiftshader"],
    });
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      locale: "ru-RU",
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("http://profile.test/**", (r) => {
      const name = new URL(r.request().url()).pathname,
        type = {
          "/index.html": "text/html",
          "/out/view.js": "text/javascript",
          "/out/view.css": "text/css",
          "/out/logo.png": "image/png",
        }[name];
      return type
        ? r.fulfill({
            body: fs.readFileSync(path.join(root, name.slice(1))),
            contentType: type,
          })
        : r.fulfill({ status: 404 });
    });
    await page.exposeFunction("call", call);
    await page.goto("http://profile.test/index.html");
    await page
      .waitForSelector("#tree button", { timeout: 8000 })
      .catch(async (e) => {
        throw Error(
          e.message +
            " FRAME=" +
            frame +
            " LOG=" +
            (await page.locator("#log").textContent()) +
            " JS=" +
            errors.join(";"),
        );
      });
    await require("./profiler-installed.cjs")(page, call);
    await page.locator("#profilerTab").click();
    await page.getByText("FPS окна игры", { exact: true }).waitFor();
    if (process.env.SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({
        path: path.join(process.env.SCREENSHOT_DIR, "tersivo-profiler.png"),
      });
    }
    assert.deepEqual(errors, []);
    assert(!ops.some((op) => ["ask", "autonomousStart"].includes(op)));
    console.log(
      "PASS real browser RU profiler, viewport, simulation and read-only report draft (IPC adapter).",
    );
  } finally {
    if (browser) await browser.close();
    if (game) game.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
