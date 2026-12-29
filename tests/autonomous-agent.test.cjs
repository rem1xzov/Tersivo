const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  http = require("node:http");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-auto-suite-"));
require("esbuild").buildSync({
  stdin: {
    resolveDir: require("node:path").resolve(__dirname, "../src"),
    loader: "ts",
    contents:
      'export * from "./plan-gameplay";export * from "./autonomous-agent";export * from "./autonomous-provider";',
  },
  bundle: true,
  format: "cjs",
  platform: "node",
  external: ["koffi"],
  outfile: tmp + "/bundle.cjs",
});
const {
  createAutonomousAgent,
  requestPlan,
  usageOf,
  LIMITS,
  checkedConfig,
} = require(tmp + "/bundle.cjs");
test.after(() => fs.rmSync(tmp, { force: true, recursive: true }));
const cfg = {
  url: "http://127.0.0.1:1234/v1/chat/completions",
  format: "Chat",
  model: "fixture",
  prompt: "Place a blue cube.",
};
const steps = [{ keys: ["KeyD"], frames: 45 }],
  check = { steps, expect: { result: "win", minScore: 1 } },
  first = {
    message: "Place a pickup and try walking right.",
    actions: [
      { op: "set", id: 2, role: "Player" },
      {
        op: "create",
        kind: "Sphere",
        name: "Key",
        role: "Pickup",
        p: [6, 0.5, 0],
      },
    ],
    test: check,
  },
  fix = {
    message: "Move the unreachable pickup nearer.",
    actions: [{ op: "set", id: 3, p: [1, 0.5, 0] }],
  };
