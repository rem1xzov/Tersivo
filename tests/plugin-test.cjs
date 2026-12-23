const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  http = require("node:http");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js"),
  {
    StdioClientTransport,
  } = require("@modelcontextprotocol/sdk/client/stdio.js");
const root = require("node:path").resolve(__dirname, ".."),
  plugin = path.join(root, "plugins", "tersivo"),
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo plugin smoke "));
const json = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const { buildSync } = require("esbuild");
function bundle(name) {
  const outfile = path.join(tmp, name + ".cjs");
  buildSync({
    entryPoints: [path.join(root, "src", name + ".ts")],
    outfile,
    format: "cjs",
    bundle: true,
    platform: "node",
  });
  return outfile;
}
const file = bundle("mcp");
const { installPluginBridge } = require(bundle("platform"));
const { createFileRequests } = require(bundle("project-files"));
const { profile } = require(path.join(plugin, "server", "bridge.cjs"));
test.after(() => fs.rmSync(tmp, { force: true, recursive: true }));
test("Two relative catalogs have the same versioned plugin, not hooks or a marketplace-wide auth grant", () => {
  const cx = json(path.join(root, ".agents/plugins/marketplace.json")),
    cl = json(path.join(root, ".claude-plugin/marketplace.json"));
  assert.equal(cx.name, cl.name);
  assert.equal(cx.plugins[0].source.path, cl.plugins[0].source);
  const a = json(path.join(plugin, ".codex-plugin/plugin.json")),
    b = json(path.join(plugin, ".claude-plugin/plugin.json"));
  assert.equal(a.version, b.version);
  assert.equal(a.name, b.name);
  const codexLaunch = json(path.join(plugin, a.mcpServers)).mcpServers.tersivo;
  assert.equal(codexLaunch.command, "node");
  assert.equal(codexLaunch.args[0], "-e");
  assert.deepEqual(codexLaunch.env_vars, ["XDG_CONFIG_HOME", "APPDATA"]);
  assert.equal(
    b.mcpServers.tersivo.args[0],
    "${CLAUDE_PLUGIN_ROOT}/server/bridge.cjs",
  );
  assert(!a.hooks && !b.hooks);
  assert(fs.existsSync(path.join(plugin, "skills/build-game/SKILL.md")));
  assert.equal(
    profile({ APPDATA: "D:\\User Files" }, "win32", "C:\\User"),
    "D:\\User Files\\Tersivo\\mcp-bridge.cjs",
  );
  assert.equal(
    profile({ XDG_CONFIG_HOME: "relative" }, "linux", "/home/test"),
    "/home/test/.config/Tersivo/mcp-bridge.cjs",
  );
});
test("File requests execute only once after confirmation; no path parameters, stale context, modal stacking or silent overwrite", async () => {
  let context = "one",
    approve,
    executed = [],
    clock = 10000,
    i = 0;
  const ask = createFileRequests({
    id: () => String(++i),
    now: () => clock,
    context: () => context,
    confirm: () => new Promise((r) => (approve = r)),
    perform: async (action) => {
      executed.push(action);
      return "done";
    },
  });
  assert(ask({ action: "save", path: "/untrusted" }).error);
  assert(ask({ action: "whatever" }).error);
  let r = ask({ action: "save" });
  await new Promise(setImmediate);
  assert.equal(r.status, "awaiting_user");
  assert(ask({ action: "new" }).error);
  approve(false);
  await new Promise(setImmediate);
  const status = () => ask({ action: "status", requestId: r.requestId }).status;
  assert.equal(status(), "cancelled");
  assert.deepEqual(executed, []);
  assert(ask({ action: "open" }).error);
  clock += 2000;
  r = ask({ action: "export_web" });
  await new Promise(setImmediate);
  context = "two";
  approve(true);
  await new Promise(setImmediate);
  assert.equal(status(), "changed");
  assert.deepEqual(executed, []);
  clock += 2000;
  r = ask({ action: "open" });
  await new Promise(setImmediate);
  approve(true);
  await new Promise(setImmediate);
  assert.equal(status(), "done");
  assert.deepEqual(executed, ["open"]);
  context = null;
  clock += 2000;
  assert(ask({ action: "new" }).error);
});
test("Plugin-installed Node launcher lists tools and reads live state from the versioned local bridge (fixture editor); closed editor yields error", async () => {
  const config = path.join(tmp, "profile with spaces"),
    env = { ...process.env, XDG_CONFIG_HOME: config, APPDATA: config };
  const bridge = profile(env);
  installPluginBridge(file, path.dirname(bridge));
  const server = http.createServer((req, res) => {
    let buf = "";
    req.on("data", (d) => (buf += d));
    req.on("end", () => {
      if (req.headers.authorization !== "Bearer smoke")
        return res.writeHead(403).end();
      const body = JSON.parse(buf);
      if (body.op === "project_state")
        return res.end(
          JSON.stringify({
            scenes: [{ id: "scene-test" }],
            active: "scene-test",
          }),
        );
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((ok, err) => {
    server.once("error", err);
    server.listen(0, "127.0.0.1", ok);
  });
  const client = new Client({ name: "tersivo-plugin-test", version: "1" });
  const simulatedInstall = path.join(tmp, "local plugin cache");
  fs.cpSync(plugin, simulatedInstall, { recursive: true });
  try {
    fs.writeFileSync(
      path.join(path.dirname(bridge), "session.json"),
      JSON.stringify({ port: server.address().port, token: "smoke" }),
      { mode: 0o600 },
    );
    const launch = path.join(simulatedInstall, "server/bridge.cjs");
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [launch],
        env,
        stderr: "ignore",
      }),
    );
    const result = await client.listTools(),
      names = result.tools.map((t) => t.name);
    for (const n of [
      "scene_query",
      "playtest",
      "project_state",
      "project_edit",
      "project_file",
    ])
      assert(names.includes(n), n);
    const config = json(path.join(simulatedInstall, "codex-mcp.json"))
      .mcpServers.tersivo;
    const codexBridge = new Client({
      name: "plugin-config-smoke",
      version: "1",
    });
    try {
      await codexBridge.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: config.args,
          env,
          stderr: "ignore",
        }),
      );
      const live = await codexBridge.callTool({
        name: "project_state",
        arguments: {},
      });
      assert.equal(JSON.parse(live.content[0].text).active, "scene-test");
    } finally {
      await codexBridge.close();
    }
    const state = await client.callTool({
      name: "project_state",
      arguments: {},
    });
    assert.equal(JSON.parse(state.content[0].text).active, "scene-test");
    const invalid = await client.callTool({
      name: "project_file",
      arguments: { action: "save", path: "/untrusted" },
    });
    assert.equal(invalid.isError, true);
    await new Promise((ok) => server.close(ok));
    const closed = await client.callTool({
      name: "project_state",
      arguments: {},
    });
    assert.equal(closed.isError, true);
  } finally {
    await client.close();
    if (server.listening) await new Promise((ok) => server.close(ok));
  }
});
