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
  let app;
  try {
    app = await _electron.launch({
      executablePath,
      args: [],
      env,
      timeout: 30000,
    });
    const page = await app.firstWindow();
    await page.waitForSelector("#tree button", { timeout: 30000 });
    const call = (op, a) =>
      page.evaluate(([op, a]) => window.call(op, a), [op, a]);
    const initial = await call("state");
    assert.equal(initial.version, version);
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
    console.log(
      "PASS packaged Linux editor " +
        version +
        ": C++/WASM, stdio MCP read/change/undo, Play/Stop, HTML5 export, native target guard",
    );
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
