const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { buildSync } = require("esbuild");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-mcp06-"));
for (const n of ["mcp-registration", "mcp-evidence"])
  buildSync({
    entryPoints: [path.join(require("node:path").resolve(__dirname, "../src"), n + ".ts")],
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
test("Registration, handshake, completed tool, and fresh verified read are distinct", () => {
  assert.equal(new Set(TOOL_NAMES).size, TOOL_NAMES.length);
  for (const n of ["state","scene_query","apply_batch","playtest","project_state","project_edit","project_file"]) assert(TOOL_NAMES.includes(n), n);
  let now=1000, sequence=0;
  const t=evidenceTracker(()=>now,()=>String(++sequence).padStart(20,"0"));
  const at=(more)=>{now+=more;};
  t.registration("copy","registered"); t.registration("codex","registered");
  assert.deepEqual(t.read().registrations,[{client:"codex",at:now}]);
  t.registration("codex","different"); assert.deepEqual(t.read().registrations,[]);
  assert.deepEqual(t.read().external,[]); assert.equal(t.read().proof.phase,"idle");
  const marker=t.issueProbe();assert.equal(t.issueProbe(),marker);
  t.observe(SELF_NAME,"scene_query",{ok:true,readRevision:1,proofName:marker});
  assert.equal(t.read().proof.phase,"waiting");assert.deepEqual(t.read().external,[]);
  const a={session:"aaaaaaaa-1111-1111-1111-111111111111",version:"0.180.0"}, b={session:"bbbbbbbb-1111-1111-1111-111111111111"};
  t.observe("codex-mcp-client",undefined,a);at(13);
  assert.equal(t.read().external[0].connectedAt,1000);assert.equal(t.read().external[0].lastTool,null);
  for(const [op,ok,readRevision,proofName] of [
    ["state",true,1,marker],["scene_query",false,1,marker],["scene_query",true,undefined,marker],["scene_query",true,1,"other"]
  ]){t.observe("codex-mcp-client",op,{...a,ok,readRevision,proofName});assert.equal(t.read().proof.phase,"waiting");}
  t.observe("codex-mcp-client","scene_query",{...a,ok:false,proofName:marker});assert.equal(t.read().external[0].toolOk,false);
  t.observe("codex-mcp-client","scene_query",{...a,ok:true,readRevision:47,proofName:marker});const verified=t.read();
  assert.equal(verified.proof.phase,"passed");assert.equal(verified.proof.revision,47);assert.equal(verified.proof.client,"codex-mcp-client");assert.equal(verified.external[0].version,"0.180.0");assert.equal(verified.external[0].readAt,1013);
  assert(!JSON.stringify(verified).includes(marker));t.observe("codex-mcp-client",undefined,b);assert.equal(t.read().external.length,2);assert.equal(t.read().external[0].readAt,null);
  at(300000);assert.equal(t.read().proof.recent,false);assert.equal(t.read().external[0].recent,false);
  const old=t.issueProbe();assert.notEqual(old,marker); at(300000);assert.equal(t.read().proof.phase,"expired");
  t.observe("codex-mcp-client","scene_query",{...a,ok:true,readRevision:49,proofName:old});assert.equal(t.read().proof.phase,"expired");
  const next=t.issueProbe();assert.notEqual(next,old);assert.equal(t.read().proof.phase,"waiting");
  t.observe("other-client","scene_query",{ok:true,readRevision:50,proofName:next});assert.equal(t.read().proof.client,"other-client");
  for(let i=0;i<30;i++) t.observe("extra"+i);assert(t.read().external.length<=20);
});
