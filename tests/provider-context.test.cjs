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
          ? 'export {proposalIssues} from "./proposal-diagnostic";export * from "./repair-evidence";export * from "./planner-wire-guide";export {trigger} from "./props";export {sceneEdits} from "./scene-contract";export {inputStep} from "./playtest-spec";export {z} from "zod";'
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
test("wire guide exposes actual nested fields and validated examples", () => {
  const shape=current.wireShape(current.trigger);
  assert.match(shape,/when:"enter"\|"leave"/);
  assert.match(shape,/require\?:str/);
  assert.match(shape,/set\?:str/);
  assert.match(shape,/finish\?:"win"\|"lose"/);
  assert.match(shape,/meter\?:\{key:str,/);
  assert.match(shape,/clock\?:\{seconds:int1\.\.3600,label:str\}/);
  const component=/\{"trigger":\{[^{}]+\}\}/g;
  const samples=[...current.triggerWire.matchAll(component)].map(m=>JSON.parse(m[0]));
  assert.equal(samples.length,2);
  for(const props of samples)
    assert(current.sceneEdits.action.safeParse({op:"create",kind:"Cube",...props}).success);
  assert.equal(samples[0].trigger.set,samples[1].trigger.require);
  // A schema addition appears without hand-editing the guide.
  const newer=current.trigger.safeExtend({extra:current.z.enum(["go","stop"]).optional()});
  assert.match(current.wireShape(newer),/extra\?:"go"\|"stop"/);
  for(const bad of [
    {...samples[0],set:"ready"},
    {trigger:{when:"enter",radius:1,requires:"ready",finish:"win"}},
    {trigger:{when:"enter",radius:1,finish:null}},
  ])
    assert.equal(current.sceneEdits.action.safeParse({op:"create",kind:"Cube",...bad}).success,false);
  const idle=JSON.parse(current.playbackWire.match(/\{"keys":\[\],"frames":1\}/)[0]);
  assert(current.inputStep.safeParse(idle).success);
  assert(!current.inputStep.safeParse({frames:1}).success);
  assert.match(current.playbackWire,/playerAt\/moveTo require Player, not marker/);
  assert.match(current.playbackWire,/Contact ends at touch, not center/);
});
test("actual request uses validator guide and mode-specific correction/repair instructions",async(t)=>{
  const packets=[];
  const server=http.createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    packets.push(JSON.parse(Buffer.concat(chunks).toString()));
    res.end(JSON.stringify({choices:[{message:{content:'{"message":"fixture only","actions":[]}'}}]}));
  });
  await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
  t.after(async()=>{server.closeAllConnections();await new Promise(ok=>server.close(ok));});
  const config={format:"Chat",url:"http://127.0.0.1:"+server.address().port+"/v1",model:"fixture"};
  const request=async(kind,input)=>{
    await current.requestPlan(config,kind,input,new AbortController().signal,()=>{},()=>"");
    return packets.at(-1).messages[0].content;
  };
  const planner=await request("plan",{request:"fixture",scene:{objects:[]}});
  assert(planner.includes(current.triggerWire));
  assert(planner.includes(current.playbackWire));
  assert.match(planner,/Choose actions OR stages, test OR tests; NEVER both or a wrapper/);
  assert.match(planner,/fresh scene per scenario/);
  assert.match(planner,/240 total test ticks/);
  const fixed=await request("plan",{rejectedPlan:{code:"invalid"},correction:{actionFields:[{index:0}]}});
  assert.match(fixed,/Fix only correction.actionFields paths, preserve all valid fields/);
  const repair=await request("repair",{scope:{editable:[{id:2,fields:["p"]}],createKinds:["Sphere"]}});
  assert.match(repair,/fields listed for that ID in scope.editable/);
  assert.match(repair,/Can create only scope.createKinds/);
  assert.match(repair,/All approved assertions fixed/);
  assert.equal(packets[2].max_tokens,1800);
  const patch=await request("plan",{rejectedPlan:{code:"invalid"},correction:{patchSlots:[{index:0,path:"character3d.jumpSpeed",removable:true}]}});
  assert.match(patch,/correction.patchSlots entry exactly once/);
  assert.match(patch,/jumpSpeed\?:1\.\.15/);
  assert.ok(patch.includes('{"patch":[{"index":0,"path":"character3d.jumpSpeed","value":1}]}'));
  assert.ok(patch.includes('"remove":true'));
  const fork="Collect the gem on the right to win. A trap on the left loses. Idle should be safe. Move within one second.";
  const payload=()=>JSON.parse(packets.at(-1).messages.at(-1).content);
  const routeRequest="Speed 3. Move left for 40 frames to set flag token. Then move forward for 1 second to win in a zone requiring token. Forward alone cannot win.";
  await request("plan",{request:fork,rejectedPlan:{code:"invalid_json"}});
  assert.equal(payload().suggestedTests.length,3);
  await request("plan",{request:fork,rejectedPlan:{code:"invalid_json"},fixedTests:{scenarios:[]}});
  assert.equal(payload().suggestedTests,undefined);
  const routeGuide=await request("plan",{request:routeRequest});
  assert.match(routeGuide,/Static blocks walking/);
  assert.deepEqual(payload().walk,{speed:3,turnXZ:[-2,0],finishXZ:[-2,-3]});
  assert.equal(payload().suggestedTests[0].steps[0].expect.flag,"token");
  assert.equal(payload().suggestedTests[1].expect.result,"running");
  for(const extra of [{fixedTests:{}},{rejectedPlan:{}},{scriptAuthoring:true},{route:{}},
    {scene:{objects:[{name:"z".repeat(13800)}]}}]){
    const system=await request("plan",{request:routeRequest,...extra});
    assert.equal(payload().walk,undefined);
    assert.equal(payload().suggestedTests,undefined);
    assert.doesNotMatch(system,/Static blocks walking/);
    if(extra.scene)assert.deepEqual(payload().scene,extra.scene);
  }
  const advice=await request("plan",{request:fork});
  assert.match(advice,/Walk reach = speed \(default 4\)/);
  assert.deepEqual(payload().suggestedTests.map(t=>[t.steps[0].keys,t.steps[0].frames,t.expect]),[
    [[],60,{result:"running"}],[["KeyD"],60,{result:"win",minScore:1}],[["KeyA"],60,{result:"lose"}],
  ]);
  for(const extra of [{scene:{objects:[{name:"x".repeat(13900)}]}},{fixedTests:{}},{rejectedPlan:{}},{correction:{}},{route:{}},
    {request:fork.replace("one second","two seconds")},{request:fork.replace("right","left")}]){
    await request("plan",{request:fork,...extra});
    assert.equal(payload().suggestedTests,undefined);
  }
  await request("repair",{request:fork});
  assert.equal(payload().suggestedTests,undefined);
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
test("conflicting root sections have precise diagnostics without exposing values",()=>{
  for(const [a,b] of [["actions","stages"],["test","tests"]]){
    const draft={message:"private",actions:[],test:{},[a]:"private",[b]:"private"};
    assert.throws(()=>current.parseProposal(draft,"build"),e=>{
      const fields=current.proposalIssues(e.issues,draft);
      assert.equal(fields[0].code,"exclusive_sections");
      assert.match(fields[0].detail,new RegExp(b));
      assert(!JSON.stringify(fields).includes("private"));
      return true;
    });
  }
});
