// Production editContext -> requestPlan -> local HTTP boundary. Fixture provider
// measures bytes, not intelligence/tokens. Re-run against a checked-out 0.0.13
// with TERSIVO_CONTEXT_BASELINE=/path/to/checkout to reproduce comparison.
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  http = require("node:http");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-context-"));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
function load(root, name, extensions) {
  const output = path.join(tmp, name + ".cjs");
  require("esbuild").buildSync({
    stdin: {
      resolveDir: path.join(root, "src"),
      loader: "ts",
      contents:
        'export {requestPlan} from "./autonomous-provider";export {editContext} from "./harness";export {parseProposal} from "./autonomous-plan";' +
        (extensions
          ? 'export {proposalIssues} from "./proposal-diagnostic";export * from "./repair-evidence";'
          : ""),
    },
    bundle: true,
    external: ["electron", "koffi"],
    platform: "node",
    outfile: output,
    logLevel: "error",
  });
  return require(output);
}
const current = load(path.resolve(__dirname, ".."), "current", true);
const uid = (i) => "55555555-5555-4555-8555-" + String(i).padStart(12, "0");
const rows = Array.from({ length: 210 }, (_, n) => ({
  id: n + 1,
  name: "Fixture " + (n + 1),
  kind: "Cube",
  p: [n * 3, 0.5, 0],
  r: [0, 0, 0],
  s: [1, 1, 1],
  script: "NEVER_INCLUDE_SOURCE",
  role: "None",
  body: "Off",
  mass: 1,
}));
rows[205].asset = uid(90);
rows[205].kind = "Model";
rows[205].name = "Красная тележка";
const assets = Array.from({ length: 90 }, (_, n) => ({
  id: uid(n + 1),
  source: "project",
  type: "Model",
  name: "/private/location/asset" + n + ".glb",
  tags: [],
  data: "NEVER_INCLUDE_ASSET_BYTES",
}));
assets.at(-1).tags = ["parcel", "cart"];
assets.at(-1).name = "Crate.glb";
const fixtures = [
  { p: "Подвинь красную тележку вправо", id: 206 },
  { p: "Move #178 above the floor.", id: 178 },
  { p: "Rotate " + uid(90), asset: uid(90) },
  { p: "Place the parcel asset.", asset: uid(90) },
];

test("small-model context: target retrieval and UTF8 request bytes at an actual compatible HTTP boundary", async (t) => {
  const packets = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    packets.push({ body: JSON.parse(bytes.toString()), bytes: bytes.length });
    res.end(
      JSON.stringify({
        choices: [
          { message: { content: '{"message":"fixture only","actions":[]}' } },
        ],
      }),
    );
  });
  await new Promise((ok, no) => {
    server.once("error", no);
    server.listen(0, "127.0.0.1", ok);
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  });
  async function measure(api, validate) {
    let hits = 0,
      bytes = 0;
    for (const f of fixtures) {
      const scene = api.editContext(rows, f.p, assets, [], false, {
        revision: 1,
      });
      await api.requestPlan(
        {
          format: "Chat",
          url: "http://127.0.0.1:" + server.address().port + "/v1",
          model: "fixture",
        },
        "plan",
        { request: f.p, scriptAuthoring: false, scene },
        new AbortController().signal,
        () => {},
        () => "",
      );
      const packet = packets.at(-1);
      bytes += packet.bytes;
      const data = JSON.parse(packet.body.messages.at(-1).content);
      const found = f.id
        ? data.scene.objects[0].id === f.id
        : data.scene.assets[0]?.id === f.asset;
      if (found) hits++;
      if (validate) {
        assert(found, f.p);
        assert.equal(
          data.scene.omittedObjects + data.scene.objects.length,
          rows.length,
        );
        assert.equal(
          data.scene.omittedAssets + data.scene.assets.length,
          assets.length,
        );
        assert(!JSON.stringify(data).match(/private\/location|NEVER_INCLUDE/));
      }
    }
    return { hits, cases: fixtures.length, totalRequestBytes: bytes };
  }
  const now = await measure(current, true);
  console.log("Retrieval and HTTP input bytes (not model tokens)", now);
  if (process.env.TERSIVO_CONTEXT_BASELINE) {
    const before = await measure(
      load(
        path.resolve(process.env.TERSIVO_CONTEXT_BASELINE),
        "baseline",
        false,
      ),
      false,
    );
    assert(now.totalRequestBytes < before.totalRequestBytes);
    assert(now.hits > before.hits);
    console.log("Baseline retrieval and HTTP input bytes", before);
  }
  assert.equal(now.hits, 4);
  assert(now.totalRequestBytes < 4 * 12000);
});
test("repair keeps contacts and failed intermediate expectations, not just the final waypoint", () => {
  const report = {
    complete: true,
    passed: false,
    checks: { route: false },
    trace: Array.from({ length: 9 }, (_, i) => ({
      frame: (i + 1) * 10,
      step: i + 1,
      ...(i === 4
        ? { route: { status: "frame_limit", contactIds: [88] } }
        : {}),
      ...(i === 3 ? { checks: { flag: false } } : {}),
    })),
    player: { id: 3 },
  };
  const test = {
    steps: [
      { keys: [], frames: 1, expect: { objectAt: { name: "Lever" } } },
      {
        moveTo: { p: [2, 1, 0] },
        frames: 90,
        expect: { dialogue: { id: 68 } },
      },
    ],
    expect: { objectAt: { id: 21 } },
  };
  assert.deepEqual(
    current.repairTargets([{ id: 94, name: "Lever" }], test, report),
    [88, 21, 68, 94, 3],
  );
  const focused = current.focusedReport(report);
  assert.deepEqual(
    focused.trace.map((x) => x.step),
    [1, 4, 5, 8, 9],
  );
  assert.equal(focused.omittedTraceSteps, 4);
  assert.equal(report.trace.length, 9);
  assert.deepEqual(focused.checks, report.checks);
});
test("bounded validation diagnostics name the actual nested edit rather than an alternative union branch", () => {
  const bad = {
    message: "fixture",
    actions: [{ op: "set", id: 7, p: [0, "odd", 1] }],
    test: {
      steps: [{ keys: [], frames: 1 }],
      expect: { objectAt: { id: 7, p: [0, 0, 1], tolerance: 0.1 } },
    },
  };
  assert.throws(
    () => current.parseProposal(bad, "fixture"),
    (e) => {
      const issues = current.proposalIssues(e.issues, bad);
      assert(
        issues.some((i) => i.path === "actions.0.p.1"),
        JSON.stringify(issues),
      );
      assert(!JSON.stringify(issues).includes("odd"));
      return true;
    },
  );
});

