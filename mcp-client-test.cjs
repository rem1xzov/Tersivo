const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { buildSync } = require("esbuild");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-mcp06-"));
for (const n of ["mcp-registration", "mcp-evidence"])
  buildSync({
    entryPoints: [path.join(__dirname, n + ".ts")],
    outfile: path.join(tmp, n + ".cjs"),
    format: "cjs",
    platform: "node",
    bundle: true,
  });
const { registerOpen, openConfigPath, localCliEnv } = require(
  path.join(tmp, "mcp-registration.cjs"),
);
const { evidenceTracker, SELF_NAME, TOOL_NAMES } = require(
  path.join(tmp, "mcp-evidence.cjs"),
);
const node = process.execPath,
  file = path.join(tmp, "Tersivo", "mcp-bridge.cjs");
test.after(() => fs.rmSync(tmp, { force: true, recursive: true }));
for (const major of [1, 2])
  test(
    "OpenCode " +
      major +
      " writes compatible JSONC and registration is idempotent",
    () => {
      const p = path.join(tmp, "v" + major + ".jsonc");
      fs.writeFileSync(
        p,
        '{\n // keep unrelated values\n "theme": "night",\n}',
      );
      assert.equal(registerOpen(p, major, file, node).code, "registered");
      const raw = fs.readFileSync(p, "utf8");
      assert(raw.includes("// keep unrelated values"));
      assert(raw.includes(major === 1 ? '"enabled"' : '"servers"'));
      assert(raw.includes("night"));
      assert.equal(registerOpen(p, major, file, node).code, "existing");
      assert.equal(fs.readFileSync(p, "utf8"), raw);
    },
  );
test("Repair is limited to previously observed Tersivo paths and requires a separate click", () => {
  const p = path.join(tmp, "repair.json"),
    old = path.join(tmp, "old", "Tersivo", "mcp-bridge.cjs");
  const initial = JSON.stringify({
    mcp: { tersivo: { type: "local", command: ["node", old], enabled: true } },
  });
  fs.writeFileSync(p, initial);
  const proposal = registerOpen(p, 2, file, node);
  assert.equal(proposal.code, "stale");
  assert.equal(fs.readFileSync(p, "utf8"), initial);
  fs.appendFileSync(p, "\n");
  assert.equal(
    registerOpen(p, 2, file, node, proposal.repair.split(":")[1]).code,
    "changed",
  );
  const next = registerOpen(p, 2, file, node);
  assert.equal(
    registerOpen(p, 2, file, node, next.repair.split(":")[1]).code,
    "repaired",
  );
  const cfg = JSON.parse(fs.readFileSync(p, "utf8"));
  assert.deepEqual(cfg.mcp.servers.tersivo, {
    type: "local",
    command: [node, file],
  });
  assert(!cfg.mcp.tersivo);
});
test("Custom/disabled/ambiguous settings are never overwritten", () => {
  for (const old of [
    { type: "remote", url: "https://example.invalid" },
    { type: "local", command: ["custom", file] },
    { type: "local", command: [node, file], disabled: true },
    { type: "local", command: [node, file], environment: { SAMPLE: "keep" } },
  ]) {
    const p = path.join(tmp, "different.jsonc"),
      raw = JSON.stringify({ mcp: { servers: { tersivo: old } } });
    fs.writeFileSync(p, raw);
    assert.equal(registerOpen(p, 2, file, node).code, "different");
    assert.equal(fs.readFileSync(p, "utf8"), raw);
  }
  const malformed = path.join(tmp, "bad.jsonc");
  fs.writeFileSync(malformed, '{"mcp":');
  assert.throws(() => registerOpen(malformed, 2, file, node));
  assert.equal(fs.readFileSync(malformed, "utf8"), '{"mcp":');
});
test("Resolve global config/overrides only; never disclose arbitrary env to metadata CLI", () => {
  const dir = path.join(tmp, "xdg", "opencode");
  fs.mkdirSync(dir, { recursive: true });
  assert.equal(
    openConfigPath({ XDG_CONFIG_HOME: path.dirname(dir) }, tmp),
    path.join(dir, "opencode.json"),
  );
  assert.equal(
    openConfigPath({ OPENCODE_CONFIG: path.join(dir, "mine.json") }, tmp),
    path.join(dir, "mine.json"),
  );
  assert.throws(() => openConfigPath({ OPENCODE_CONFIG: "relative" }, tmp));
  assert.throws(() => openConfigPath({ OPENCODE_CONFIG_CONTENT: "{}" }, tmp));
  fs.writeFileSync(path.join(dir, "opencode.jsonc"), "{}");
  fs.writeFileSync(path.join(dir, "opencode.json"), "{}");
  assert.throws(() =>
    openConfigPath({ XDG_CONFIG_HOME: path.dirname(dir) }, tmp),
  );
  const e = localCliEnv({ HOME: tmp, PATH: "paths", SOME_API_KEY: "sentinel" });
  assert.equal(e.HOME, tmp);
  assert.equal(e.SOME_API_KEY, undefined);
});
test("Internal probe never counts as external MCP; a handshake is distinct from a tool call", () => {
  assert.equal(new Set(TOOL_NAMES).size, TOOL_NAMES.length);
  for (const required of ["state","scene_query","apply_batch","playtest","project_state","project_edit","project_file"]) assert(TOOL_NAMES.includes(required), required);
  let time = 10;
  const t = evidenceTracker(() => ++time);
  t.observe(SELF_NAME);
  t.observe(SELF_NAME, "scene_query");
  assert.deepEqual(t.read().external, []);
  t.observe("OpenCode");
  const c = t.read().external[0];
  assert.equal(c.lastTool, null);
  t.observe("OpenCode", "scene_query");
  assert.deepEqual(t.read().external[0], {
    name: "OpenCode",
    connectedAt: c.connectedAt,
    lastTool: "scene_query",
    toolAt: 14,
  });
  for (let i = 0; i < 30; i++) t.observe("extra" + i);
  assert(t.read().external.length <= 20);
});
