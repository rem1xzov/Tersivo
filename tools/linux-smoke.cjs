// Run against the executable extracted from the downloadable Linux archive.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { _electron } = require("playwright");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StdioClientTransport,
} = require("@modelcontextprotocol/sdk/client/stdio.js");
async function main() {
  assert.equal(process.platform, "linux");
  const executablePath = process.env.TERSIVO_EXE;
  assert(
    executablePath && fs.existsSync(executablePath),
    "Set TERSIVO_EXE to the packaged Linux executable",
  );
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-linux-smoke-"));
  const config = path.join(temp, "xdg");
  const env = { ...process.env, XDG_CONFIG_HOME: config };
  const version = require("../package.json").version;
  const client = new Client({ name: "linux-smoke", version: "1" });
  const softGL = process.env.GITHUB_ACTIONS === "true" || process.env.TERSIVO_SMOKE_SWIFTSHADER === "1";
  const diagnostics = [];
  const remember = (line) => {
    diagnostics.push(String(line).slice(0, 400));
    if (diagnostics.length > 12) diagnostics.shift();
  };
  let app, page;
  try {
    app = await _electron.launch({
      executablePath,
      // Xvfb has no GPU. Exercise the real viewport with the packaged ANGLE
      // software driver on CI only; never change installed editor defaults.
      args: softGL ? ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [],
      env,
      timeout: 30000,
    });
    app.process().stderr?.on("data", chunk => {
      for (const line of String(chunk).split("\n")) if (/GPU|ANGLE|WebGL|EGL|FATAL|ERR_FAILED/i.test(line)) remember(line);
    });
    page = await app.firstWindow();
    page.on("pageerror", e => remember(e.message));
    page.on("console", msg => { if (["warning", "error"].includes(msg.type())) remember(msg.text()); });
    await page.bringToFront();
    await page.waitForSelector("#tree button", { timeout: 30000 });
    const call = (op, a) =>
      page.evaluate(([op, a]) => window.call(op, a), [op, a]);
    assert(await page.evaluate(() => !!document.querySelector("#port canvas")?.getContext("webgl2")), "Expected an actual WebGL2 viewport");
    const initial = await call("state");
    assert.equal(initial.version, version);
    assert.equal((await call("updater","status")).mode, "manual");
    assert(initial.native);
    assert(initial.count >= 4);
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [await call("mcp")],
        env,
      }),
    );
    const invoke = async (name, args = {}) => {
      const r = await client.callTool({ name, arguments: args });
      assert(!r.isError, name + ": " + r.content[0]?.text);
      return JSON.parse(r.content[0].text);
    };
    assert((await client.listTools()).tools.some((t) => t.name === "state"));
    await require("../tests/external-team-native.cjs")(page,client);
    const before = (await invoke("state")).count;
    const o = await invoke("create", { kind: "Sphere", p: [1, 2, 0] });
    assert.equal((await invoke("state")).count, before + 1);
    await invoke("undo");
    assert.equal((await invoke("state")).count, before);
    await invoke("play");
    await page.waitForFunction(
      async () => (await window.call("state")).frame > 1,
    );
    await invoke("stop");
    // No real file-pickers or home-directory modifications.
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialogSync = () => [dir];
    }, temp);
    const web = await call("export", "web");
    assert(
      web.entry && fs.existsSync(web.entry),
      web.error || "HTML5 export missing",
    );
    const win = await call("export", "win");
    assert(win.error, "Linux should not emit a fake Windows executable");
    await require("./installed-samples.cjs")(app, page, invoke);
    console.log(
      "PASS packaged Linux editor " +
        version +
        ": C++/WASM, stdio MCP read/change/undo, Play/Stop, HTML5 export, native target guard",
    );
  } catch (error) {
    // Capture even failures that occurred before Playwright attached its listeners.
    const ui = page && !page.isClosed() && await page.evaluate(() => ({
      visibility: document.visibilityState, ready: document.readyState,
      bridge: typeof window.call, tree: document.querySelectorAll("#tree button").length,
      canvas: !!document.querySelector("#port canvas"),
      log: (document.querySelector("#log")?.textContent || "").slice(-750),
    })).catch(() => null);
    const gpu = app && await app.evaluate(({ app }) => app.getGPUFeatureStatus()).catch(() => null);
    console.error("Packaged editor diagnostics:", JSON.stringify({ softGL, ui, gpu, messages: diagnostics }));
    throw error;
  } finally {
    await client.close().catch(() => {});
    if (app) await app.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