test("unknown field diagnostics do not echo arbitrary rejected key text", () => {
  const issues = current.proposalIssues([{code:"unrecognized_keys",path:["actions",0],message:'Unrecognized key: "secret-example"'}], {actions:[{}]});
  assert.equal(issues[0].path,"actions.0");
  assert(!JSON.stringify(issues).includes("secret-example"));
});

test("explicit references and failed checkpoints survive ranking and compact repair", () => {
  const scenarios = [
    ["Сдвинь №178",178],
    ["Выбери № 179",179],
    ["Inspect No. 180",180],
    ["Inspect ID: 181",181],
    ["Inspect #182",182],
    ["Move #183 near Fixture #1",183],
  ];
  const hits = scenarios.map(([prompt,id]) =>
    current.editContext(rows,prompt,assets,[],false).objects[0]?.id === id);
  // A late failed step competes with a final assertion and 11 prior passes.
  const steps = Array.from({length:12},(_,i)=>({
    keys:[], frames:1, expect:{objectAt:{id:150+i,p:[0,0,0],tolerance:0.1}},
  }));
  const repairHits = [];
  for (let i=0;i<steps.length;i++) {
    const report = {checks:{["step"+(i+1)+".objectAt"]:false},
      trace:[{step:i+1,checks:{objectAt:false}}]};
    const ids = current.repairTargets(rows,{steps,expect:steps[0].expect},report);
    const page = current.editContext(rows,"Fixture",assets,[],false,{}, {compact:true,ids});
    repairHits.push(page.objects[0]?.id === 150+i);
  }
  console.log("Fixture top-1: references",hits.filter(Boolean).length,"/ 6, repairs",repairHits.filter(Boolean).length,"/ 12");
  assert(hits.every(Boolean));
  assert(repairHits.every(Boolean));
});

test("a failed named final goal outranks previously passed numeric checks", () => {
  const steps = Array.from({length:12}, (_,i) => ({
    keys:[], frames:1, expect:{objectAt:{id:i+1,p:[0,0,0],tolerance:0.1}},
  }));
  const test = {steps,expect:{objectAt:{name:rows[200].name,p:[1,2,3],tolerance:0.1}}};
  const ids = current.repairTargets(rows,test,{checks:{objectAt:false},trace:[]});
  const page = current.editContext(rows,"Fixture",assets,[],false,{}, {compact:true,ids});
  assert.equal(page.objects[0].id,201);
});
