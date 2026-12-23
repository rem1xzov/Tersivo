// Test an actual installed editor + pinned official Codex CLI. Run with
// TERSIVO_EXE and TERSIVO_TEST_CODEX_PACKAGE, never against a real user profile.
// This sends no prompt, opens no thread and performs no model inference.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  readline = require("node:readline"),
  { spawn, execFileSync } = require("node:child_process");
async function codexInventory(native, env, cwd) {
  const cp = spawn(native, ["app-server", "--listen", "stdio://"], {
      stdio: ["pipe", "pipe", "pipe"],
      cwd,
      env,
      windowsHide: true,
    }),
    rl = readline.createInterface({ input: cp.stdout });
  cp.stderr.resume();
  const pending = new Map();
  let seq = 0,
    ended = false;
  function die() {
    ended = true;
    for (const done of pending.values())
      done({ error: { message: "Codex exited before MCP inspection." } });
    pending.clear();
  }
  cp.on("error", die);
  cp.on("exit", die);
  rl.on("line", (line) => {
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    const fn = pending.get(m.id);
    if (fn) {
      pending.delete(m.id);
      fn(m);
    }
  });
  function send(req) {
    cp.stdin.write(JSON.stringify(req) + "\n");
  }
  function rpc(method, params) {
    return new Promise((ok, no) => {
      if (ended) return no(Error("Codex ended"));
      const id = ++seq,
        t = setTimeout(() => {
          pending.delete(id);
          no(Error("MCP metadata request timed out: " + method));
        }, 24000);
      pending.set(id, (m) => {
        clearTimeout(t);
        m.error
          ? no(Error(method + " failed; no model/thread requested"))
          : ok(m.result);
      });
      send({ id, method, params });
    });
  }
  try {
    await rpc("initialize", {
      clientInfo: {
        name: "tersivo-native-qa",
        title: "Tersivo MCP QA",
        version: "1.0.0",
      },
      capabilities: { experimentalApi: true },
    });
    send({ method: "initialized", params: {} });
    const data = await rpc("mcpServerStatus/list", {
      serverName: "tersivo",
      detail: "full",
    });
    const v = data.data.find((s) => s.name === "tersivo");
    assert(v, "No Tersivo server in real Codex metadata");
    const names = Object.keys(v.tools ?? {});
    for (const n of ["scene_query", "project_graph", "apply_batch", "playtest"])
      assert(names.includes(n), "Real Codex did not discover " + n);
    return names.length;
  } finally {
    rl.close();
    const done = new Promise((r) => {
      if (ended) r();
      else cp.once("exit", r);
    });
    cp.stdin.end();
    const timer = setTimeout(() => cp.kill(), 2000);
    await done;
    clearTimeout(timer);
  }
}
function setup() {
  const pkg = process.env.TERSIVO_TEST_CODEX_PACKAGE;
  if (!pkg || !path.isAbsolute(pkg) || !fs.existsSync(pkg))
    throw Error("Provide the absolute pinned @openai/codex package path.");
  const meta = JSON.parse(fs.readFileSync(path.join(pkg, "package.json")));
  assert.equal(meta.name, "@openai/codex");
  assert.equal(meta.version, "0.180.0");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "Tersivo Codex QA ")),
    cwd = path.join(root, "home"),
    ch = path.join(cwd, ".codex");
  fs.mkdirSync(ch, { recursive: true });
  const env = {};
  for (const [k, v] of Object.entries(process.env))
    if (
      /^(PATH|SystemRoot|WINDIR|COMSPEC|PATHEXT|PROGRAMFILES(?:\(x86\))?|TEMP|TMP|TMPDIR|DISPLAY|XAUTHORITY|DBUS_SESSION_BUS_ADDRESS|XDG_RUNTIME_DIR)$/i.test(
        k,
      )
    )
      env[k] = v;
  const pk = Object.keys(env).find((k) => k.toUpperCase() === "PATH") || "PATH";
  env[pk] = path.join(pkg, "..", "..", ".bin") + path.delimiter + env[pk];
  Object.assign(env, {
    HOME: cwd,
    USERPROFILE: cwd,
    APPDATA: path.join(cwd, "Roaming"),
    LOCALAPPDATA: path.join(cwd, "Local"),
    XDG_CONFIG_HOME: path.join(cwd, ".config"),
    CODEX_HOME: ch,
    NO_COLOR: "1",
    DISABLE_TELEMETRY: "1",
  });
  for (const k of ["APPDATA", "LOCALAPPDATA", "XDG_CONFIG_HOME"])
    fs.mkdirSync(env[k], { recursive: true });
  const platform = process.platform,
    win = platform === "win32",
    arch = process.arch,
    suffix = win ? "pc-windows-msvc" : "unknown-linux-musl",
    triple = (arch === "arm64" ? "aarch64" : "x86_64") + "-" + suffix,
    exe = win ? "codex.exe" : "codex";
  const candidates = [
    path.resolve(pkg, "../codex-" + platform + "-" + arch),
    path.resolve(pkg, "node_modules/@openai/codex-" + platform + "-" + arch),
    pkg,
  ].map((root) => path.join(root, "vendor", triple, "bin", exe));
  const native = candidates.find(fs.existsSync);
  assert(
    native,
    "No native binary in the pinned platform-specific npm package.",
  );
  return { root, cwd, ch, env, pkg, native, version: meta.version };
}
async function scenario(call, f) {
  const { env, ch, cwd, native } = f,
    config = path.join(ch, "config.toml");
  const current = () =>
    JSON.parse(
      execFileSync(native, ["mcp", "get", "tersivo", "--json"], {
        encoding: "utf8",
        cwd,
        env,
        stdio: ["ignore", "pipe", "pipe"],
      }),
    );
  console.log("Codex QA: register and verify the isolated CLI entry");
  let r = await call("connect", "codex");
  assert.equal(r.code, "registered", r.error || r.message);
  assert.equal(current().name, "tersivo");
  assert.equal((await call("connect", "codex")).code, "existing");
  const bridge = current().transport.args[0];
  assert(path.isAbsolute(bridge));
  assert(fs.existsSync(bridge));
  console.log("Codex QA: discover tools through genuine app-server stdio");
  const count = await codexInventory(native, env, cwd);
  const wait = Date.now() + 6000;
  let evidence;
  do {
    evidence = (await call("mcpEvidence")).external.find(
      (x) => /codex/i.test(x.name) && x.connectedAt,
    );
    if (!evidence) await new Promise((r) => setTimeout(r, 80));
  } while (!evidence && Date.now() < wait);
  assert(evidence, "Editor did not observe a real external Codex initialize");
  // The target CLI path contains spaces; the temporary profile has unrelated settings.
  console.log("Codex QA: test opt-in repair in the disposable CLI profile");
  const old = path.join(
    f.root,
    "Previous Version",
    "Tersivo",
    "resources",
    "mcp.js",
  );
  execFileSync(native, ["mcp", "add", "tersivo", "--", process.execPath, old], {
    env,
    cwd,
    stdio: "ignore",
  });
  fs.appendFileSync(
    config,
    "\n[reference_docs]\n# preserve separate settings and comments\n",
  );
  const before = fs.readFileSync(config, "utf8");
  r = await call("connect", "codex");
  assert.equal(r.code, "stale", r.error || r.message);
  assert.equal(fs.readFileSync(config, "utf8"), before);
  assert.equal((await call("connect", r.repair)).code, "repaired");
  assert.equal(current().transport.args[0], bridge);
  assert(
    fs.readFileSync(config, "utf8").includes("preserve separate settings"),
  );
  console.log(
    `PASS real Codex ${f.version}: fresh register, verified idempotence, ${count} actual tools from mcpServerStatus/list, editor saw external initialize (${evidence.name}); explicit repair preserved unrelated settings. No model or thread.`,
  );
}
// Windows Chromium must start with the actual runner's Windows environment. Do
// not redirect OS known folders or provide the CLI's allowlisted environment to
// Electron. Registration is isolated separately, once the editor is ready.
async function useLiveWindowsEditor(app, f) {
  const pkgBin = path.resolve(f.pkg, "..", "..", ".bin");
  const actual = await app.evaluate(({ app }, { cliHome, bin }) => {
    process.env.CODEX_HOME = cliHome;
    process.env.PATH = bin + ";" + process.env.PATH;
    delete process.env.CODEX_CLI_PATH;
    return { appData: process.env.APPDATA, userData: app.getPath("userData") };
  }, { cliHome: f.ch, bin: pkgBin });
  assert(actual.appData && path.win32.isAbsolute(actual.appData), "Missing Windows roaming profile");
  assert.equal(path.win32.normalize(actual.userData).toLowerCase(),
    path.win32.join(actual.appData, "Tersivo").toLowerCase(),
    "The Windows editor and its stdio bridge must use the same session directory");
  // The actual bridge resolves its session via APPDATA/Tersivo. Do not copy
  // a session token or an authentication file into the CLI test profile.
  f.env.APPDATA = actual.appData;
}
function confirmDisposableWindows(e = process.env) {
  if ((e.GITHUB_ACTIONS === "true" && e.RUNNER_OS === "Windows" && e.RUNNER_ENVIRONMENT !== "self-hosted") ||
      e.TERSIVO_DISPOSABLE_WINDOWS_USER === "1") return;
  throw Error("Run this Windows native test on a hosted CI runner or use a disposable Windows user and set TERSIVO_DISPOSABLE_WINDOWS_USER=1.");
}
async function packaged() {
  const file = process.env.TERSIVO_EXE;
  if (!file || !path.isAbsolute(file) || !fs.existsSync(file))
    throw Error("Provide TERSIVO_EXE pointing at the built editor.");
  const win = process.platform === "win32";
  if (win) confirmDisposableWindows();
  const f = setup();
  let app;
  try {
    console.log("Codex QA: launch packaged editor");
    app = await require("playwright")._electron.launch({
      executablePath: file,
      args: [],
      ...(win ? {} : { env: f.env }),
      timeout: 30000,
    });
    const page = await app.firstWindow();
    await page.waitForSelector("#tree button", { timeout: 20000 });
    console.log("Codex QA: native editor window ready");
    if (win) await useLiveWindowsEditor(app, f);
    const call = (op, a) =>
      page.evaluate(([op, a]) => window.call(op, a), [op, a]);
    await scenario(call, f);
  } finally {
    await app?.close();
    fs.rmSync(f.root, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  }
}
module.exports = { setup, scenario, useLiveWindowsEditor, confirmDisposableWindows };
if (require.main === module)
  packaged().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
