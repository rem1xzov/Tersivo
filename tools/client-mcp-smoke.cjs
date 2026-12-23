// Run with the packaged editor and ONE explicitly selected, locally installed external client.
// No model is invoked. Never read or edit real CLI profiles: all homes are temporary and this
// launches OpenCode only with the single clean Tersivo registration under test.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const execute = require("node:util").promisify(
  require("node:child_process").execFile,
);
const { _electron } = require("playwright");
async function main() {
  const exe = process.env.TERSIVO_EXE,
    oc = process.env.OPENCODE_EXE;
  assert(
    exe && fs.existsSync(exe) && oc && fs.existsSync(oc),
    "Set TERSIVO_EXE and OPENCODE_EXE to the actual editor and CLI executables.",
  );
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-mcp-user-"));
  let app;
  try {
    const env = {};
    for (const k of Object.keys(process.env))
      if (
        /^(PATH|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|PROGRAMFILES(?:\(x86\))?|DISPLAY|XAUTHORITY|WAYLAND_DISPLAY|XDG_RUNTIME_DIR|DBUS_SESSION_BUS_ADDRESS|LANG|LC_ALL)$/i.test(
          k,
        )
      )
        env[k] = process.env[k];
    Object.assign(env, {
      PATH: path.dirname(oc) + path.delimiter + env.PATH,
      HOME: tmp,
      USERPROFILE: tmp,
      APPDATA: path.join(tmp, "roaming"),
      LOCALAPPDATA: path.join(tmp, "local"),
      CODEX_HOME: path.join(tmp, "codex"),
      CLAUDE_CONFIG_DIR: path.join(tmp, "claude"),
      XDG_CONFIG_HOME: path.join(tmp, "config"),
      XDG_DATA_HOME: path.join(tmp, "data"),
      XDG_STATE_HOME: path.join(tmp, "state"),
      XDG_CACHE_HOME: path.join(tmp, "cache"),
      TMPDIR: tmp,
      TEMP: tmp,
      TMP: tmp,
      OPENCODE_DISABLE_AUTOUPDATE: "true",
      OPENCODE_DISABLE_MODELS_FETCH: "true",
      NO_COLOR: "1",
      DISABLE_TELEMETRY: "1",
    });
    for (const k of [
      "APPDATA",
      "LOCALAPPDATA",
      "CODEX_HOME",
      "CLAUDE_CONFIG_DIR",
      "XDG_CONFIG_HOME",
      "XDG_DATA_HOME",
      "XDG_STATE_HOME",
      "XDG_CACHE_HOME",
    ])
      fs.mkdirSync(env[k], { recursive: true });
    app = await _electron.launch({
      executablePath: exe,
      env,
      cwd: tmp,
      args:
        process.platform === "linux"
          ? [
              "--use-gl=angle",
              "--use-angle=swiftshader",
              "--enable-unsafe-swiftshader",
            ]
          : [],
    });
    const page = await app.firstWindow();
    await page.waitForSelector("#tree button", { timeout: 30000 });
    const call = (op, a) =>
      page.evaluate(([op, a]) => window.call(op, a), [op, a]);
    const self = await call("connect", "test");
    assert.equal(self.code, "bridge", self.error);
    assert(self.count >= 18, "Editor self-check must discover the original and project tools");
    assert.deepEqual((await call("mcpEvidence")).external, []);
    const registered = await call("connect", "opencode");
    assert.equal(
      registered.code,
      "registered",
      registered.error || registered.message,
    );
    assert.equal((await call("connect", "opencode")).code, "existing");
    assert.deepEqual((await call("mcpEvidence")).external, []);
    const result = await execute(oc, ["mcp", "list"], {
      cwd: tmp,
      env,
      timeout: 60000,
      maxBuffer: 900000,
      windowsHide: true,
    });
    assert(/tersivo/i.test(result.stdout + result.stderr));
    // Evidence comes from the actual bridge peer hello, not ambiguous CLI prose like "not connected".
    await page.waitForFunction(
      async () => {
        const r = await window.call("mcpEvidence");
        return r.external.some(
          (e) => /open.?code/i.test(e.name) && e.connectedAt > 0,
        );
      },
      null,
      { timeout: 10000 },
    );
    const names = (await call("mcpEvidence")).external.map((e) => e.name);
    console.log(
      `PASS actual OpenCode CLI initialized packaged Tersivo (idempotent registration, independent SDK self-probe: ${self.count} tools and live scene):`,
      names,
    );
  } finally {
    if (app) await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
