const { _electron, chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "Tersivo-check-"));
const env = {
  ...process.env,
  CODEX_HOME: path.join(dir, "codex"),
  XDG_CONFIG_HOME: path.join(dir, "config"),
};
fs.mkdirSync(env.CODEX_HOME);
async function run() {
  const app = await _electron.launch({
    env,
    ...(process.env.TERSIVO_EXE
      ? { executablePath: process.env.TERSIVO_EXE, args: [] }
      : { args: ["."] }),
  });
  let web, win;
  try {
    const page = await app.firstWindow();
    await page.waitForSelector("#tree button", { timeout: 10000 });
    const call = (op, a) =>
      page.evaluate(([op, a]) => window.call(op, a), [op, a]);
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialogSync = () => [dir];
      dialog.showSaveDialogSync = () => dir + "/Relay.tersivo";
    }, dir);
    console.log("Testing", (await call("state")).version);
    await page.click("#mcp");
    await page.click("#test");
    await page.waitForFunction(
      () =>
        document
          .querySelector("#snippet")
          .textContent.includes("live state received"),
      null,
      { timeout: 10000 },
    );
    await page.screenshot({ path: "mcp.png" });
    if (process.env.TEST_CONNECT) {
      for (const mode of ["codex", "opencode"]) {
        const result = await call("connect", mode);
        console.log(mode, result);
        assert(result.message?.includes("Registered"));
      }
      assert(
        fs
          .readFileSync(path.join(env.CODEX_HOME, "config.toml"), "utf8")
          .includes("tersivo"),
      );
      assert(
        JSON.parse(
          fs.readFileSync(
            path.join(env.XDG_CONFIG_HOME, "opencode", "opencode.json"),
          ),
        ).mcp.tersivo,
      );
    }
    if (process.env.OPENCODE_EXE && process.env.TEST_CONNECT) {
      const run = require("util").promisify(require("child_process").execFile);
      const result = await run(process.env.OPENCODE_EXE, ["mcp", "list"], {
        env: {
          ...env,
          OPENCODE_DISABLE_AUTOUPDATE: "true",
          XDG_DATA_HOME: path.join(dir, "data"),
          XDG_CACHE_HOME: path.join(dir, "cache"),
        },
        cwd: dir,
        windowsHide: true,
        timeout: 30000,
      });
      const text = result.stdout + result.stderr;
      console.log(
        "OpenCode mentions Tersivo",
        text.includes("tersivo"),
        text.match(/.{0,30}tersivo.{0,60}/gi)?.slice(0, 2),
      );
      assert(text.includes("tersivo") && /connected/i.test(text));
    }
    await page.keyboard.press("Escape");
    assert(
      (await call("validateScript", { id: 2, script: "const x: number = ;" }))
        .error,
    );
    assert(
      (await call("validateScript", { id: 2, script: "while(true){}" })).error,
    );
    assert(
      (await call("validateScript", { id: 2, script: "self.p[0]+=dt;" })).ok,
    );
    await call("set", {
      id: 2,
      p: [-1.6, 0.5, 0],
      s: [1, 1, 1],
      role: "Player",
      color: "#87edcd",
      name: "Runner",
    });
    await call("set", { id: 3, p: [0, 8, 7], r: [-49, 0, 0] });
    await call("create", {
      kind: "Sphere",
      name: "Beacon",
      role: "Pickup",
      p: [1.6, 0.55, 0],
      color: "#ffc254",
      script:
        "const speed: number = 2; self.p[1] = .6 + .12 * Math.sin(speed*time);",
    });
    await call("create", {
      kind: "Cube",
      name: "Trap",
      p: [0, 0.5, -2.5],
      role: "Hazard",
      color: "#da4848",
    });
    await page.click("#save");
    await page.click("#play");
    await page.waitForTimeout(300);
    const s = await call("state");
    assert(s.playing, JSON.stringify(s.errors));
    assert(s.objects[4].p[1] > 0.6);
    await page.keyboard.down("d");
    await page.waitForTimeout(1150);
    await page.keyboard.up("d");
    assert.equal((await call("state")).game.result, "You win");
    await page.click("#stop");
    assert(Math.abs((await call("state")).objects[1].p[0] + 1.6) < 0.01);
    web = await call("export", "web");
    win = await call("export", "win");
    if (!web.entry || !win.entry) console.error(web.error, win.error);
    assert(web.entry && win.entry);
    for (const entry of [web.entry, win.entry]) assert(fs.existsSync(entry));
  } finally {
    await app.close();
  }
  const play = async (page, type) => {
    page.on("pageerror", (e) => console.log(e.message));
    await page.waitForTimeout(1300);
    console.log(type, await page.textContent("#hud"));
    await page.screenshot({ path: type + ".png" });
    await page.keyboard.down("d");
    await page.waitForTimeout(1250);
    await page.keyboard.up("d");
    assert.match(await page.textContent("#hud"), /You win/);
    await page.keyboard.press("r");
    await page.waitForTimeout(300);
    assert.match(await page.textContent("#hud"), /0 \/ 1/);
  };
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const p = await browser.newPage();
    await p.goto(pathToFileURL(web.entry).href);
    await play(p, "web");
  } finally {
    await browser.close();
  }
  const exe = await _electron.launch({
    executablePath: win.entry,
    args: [],
    timeout: 16000,
  });
  try {
    await play(await exe.firstWindow(), "windows");
  } finally {
    await exe.close();
  }
  console.log("PASS");
}
run().catch((e) => {
  console.error(e);
  process.exit(1);
});
