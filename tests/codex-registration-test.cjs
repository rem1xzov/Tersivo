const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  a = require("node:assert/strict"),
  test = require("node:test");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-codex-test-"));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
require("esbuild").buildSync({
  entryPoints: [path.join(require("node:path").resolve(__dirname, ".."), "src/codex-registration.ts")],
  outfile: dir + "/reg.cjs",
  format: "cjs",
  platform: "node",
  bundle: true,
});
const {
  codexCandidates,
  inspectCodex,
  registerCodex,
  codexToml,
  codexMessages,
} = require(dir + "/reg.cjs");
const fail = (stderr, opts = {}) =>
  Object.assign(Error("CLI exit"), { stderr, ...opts });
test("Windows global npm and local .cmd shim -> official JS target, optional explicit CLI, PATH quotes, duplicate entries and app alias", () => {
  const p = path.win32,
    xdg = "C:\\User Files\\Имя",
    prefix = xdg + "\\npm",
    tmp = xdg + "\\temp",
    local = tmp + "\\node_modules\\.bin",
    desktop = xdg + "\\OpenAI\\Codex\\bin",
    alias = xdg + "\\Microsoft\\WindowsApps",
    node = "C:\\nodejs\\node.exe",
    exe = xdg + "\\.local\\bin\\codex.exe",
    gs = p.join(prefix, "node_modules", "@openai", "codex", "bin", "codex.js"),
    ls = p.join(tmp, "node_modules", "@openai", "codex", "bin", "codex.js"),
    cached = p.join(desktop, "abcdef0123", "codex.exe");
  const paths = new Set([
    node,
    p.join(local, "codex.cmd"),
    gs,
    ls,
    exe,
    cached,
    p.join(alias, "codex.exe"),
  ]);
  const result = codexCandidates(
    {
      Path: `"${prefix}";${local};${prefix};${alias};.;relative`,
      LOCALAPPDATA: xdg,
      CODEX_CLI_PATH: exe,
    },
    xdg,
    node,
    "win32",
    (s) => paths.has(s),
    (s) => (s === desktop ? ["abcdef0123", "../wrong"] : []),
  );
  a.deepEqual(result, [
    { exe, pre: [] },
    { exe: node, pre: [gs] },
    { exe: node, pre: [ls] },
    { exe: cached, pre: [] },
  ]);
  a(!result.some((x) => x.exe.endsWith(".cmd")));
  a(codexToml(node, xdg + "\\A & B\\mcp.js").includes("A & B\\\\mcp"));
});
test("BOM, known warning lines, unknown CLI syntax and localized no-entry handled without model or shell", async () => {
  const v = {
    name: "tersivo",
    transport: { type: "stdio", command: "node", args: ["b"] },
  };
  a.deepEqual(
    await inspectCodex(async () => ({
      stdout: "\uFEFFWARNING: old CLI\r\n" + JSON.stringify(v) + "\r\n",
    })),
    v,
  );
  for (const errors of [
    "No MCP server named tersivo",
    "Сервер не найден",
    "unknown option --json",
  ]) {
    const calls = [];
    a.equal(
      await inspectCodex(async (args) => {
        calls.push(args[1]);
        if (args[1] === "get") throw fail(errors);
        return { stdout: "[]" };
      }),
      null,
    );
    a.deepEqual(calls, ["get", "list"]);
  }
  a.deepEqual(
    await inspectCodex(async (args) =>
      args[1] === "get"
        ? Promise.reject(fail("unsupported"))
        : { stdout: JSON.stringify([{ name: "other" }, v]) },
    ),
    v,
  );
});
test("Unreadable metadata / malformed settings / permission / timeout do not trigger registration", async () => {
  for (const [stderr, want] of [
    ["TOML parse error at line 2", "invalid"],
    ["Access is denied", "permission"],
    ["unknown syntax", "unsupported"],
  ])
    await a.rejects(
      () =>
        inspectCodex(async () => {
          throw fail(stderr);
        }),
      { message: codexMessages[want] },
    );
  await a.rejects(
    () =>
      inspectCodex(async () => {
        throw fail("", { killed: true });
      }),
    { message: codexMessages.timeout },
  );
  await a.rejects(
    () =>
      inspectCodex(async (args) => ({
        stdout: args[1] === "get" ? "[not JSON" : "[]",
      })),
    { message: codexMessages.unsupported },
  );
});
test("Profile-field consent, reliable stale repair, no overwrite of policy-managed entries", async () => {
  const profile = path.join(dir, "profile");
  fs.mkdirSync(profile);
  const cfg = path.join(profile, "config.toml"),
    node = process.execPath,
    oldFile = path.join(dir, "old", "Tersivo", "resources", "mcp.js"),
    file = path.join(dir, "Tersivo", "mcp-bridge.cjs");
  let stored = null,
    adds = 0;
  function put(bridge, extra = "") {
    fs.writeFileSync(
      cfg,
      '[mcp_servers.other]\ncommand="untouched"\n[mcp_servers.tersivo]\ncommand = "node"\nargs = [' +
        JSON.stringify(bridge) +
        "]\n" +
        extra,
    );
    stored = {
      name: "tersivo",
      enabled: true,
      transport: {
        type: "stdio",
        command: "node",
        args: [bridge],
        env: null,
        env_vars: [],
        cwd: null,
      },
      enabled_tools: null,
      disabled_tools: null,
      tool_timeout_sec: null,
    };
  }
  const params = {
    profile,
    candidates: [
      { exe: "desktop", pre: [] },
      { exe: "good", pre: [] },
    ],
    node,
    file,
    run: async (c, args) => {
      if (c.exe === "desktop") return { stdout: "Codex Desktop" };
      if (args[0] === "--version") return { stdout: "codex-cli 0.180.0" };
      if (args[1] === "get") {
        if (!stored) throw fail("not configured");
        return { stdout: JSON.stringify(stored) };
      }
      if (args[1] === "list")
        return { stdout: JSON.stringify(stored ? [stored] : []) };
      if (args[1] === "add") {
        adds++;
        put(args.at(-1));
        return {};
      }
      throw Error("wrong command");
    },
  };
  a.equal((await registerCodex(params)).code, "registered");
  a.equal((await registerCodex(params)).code, "existing");
  a.equal(adds, 1);
  put(oldFile);
  const prompt = await registerCodex(params);
  a.equal(prompt.code, "stale");
  fs.appendFileSync(cfg, "# changed\n");
  a.equal(
    (await registerCodex({ ...params, repairKey: prompt.repair.split(":")[1] }))
      .code,
    "changed",
  );
  a.equal(adds, 1);
  const fresh = await registerCodex(params);
  a.equal(
    (await registerCodex({ ...params, repairKey: fresh.repair.split(":")[1] }))
      .code,
    "repaired",
  );
  a.equal(adds, 2);
  put(oldFile, "tools.custom=true\n");
  a.equal((await registerCodex(params)).code, "different");
  put(oldFile);
  stored.transport.env = { SECRET: "do-not-touch" };
  a.equal((await registerCodex(params)).code, "different");
  put(oldFile);
  stored.enabled = false;
  a.equal((await registerCodex(params)).code, "different");
  a.equal(adds, 2);
  await a.rejects(() => registerCodex({ ...params, candidates: [] }), {
    message: codexMessages.notFound,
  });
  await a.rejects(
    () =>
      registerCodex({ ...params, candidates: [{ exe: "desktop", pre: [] }] }),
    { message: codexMessages.unusable },
  );
});