const timer = () => new Promise((r) => setImmediate(r));
async function at(h, phase) {
  const deadline = Date.now() + 2500;
  while (Date.now() < deadline) {
    const s = h.status();
    if (s.phase === phase) return s;
    if (["done", "failed", "stopped"].includes(s.phase))
      assert.fail(JSON.stringify(s));
    await timer();
  }
  assert.fail("Timeout waiting for " + phase);
}
function mock(fn, opts = {}) {
  let revision = 0,
    commits = 0,
    closed = 0,
    calls = [],
    rows = [{ id: 2, kind: "Cube", p: [0, 0.5, 0] }];
  let last;
  const model = (...args) => {
    calls.push(args);
    return fn(...args);
  };
  const io = {
    capture: () => ({ revision, rows: structuredClone(rows) }),
    unchanged: (b) => b.revision === revision,
    context: (r) => ({ objects: structuredClone(r) }),
    stage(b) {
      const copy = structuredClone(b.rows);
      return {
        rows: () => structuredClone(copy),
        batch(actions) {
          return actions.map((a) => {
            let row =
              a.op === "create"
                ? { id: Math.max(...copy.map((o) => o.id)) + 1 }
                : copy.find((o) => o.id === a.id);
            if (!row) throw Error("Missing id");
            const {op, ...fields} = a;
            Object.assign(row, fields);
            if (a.op === "create") copy.push(row);
            return { op: a.op, id: row.id };
          });
        },
        close() {
          closed++;
        },
      };
    },
    model,
    test: (r, expect) => {
      last = structuredClone(expect);
      let ok = (r.find((o) => o.id === 3)?.p?.[0] ?? 10) < 3;
      return {
        passed: ok,
        score: ok ? 1 : 0,
        result: ok ? "win" : "running",
        checks: { result: ok, minScore: ok },
        frames: 45,
      };
    },
    commit: (b, a) => {
      assert.equal(revision, b.revision);
      commits++;
      revision++;
      rows.push({ id: 3, committed: true });
    },
    ...opts,
  };
  const h = createAutonomousAgent(io);
  return {
    h,
    calls,
    edit: () => revision++,
    get commits() {
      return commits;
    },
    get closed() {
      return closed;
    },
    get last() {
      return last;
    },
  };
}
test("no mutation before explicit scope review, fixed test survives repair, reported usage and one transaction", async () => {
  const x = mock(async (c, kind, input, sig, count) => {
    count({ inputTokens: 80, outputTokens: 20 });
    return kind === "plan" ? first : fix;
  });
  const s = x.h.start(cfg);
  assert.equal(s.phase, "planning");
  const review = await at(x.h, "review");
  assert.equal(x.commits, 0);
  assert.equal(x.calls.length, 1);
  assert.deepEqual(review.proposal.scope, {
    editable: [{ id: 2, fields: ["role"] }],
    createKinds: ["Sphere"],
    deleteIds: [],
  });
  assert.throws(() => x.h.approve({ id: s.id, revision: 99 }));
  x.h.approve(s);
  const done = await at(x.h, "done");
  assert(done.committed);
  assert.equal(x.commits, 1);
  assert.equal(done.history.length, 2);
  assert.equal(done.history[0].report.passed, false);
  assert.equal(done.history[1].report.passed, true);
  assert.deepEqual(x.calls[1][2].test, check);
  assert.equal(done.usage.outputTokens, 40);
  assert.equal(done.usage.reportedCalls, 2);
  assert.equal(done.actionsUsed, 3);
  assert.equal(x.closed, 2);
});
test("a repeated rejected proposal stops before a third request, not merely for the same error code", async () => {
  const unknown = id => ({...first, actions:[{op:"set",id,role:"Player"}]});
  const responses=[unknown(82),{test:check, actions:[{role:"Player",id:82,op:"set"}],message:"Rephrased."},first];
  const repeated=mock(()=>responses.shift());
  repeated.h.start(cfg);
  let stop=await at(repeated.h,"failed");
  assert.match(stop.error,/repeated/i);
  assert.equal(stop.usage.calls,2);
  assert.equal(repeated.commits,0);
  const progressing=[unknown(82),unknown(83),first];
  const changed=mock(()=>progressing.shift());
  const run=changed.h.start(cfg);
  const review=await at(changed.h,"review");
  assert.equal(review.usage.calls,3);
  assert.equal(changed.commits,0);
  changed.h.stop(run);
});
test("no-op repairs retain failed evidence, skip redundant tests and allow a genuine remaining repair",async()=>{
  for (const recover of [false,true]) {
    const noop={message:"A different route.",actions:[{op:"set",id:3,p:[0,.5,0]},{op:"set",id:3,p:[6,.5,0]}]};
    let simulations=0; const alerts=[],requests=[first,noop,recover?fix:noop];
    const x=mock((_cfg,_kind,input)=>{alerts.push(input);return requests.shift();},{
      test(rows){simulations++;
        const ok=rows.find(o=>o.id===3)?.p[0]===1;
        return {passed:ok,score:ok?1:0,result:ok?"win":"running",complete:true,checks:{minScore:ok}};
      }
    });
    x.h.start({...cfg,autoApply:true});
    const result=await at(x.h,recover?"done":"failed");
    assert.equal(alerts[2].validation.code,"unchanged_scene");
    assert.equal(alerts[2].report.passed,false);
    assert.deepEqual(alerts[2].test,check);
    assert.equal(simulations,recover?2:1);
    assert.equal(result.usage.calls,3);
    assert.equal(result.history[1].outcome,"unchanged");
    assert.equal(x.commits,recover?1:0);
  }
});
test("a pre-existing green assertion plus net-zero actions never claims a commit or creates undo", async()=>{
   const p={...first,actions:[{op:"set",id:2,p:[99,.5,0]},{op:"set",id:2,p:[0,.5,0]}]};
   const x=mock(()=>p,{test:()=>({passed:true,complete:true,checks:{minScore:true}})});
   x.h.start({...cfg,autoApply:true});
   const s=await at(x.h,"failed");
   assert.match(s.error,/did not change/i);assert.equal(s.report.passed,true);
   assert.equal(s.committed,false);assert.equal(x.commits,0);
});
test("outside-scope repairs and changing assertions cannot escape approval or call budgets", async () => {
  for (const bad of [
    {
      message: "modify another field",
      actions: [{ op: "set", id: 2, name: "untouched" }],
    },
    { ...fix, test: { steps, expect: { result: "running" } } },
    { message: "delete", actions: [{ op: "delete", id: 2 }] },
  ]) {
    const x = mock(async (c, k) => (k === "plan" ? first : bad));
    const s = x.h.start(cfg);
    await at(x.h, "review");
    x.h.approve(s);
    const done = await at(x.h, "failed");
    assert.equal(x.commits, 0);
    assert.equal(done.usage.calls, 3);
    assert.equal(done.committed, false);
  }
});
test("stale revision is refused at review or while waiting for a repair", async () => {
  for (const late of [false, true]) {
    let finish;
    const x = mock(async (c, k) =>
      k === "plan" ? first : new Promise((r) => (finish = r)),
    );
    const s = x.h.start(cfg);
    await at(x.h, "review");
    if (!late) x.edit();
    x.h.approve(s);
    if (late) {
      await at(x.h, "repairing");
      while (!finish) await timer();
      x.edit();
      finish(fix);
    }
    const f = await at(x.h, "failed");
    assert.match(f.error, /scene changed/i);
    assert.equal(x.commits, 0);
  }
});
test("Stop cancels provider, discards staged changes, ignores late response; new run is independent", async () => {
  let release, sig;
  const x = mock((c, k, _, s) =>
    k === "plan"
      ? first
      : new Promise((r) => {
          sig = s;
          release = r;
        }),
  );
  const a = x.h.start(cfg);
  await at(x.h, "review");
  x.h.approve(a);
  await at(x.h, "repairing");
  while (!sig) await timer();
  assert.throws(() => x.h.stop({ id: "stale" }));
  const stopped = x.h.stop(a);
  assert(sig.aborted);
  assert.equal(stopped.phase, "stopped");
  const b = x.h.start(cfg);
  release(fix);
  await at(x.h, "review");
  assert.equal(x.h.status().id, b.id);
  assert.equal(x.commits, 0);
  x.h.stop(b);
});
test("requires real assertions, refuses code and caps total actions + response info never leaks original endpoints", async () => {
  for (const proposed of [
    { ...first, test: { steps, expect: { result: "running" } } },
    { ...first, test: { steps, expect: { minScore: 0 } } },
    { ...first, actions: [{ op: "set", id: 2, script: "self.p[0]++" }] },
    { ...first, actions: [{ op: "create", kind: "Cube", shell: "wrong" }] },
  ]) {
    const x = mock(() => proposed);
    x.h.start(cfg);
    assert.equal((await at(x.h, "failed")).committed, false);
  }
  const tooMany = {
    ...first,
    actions: Array.from({ length: 25 }, () => first.actions[0]),
  };
  const x = mock((c, k) => (k === "plan" ? tooMany : fix));
  const s = x.h.start(cfg);
  await at(x.h, "review");
  x.h.approve(s);
  assert((await at(x.h, "failed")).actionsUsed <= 25);
  assert.equal(x.commits, 0);
  assert.throws(() => checkedConfig({ ...cfg, url: "http://example.test" }));
});
test("all three actual HTTP formats enforce output caps, report provider usage and use non-streaming bounded JSON", async () => {
  const seen = [];
  const server = http.createServer(async (req, res) => {
    let b = "";
    for await (const p of req) b += p;
    const data = JSON.parse(b);
    seen.push({ data, headers: req.headers });
    let out = {};
    const value =
      "\x60\x60\x60json\n" + JSON.stringify(first) + "\n\x60\x60\x60";
    if (req.url === "/m")
      out = {
        content: [{ type: "text", text: value }],
        usage: { input_tokens: 10, output_tokens: 8 },
      };
    else if (req.url === "/r")
      out = {
        output: [
          { type: "message", content: [{ type: "output_text", text: value }] },
        ],
        usage: { input_tokens: 10, output_tokens: 8 },
      };
    else
      out = {
        choices: [{ message: { content: value } }],
        usage: { prompt_tokens: 10, completion_tokens: 8 },
      };
    res.end(JSON.stringify(out));
  });
  await new Promise((ok, no) => {
    server.once("error", no);
    server.listen(0, "127.0.0.1", ok);
  });
  try {
    for (const [format, p] of [
      ["Chat", "c"],
      ["Responses", "r"],
      ["Anthropic", "m"],
    ]) {
      let usage;
      const parsed = await requestPlan(
        {
          ...cfg,
          format,
          url: "http://127.0.0.1:" + server.address().port + "/" + p,
        },
        "plan",
        { request: "Go" },
        new AbortController().signal,
        (x) => (usage = x),
        () => "fixture-key",
      );
      assert.deepEqual(parsed, first);
      assert.deepEqual(usage, { inputTokens: 10, outputTokens: 8 });
    }
    assert.equal(seen[0].data.max_tokens, LIMITS.outputPerCall);
    assert.equal(seen[1].data.max_output_tokens, LIMITS.outputPerCall);
    assert.equal(seen[1].data.store, false);
    assert.equal(seen[2].headers["x-api-key"], "fixture-key");
    assert.equal(seen[2].data.max_tokens, LIMITS.outputPerCall);
    assert.equal(usageOf({}), null);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
test("Auto explicitly enabled runs the same staged validation and commits once without review",async()=>{
 const x=mock(async(c,kind)=>kind==="plan"?first:fix);
 x.h.start({...cfg,autoApply:true});
 const end=await at(x.h,"done");assert.equal(end.committed,true);assert.equal(x.commits,1);
 assert.equal(end.events.some(x=>x.phase==="review"),false);
 assert.equal(end.history.length,2);
});
test("Auto cannot commit a stale or stopped plan",async()=>{
 for(const stale of [false,true]){
   let release;
   const x=mock(()=>new Promise(r=>release=r));
   const run=x.h.start({...cfg,autoApply:true});
   if(stale)x.edit();else x.h.stop(run);
   release(first);await at(x.h,stale?"failed":"stopped");
   assert.equal(x.commits,0);
 }
});
test("script authoring needs explicit opt-in and review; repairs cannot widen to previously unscripted objects",async()=>{
  for(const bad of [{op:"create",kind:"Cube",script:"self.p[1]++"},
    {op:"set",id:3,script:"self.p[1]++"}]){
    const x=mock((cfg,kind)=>kind==="plan"?{...first,actions:[{op:"set",id:2,script:"self.p[0]=1"},first.actions[1]]}:{message:"widen",actions:[bad]});
    const run=x.h.start({...cfg,scriptAuthoring:true,autoApply:true});await at(x.h,"review");
    assert.equal(x.commits,0);x.h.approve(run);
    const f=await at(x.h,"failed");assert.match(f.error,/scope/);assert.equal(x.commits,0);
  }
});

test("preapproval structural retry spends the same three-call budget; never retries HTTP/network failure",async()=>{
 const x=mock(async(c,kind,input)=>input.rejectedPlan?first:{...first,actions:[{op:"set",id:99,p:[1,2,3]}]});
 const start=x.h.start(cfg), review=await at(x.h,"review");
 assert.equal(review.usage.calls,2);assert.equal(x.calls[1][2].rejectedPlan.phase,"schema");assert.equal(x.commits,0);
 x.h.stop(start);
 const network=mock(()=>{throw Error("Provider HTTP 503; no automatic transport retry.")});network.h.start(cfg);
 const failed=await at(network.h,"failed");assert.equal(failed.usage.calls,1);
});
const stageTest={steps:[{keys:[],frames:1}],expect:{objectAt:{name:"Key",p:[1,.5,0],tolerance:.1}}};
const stagedPlan={message:"Stage the game.",stages:[{label:"Setup",actions:first.actions,test:stageTest},{label:"Encounter",actions:[{op:"create",kind:"Cube",name:"Sign",p:[0,1,-1]}]}],test:check};
test("stages are exactly reviewed, checked on scratch, repaired with stage scope, rechecked before final commit",async()=>{
 const checks=[];
 const x=mock((_,kind,input)=>kind==="plan"?stagedPlan:fix, {test(rows,spec){
  checks.push({spec:structuredClone(spec),rows:structuredClone(rows)});
  const ok=rows.find(o=>o.id===3).p[0]===1;
  return {passed:ok,checks:{condition:ok},complete:true};
 }});
 const s=x.h.start(cfg);const review=await at(x.h,"review");assert.equal(review.proposal.stages.length,2);assert.equal(x.commits,0);
 x.h.approve(s);const done=await at(x.h,"done");assert(done.committed);assert.equal(x.commits,1);assert.equal(done.actionsUsed,4);assert.deepEqual(x.calls[1][2].test,stageTest);
 assert.equal(x.calls[1][2].remainingActions,22); // 2 applied, 1 reserved for later
 assert.deepEqual(x.calls[1][2].scope.createKinds,["Sphere"]);assert.equal(x.calls[1][2].scene.objects.some(o=>o.name==="Sign"),false);
 assert.deepEqual(checks.map(c=>c.spec),[stageTest,stageTest,stageTest,check]);
 assert.equal(checks[0].rows.some(o=>o.name==="Sign"),false);assert.equal(checks[2].rows.some(o=>o.name==="Sign"),true);
 assert.equal(done.events.filter(e=>e.detail==="Checkpoint test passed.").length,2);
});
test("final checkpoint regression cannot be relaxed and no partial world is committed",async()=>{
 const x=mock((_,kind)=>kind==="plan"?stagedPlan:fix,{test(rows,spec){
  const baseOk=spec.expect.objectAt?!rows.some(o=>o.name==="Sign"):true;
  return {passed:baseOk,complete:true,checks:{condition:baseOk}};
 }});const s=x.h.start({...cfg,autoApply:true});const done=await at(x.h,"failed");assert.equal(done.usage.calls,3);assert.equal(x.commits,0);assert.equal(done.committed,false);
});
test("stage expansion budget, combined test frames, new script scope and guessed future IDs all rejected",async()=>{
 const tooMany={...stagedPlan,stages:[{label:"World",actions:[{op:"place",key:"oak",p:[0,0,0],repeat:{count:12,step:[1,0]}},{op:"place",key:"birch",p:[0,0,1],repeat:{count:12,step:[1,0]}}]},{label:"Setup",actions:first.actions}]};
 const frames={...stagedPlan,test:{...check,steps:[{keys:[],frames:240}]}};
 const id={...stagedPlan,stages:[stagedPlan.stages[0],{label:"Guess",actions:[{op:"set",id:3,p:[0,0,0]}]}]};
 for(const proposal of [tooMany,frames,id]){const x=mock(()=>proposal);x.h.start({...cfg,autoApply:true});const end=await at(x.h,"failed");assert.match(end.error,/repeated/i);assert.equal(end.usage.calls,2);assert.equal(x.commits,0);}
});
test("Stop while waiting on checkpoint repair keeps every stage and later completion off the live project",async()=>{
 let finish,signal;const x=mock((_,kind,input,sig)=>kind==="plan"?stagedPlan:new Promise(r=>{finish=r;signal=sig;}),{test(){return {passed:false,checks:{condition:false},complete:true}}});
 const s=x.h.start({...cfg,autoApply:true});await at(x.h,"repairing");while(!finish)await timer();x.h.stop(s);assert(signal.aborted);finish(fix);await timer();assert.equal(x.h.status().phase,"stopped");assert.equal(x.commits,0);
});

test("rejected unknown field labels do not echo private text to retry provider or final status",async()=>{
 const unknown="SENSITIVE_REJECTED_FIELD";
 const bad={...first,actions:[{op:"set",id:2,[unknown]:true}]};
 const x=mock(()=>bad);
 x.h.start(cfg);
 const final=await at(x.h,"failed");
 assert.equal(x.commits,0);
 assert.equal(JSON.stringify(x.calls.slice(1).map(c=>c[2])).includes(unknown),false);
 assert.equal(JSON.stringify(final).includes(unknown),false);
 assert.match(final.error,/repeated/);
 assert.ok(final.events.some(e=>/Invalid proposal/.test(e.detail)));
});

test("layout expands to reviewed position fields and respects the revision fence", async () => {
  const x = mock(async () => ({
    ...first,
    actions: [{ op: "layout", ids: [2,3], axis: "x", mode: "align" }],
  }), {
    capture: () => ({revision: 0, rows: [
      {id: 2, kind: "Cube", p: [0,1,0]},
      {id: 3, kind: "Cube", p: [5,2,1]},
    ]}),
  });
  const start = x.h.start(cfg);
  const review = await at(x.h, "review");
  assert.deepEqual(review.proposal.actions, [{op:"set", id:3, p:[0,2,1]}]);
  assert.deepEqual(review.proposal.scope.editable, [{id:3, fields:["p"]}]);
  x.edit();
  x.h.approve(start);
  assert.match((await at(x.h, "failed")).error, /scene changed/i);
  assert.equal(x.commits, 0);
});

test("group review binds parent IDs to the captured allocator, including gaps", async () => {
  const x = mock(async () => ({
    ...first, actions: [{op:"layout", mode:"group", ids:[2,3], name:"Pair"}],
  }), {
    capture: () => ({revision:0, next:19, rows:[
      {id:2,kind:"Cube",p:[1,1,0]},
      {id:3,kind:"Cube",p:[2,2,1]},
    ]}),
  });
  const start = x.h.start(cfg);
  const {proposal} = await at(x.h,"review");
  assert.deepEqual(proposal.actions, [
    {op:"create",kind:"Group",name:"Pair",parent:null,p:[1,1,0]},
    {op:"set",id:2,parent:19,p:[0,0,0]},
    {op:"set",id:3,parent:19,p:[1,1,1]},
  ]);
  assert.deepEqual(proposal.scope.createKinds,["Group"]);
  assert.equal(x.commits,0);
  x.edit();
  x.h.approve(start);
  assert.match((await at(x.h,"failed")).error,/scene changed/i);
  assert.equal(x.commits,0);
});

test("planner wire settings are scoped to supported Chat models and exhaustion is terminal",async t=>{
  const packets=[];
  let truncated=false;
  t.mock.method(globalThis,"fetch",async (_,o)=>{
    packets.push(JSON.parse(o.body));
    return Response.json({choices:[{message:{content:truncated?"":JSON.stringify(first)},finish_reason:truncated?"length":"stop"}],usage:{prompt_tokens:100,completion_tokens:truncated?1800:100}});
  });
  const ds={...cfg,url:"https://api.deepseek.com/chat/completions",model:"deepseek-flash"};
  const send=c=>requestPlan(checkedConfig(c),"plan",{},undefined,undefined,()=>undefined);
  await send(ds);
  assert.deepEqual(packets[0].thinking,{type:"disabled"});
  assert.deepEqual(packets[0].response_format,{type:"json_object"});
  await send({...ds,thinking:"enabled",jsonMode:false});
  assert.equal(packets[1].thinking.type,"enabled");
  for(const c of [cfg,{...cfg,model:ds.model},{...ds,model:"custom"}])await send(c);
  for(const p of packets.slice(1))assert.equal(p.response_format,undefined);
  for(const p of packets.slice(2))assert.equal(p.thinking,undefined);
  truncated=true;
  const x=mock(()=>send(ds));
  x.h.start(ds);
  const s=await at(x.h,"failed");
  assert.match(s.error,/budget/);
  assert.equal(x.calls.length,1);
  assert.equal(x.commits,0);
});
test("missing Player for trigger movement pins tests and prompts Review even in Auto",async()=>{
  const partial={...first,actions:[{op:"create",kind:"Cube",trigger:{when:"enter",radius:1,finish:"win"}}]};
  const full={...partial,actions:[first.actions[0],...partial.actions]};
  const x=mock((_,kind,input)=>input.rejectedPlan?full:partial);
  x.h.start({...cfg,autoApply:true});
  const s=await at(x.h,"review");
  assert.equal(x.calls[1][2].rejectedPlan.code,"missing_player");
  assert.deepEqual(s.proposal.test,check);
  assert.equal(x.commits,0);
  x.h.stop(s);
  const y=mock((_,kind,input)=>input.rejectedPlan?{...full,test:{steps,expect:{result:"lose"}}}:partial);
  y.h.start(cfg);
  assert.match((await at(y.h,"failed")).error,/fixed/i);
});
test("wrapped proposals, boolean triggers, invalid result and absent keys get targeted corrections",async()=>{
  for(const [bad,path] of [[{proposal:first},"proposal"],[{...first,actions:[{op:"create",kind:"Sphere",trigger:true}]},"actions.0.trigger"],[{...first,test:{steps,expect:{result:"playing"}}},"test.expect.result"],[{...first,test:{steps:[{frames:2}],expect:check.expect}},"test.steps.0.keys"]]){
    const corrected=path==="test.steps.0.keys" ? {...first,test:{...check,steps:[{keys:["KeyD"],frames:2}]}} : first;
    const x=mock((_,kind,input)=>input.rejectedPlan?corrected:bad);
    x.h.start(cfg);
    const s=await at(x.h,"review");
    const fields=x.calls[1][2].rejectedPlan.fields;
    assert.ok(fields.some(f=>f.path===path),JSON.stringify(fields));
    x.h.stop(s);
  }
});

test("role contact guards preserve conditional zones and authored games",()=>{
  const {earlyFinish,checkCollection}=require(tmp+"/bundle.cjs");
  const player={role:"Player",s:[1,1,1]};
  const hazard={id:9,role:"Hazard",s:[0.5,0.5,0.5],trigger:{when:"enter",finish:"lose",radius:1}};
  const rows=[player,hazard];
  assert.equal(earlyFinish([],rows),9);
  assert.equal(earlyFinish(rows,rows),undefined);
  for(const patch of [{radius:0.75},{when:"leave"},{require:"armed"}])
    assert.equal(earlyFinish([],[player,{...hazard,trigger:{...hazard.trigger,...patch}}]),undefined);
  const report={passed:true,result:"win",score:0};
  const pickup={role:"Pickup"};
  assert.equal(checkCollection([pickup],report).passed,false);
  assert.equal(checkCollection([pickup,{trigger:{finish:"win"}}],report).passed,true);
});

test("route correction cannot expand edits, change expectations or extend time",async()=>{
  const original={...first,test:{...check,steps:[{keys:["KeyW"],frames:5},...steps]}};
  for(const changed of [
    {...first,actions:[...first.actions,{op:"create",kind:"Sphere"}]},
    {...first,test:{steps,expect:{result:"win"}}},
    {...first,test:{...check,steps:[{keys:["KeyD"],frames:51}]}}
  ]){
    const x=mock((_,kind,input)=>input.route?changed:original);
    x.h.start({...cfg,autoApply:true});
    assert.match((await at(x.h,"failed")).error,/only route/);
    assert.equal(x.calls.length,2);
    assert.equal(x.commits,0);
  }
});

test("terminal tails cannot hide stronger score, ordered input, segment events or waypoints",async()=>{
  const end={result:"win",minScore:1};
  for(const extra of [
    {keys:[],expect:{...end,minScore:2}},
    {keys:["KeyD"],expect:end},
    {keys:[],expect:{event:"unlock"}},
    {moveTo:{p:[0,0,0],tolerance:0.25},expect:end},
    {keys:[],expect:{result:"lose"}},
  ]){
    const x=mock(()=>({...first,test:{steps:[{keys:["KeyD"],frames:20,expect:end},{frames:10,...extra}],expect:end}}));
    x.h.start({...cfg,autoApply:true});
    assert.match((await at(x.h,"failed")).error,/terminal checkpoint/);
    assert.equal(x.calls.length,1);
    assert.equal(x.commits,0);
  }
});
test("Anthropic and Responses normalize only identical idle loss assertions before review",async t=>{
  const expect={result:"lose"};
  const plan={...first,test:{steps:[{keys:["KeyD"],frames:40,expect},{keys:[],frames:5,expect}],expect}};
  const text=JSON.stringify(plan);
  t.mock.method(globalThis,"fetch",async(_,o)=>Response.json(JSON.parse(o.body).messages?
    {content:[{type:"text",text}],stop_reason:"end_turn"}:
    {status:"completed",output:[{type:"message",content:[{type:"output_text",text}]}]}));
  for(const format of ["Anthropic","Responses"]){
    const x=mock((c,k,input,signal,count)=>requestPlan(c,k,input,signal,count,()=>undefined));
    x.h.start({...cfg,format});
    const review=await at(x.h,"review");
    assert.deepEqual(review.proposal.test,{steps:plan.test.steps.slice(0,1),expect});
    x.h.stop(review);
  }
});

test("repair just the malformed test, keep reviewed edits identical and pause even in Auto",async()=>{
  const broken={...first,test:{...check,expect:{...check.expect,result:"victory"}}};
  const x=mock((_cfg,_kind,input)=>input.rejectedPlan?{test:check}:broken);
  x.h.start({...cfg,autoApply:true});
  const s=await at(x.h,"review");
  assert.equal(s.usage.calls,2);
  assert.deepEqual(x.calls[1][2].correction.replace,"test");
  assert.deepEqual(s.proposal.actions,first.actions);
  assert.deepEqual(s.proposal.test,check);
  assert.equal(x.commits,0);
  x.h.stop(s);
});

test("wrong action shape: keep original test and reject full replies that change it",async()=>{
  const target={...first,test:{steps:[{keys:[],frames:1}],expect:{objectAt:{id:2,p:[3,0.5,0],tolerance:.01}}}};
  const broken={...target,actions:[{op:"set",id:2,position:[3,.5,0]}]};
  const actions=[{op:"set",id:2,p:[3,.5,0]}];
  for(const [reply,phase] of [
    [{actions},"review"],
    [{...target,actions},"review"],
    [{...target,actions,test:{...target.test,expect:{objectAt:{id:2,p:[0,.5,0],tolerance:2}}}},"failed"],
    [{...target,actions,stages:[]},"failed"],
  ]){
    const x=mock((_cfg,_kind,input)=>input.rejectedPlan?reply:broken);
    x.h.start({...cfg,autoApply:true});
    const s=await at(x.h,phase);
    assert.equal(x.calls[1][2].correction.replace,"actions");
    assert.deepEqual(x.calls[1][2].correction.fixedTest,target.test);
    assert.equal(x.commits,0);
    if(phase==="review"){assert.deepEqual(s.proposal.test,target.test);x.h.stop(s);}
  }
});

test("partial corrections cannot be used to replace retained edits or skip normal validation",async()=>{
  const bad={...first,test:{steps:[{keys:["Right"],frames:2}],expect:{result:"win"}}};
  for(const reply of [
    {...first,actions:[{op:"set",id:2,name:"Unexpected"}]},
    {test:{steps:[{keys:[],frames:500}],expect:{result:"win"}}},
    {test:{steps:[{keys:[],frames:2}],expect:{result:"running"}}},
  ]){
    const x=mock((_cfg,_kind,input)=>input.rejectedPlan?reply:bad);
    x.h.start({...cfg,autoApply:true});
    const f=await at(x.h,"failed");
    assert.equal(x.commits,0); assert.ok(f.usage.calls<=3);
  }
  for(const raw of [
    {...bad,meta:1},
    {message:"ambiguous",actions:[{op:"??"}],test:{}},
    {proposal:bad},
  ]){
    const x=mock((_cfg,_kind,input)=>input.rejectedPlan?first:raw);
    x.h.start(cfg);
    const s=await at(x.h,"review");assert.equal(x.calls[1][2].correction,undefined);x.h.stop(s);
  }
});


test("fixing one test field cannot weaken terminal checkpoints, omit goals or change valid coordinates", async () => {
  const move={p:[2,0.5,0],tolerance:.1};
  const expect={result:"win",minScore:2,objectAt:{name:"Key",...move}};
  const test={steps:[{keys:["KeyD"],frames:45,expect:{result:"win"}}],expect};
  const orig={...first,test:{...test,expect:{...expect,objectAt:{name:"Key",p:move.p,tolerance:"near"}}}};
  for (const [retry,phase] of [
    [test,"review"], [{...test,expect:{...expect,result:"lose"}},"failed"],
    [{...test,expect:{result:"win",minScore:1}},"failed"],
    [{...test,expect:{result:"win",minScore:2}},"failed"],
    [{...test,expect:{...expect,objectAt:{...expect.objectAt,name:"Other"}}},"failed"],
    [{...test,steps:[{keys:[],frames:1}]},"failed"],
  ]) {
    const x=mock((_cfg,_kind,input)=>input.rejectedPlan?{test:retry}:orig);
    x.h.start({...cfg,autoApply:true});const s=await at(x.h,phase);
    assert.deepEqual(x.calls[1][2].correction.preserve.expect,{...expect,objectAt:{...expect.objectAt,tolerance:null}});
    assert.equal(x.commits,0);
    if(phase==="review") x.h.stop(s);
  }
});


test("correcting a final result cannot silently change waypoint speed that defaulted to walking", async () => {
  const waypoint={moveTo:{p:[2,0.5,0],tolerance:.1},frames:45};
  const broken={...first,test:{steps:[waypoint],expect:{result:"victory"}}};
  const x=mock((_cfg,_kind,input)=>!input.rejectedPlan?broken:
    {test:{steps:[{...waypoint,moveTo:{...waypoint.moveTo,run:true}}],expect:{result:"win"}}});
  x.h.start({...cfg,autoApply:true});
  const f=await at(x.h,"failed");assert.equal(f.committed,false);assert.equal(x.commits,0);
});
