const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path");
const tmp = fs.mkdtempSync(
  path.join(require("node:os").tmpdir(), "tersivo-platform-"),
);
const { buildSync } = require("esbuild");
for (const name of ["platform", "linux-vault"])
  buildSync({
    entryPoints: [path.join(require("node:path").resolve(__dirname, "../src"), name + ".ts")],
    bundle: true,
    platform: "node",
    outfile: path.join(tmp, name + ".cjs"),
    format: "cjs",
  });
const { sessionFile, cliName, ensureBridge } = require(
  path.join(tmp, "platform.cjs"),
);
const { linuxVault } = require(path.join(tmp, "linux-vault.cjs"));
fs.rmSync(tmp, { recursive: true, force: true });
test("MCP session paths respect Windows roaming and absolute XDG paths", () => {
  assert.equal(
    sessionFile({ APPDATA: "D:\\Roaming Files" }, "win32", "C:\\User"),
    "D:\\Roaming Files\\Tersivo\\session.json",
  );
  assert.equal(
    sessionFile({ XDG_CONFIG_HOME: "/home/u/My Data" }, "linux", "/home/u"),
    "/home/u/My Data/Tersivo/session.json",
  );
  for (const env of [{}, { XDG_CONFIG_HOME: "relative" }])
    assert.equal(
      sessionFile(env, "linux", "/home/u"),
      "/home/u/.config/Tersivo/session.json",
    );
});
test("native CLI registrations use OS executable names and known clients", () => {
  assert.equal(cliName("claude", "linux"), "claude");
  assert.equal(cliName("codex", "win32"), "codex.exe");
  assert.throws(() => cliName("unknown", "linux"));
});
const id = "a".repeat(64),
  sample = "synthetic-key-for-fixture";
test("Secret Service sends keys through stdin only, never command arguments", () => {
  const events = [];
  function runner(command, args, options) {
    events.push({ command, args, options });
    return {
      status: 0,
      stdout: args[0] === "lookup" ? sample + "\n" : "",
      stderr: "",
    };
  }
  linuxVault(id, sample, runner);
  assert.equal(linuxVault(id, undefined, runner), sample);
  linuxVault(id, null, runner);
  assert.deepEqual(
    events.map((x) => x.args[0]),
    ["store", "lookup", "clear"],
  );
  for (const x of events) {
    assert.equal(x.command, "secret-tool");
    assert(!x.args.join(" ").includes(sample));
    assert(!x.options.shell);
    assert(x.args.includes(id));
  }
  assert.equal(events[0].options.input, sample);
  assert.equal(events[1].options.input, undefined);
});
test("missing or locked keyring never stores a fallback or leaks secrets", () => {
  const missing = () => ({ error: { code: "ENOENT" } });
  const locked = () => ({ status: 1, stderr: "Service unavailable" });
  for (const run of [missing, locked]) {
    assert.equal(linuxVault(id, undefined, run), "");
    assert.throws(
      () => linuxVault(id, sample, run),
      (e) => !String(e).includes(sample),
    );
  }
  assert.throws(() => linuxVault("invalid", sample, missing));
});

test("a changing AppImage mount preserves the client registration across updates", () => {
  const temp = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "tersivo-bridge-test-"),
  );
  try {
    const dir = path.join(temp, "profile");
    const old = path.join(temp, "old.js"),
      next = path.join(temp, "next.js");
    fs.writeFileSync(old, "first");
    fs.writeFileSync(next, "second");
    const dest = ensureBridge(old, dir, "linux");
    assert.equal(fs.readFileSync(dest, "utf8"), "first");
    assert.equal(ensureBridge(next, dir, "linux"), dest);
    assert.equal(fs.readFileSync(dest, "utf8"), "second");
    if (process.platform !== "win32")
      assert.equal(fs.statSync(dest).mode & 0o777, 0o600);
    assert.equal(ensureBridge(old, dir, "win32"), dest);
    assert.deepEqual(fs.readdirSync(dir), ["mcp-bridge.cjs"]);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});
