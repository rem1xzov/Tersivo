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
 assert.match(final.error,/retained part|repeated/);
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
    const corrected=path==="test.steps.0.keys" ? {...first,test:{...check,steps:[{keys:["KeyD"],frames:2}]}} : path==="actions.0.trigger" ? {...bad,actions:[{op:"create",kind:"Sphere"}]} : first;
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

const independent=[
  {label:"Idle safety",steps:[{keys:[],frames:60}],expect:{result:"running"}},
  {label:"Left wins",steps:[{keys:["KeyA"],frames:60}],expect:{result:"win",minScore:1}},
  {label:"Right loses",steps:[{keys:["KeyD"],frames:60}],expect:{result:"lose"}},
];
const fixtureSuite={message:"Three checks",actions:first.actions,tests:independent};
test("Independent scenarios require Review, execute all and report each result with one atomic commit",async()=>{
  const results=[];
  const h=mock(()=>fixtureSuite,{test(_,spec){
    // Labels are not part of the strict single-playtest schema.
    assert.equal(spec.label,undefined);
    results.push(spec);
    return {complete:true,passed:true,result:spec.expect.result,checks:{result:true},score:spec.expect.minScore??0};
  }});
  const run=h.h.start({...cfg,autoApply:true});
  const reviewed=await at(h.h,"review");
  assert.deepEqual(reviewed.proposal.tests,independent);
  assert.equal(reviewed.proposal.test,undefined);assert.equal(h.commits,0);
  assert.ok(reviewed.scenarios.every(s=>s.report===null));
  h.h.approve(run);
  const done=await at(h.h,"done");
  assert.equal(done.report.passed,true);assert.equal(done.report.complete,true);assert.equal(h.commits,1);
  assert.equal(done.scenarios.length,3);assert.equal(done.usage.calls,1);
  assert.deepEqual(done.scenarios.map(s=>s.report.result),["running","win","lose"]);
  assert.deepEqual(done.report.checks,{scenario1:true,scenario2:true,scenario3:true});
  assert.deepEqual(results,[...independent,...independent].map(({label,...t})=>t));
  assert.ok(reviewed.preflight.every(s=>s.passed&&s.complete));
  assert.deepEqual(done.history[0].checks.map(c=>c.scenario),[1,2,3]);
});
test("A scenario failure blocks commit and all checks are re-run after repair, including previously green cases",async()=>{
  const seen=[];
  const h=mock((_,kind,input)=>kind==="plan"?fixtureSuite:
    {message:"Scoped repair",actions:[{op:"set",id:3,p:[1,.5,0]}]},
  {test(rows,spec){
    const fixed=rows.some(o=>o.id===3&&o.p[0]===1);
    // Allow original preview to pass, then introduce an execution-time failure at approval.
    const ok=seen.length<independent.length || spec.expect.result==="running" || (fixed?spec.expect.result==="lose":spec.expect.result==="win");
    seen.push([spec.expect.result,fixed]);
    return {complete:true,passed:ok,checks:{result:ok},result:ok?spec.expect.result:"running",score:ok&&spec.expect.result==="win"?1:0};
  }});
  const run=h.h.start(cfg);await at(h.h,"review");h.h.approve(run);
  const done=await at(h.h,"failed");
  assert.equal(h.commits,0);assert.equal(done.committed,false);
  assert.equal(done.report.passed,false);
  assert.equal(done.scenarios[1].report.passed,false);assert.equal(done.scenarios[2].report,null);
  assert.deepEqual(h.calls[1][2].finalTests,independent);
  assert.deepEqual(h.calls[1][2].scenario,{index:3,label:"Right loses"});
  assert.ok(seen.some(([result,fixed])=>fixed&&result==="win"));
});
test("Scenario suite is fixed after validation, including stage checkpoints, labels and negative checks",async()=>{
  const bad={...fixtureSuite,actions:[{op:"set",id:99,p:[1,.5,0]}]};
  for(const candidate of [{...fixtureSuite,tests:independent.slice(0,2)}, {...fixtureSuite,tests:[...independent.slice(0,2),{...independent[2],expect:{result:"running"}}]}, {...fixtureSuite,test:check,tests:undefined}]){
    const x=mock((_cfg,_kind,input)=>input.rejectedPlan?candidate:bad);
    x.h.start({...cfg,autoApply:true});
    const f=await at(x.h,"failed");assert.equal(f.committed,false);
    assert.deepEqual(x.calls[1][2].fixedTests.scenarios,independent);
  }
  for(const bad of [
    {...fixtureSuite,test:check},
    {...fixtureSuite,tests:independent.slice(0,1)},
    {...fixtureSuite,tests:[...independent,...independent.slice(0,1)]},
    {...fixtureSuite,tests:independent.map(t=>({...t,label:"duplicate"}))},
    {...fixtureSuite,tests:independent.map(t=>({...t,expect:{result:"running"}}))},
    {...fixtureSuite,tests:independent.map(t=>({...t,expect:undefined}))},
    {...fixtureSuite,tests:independent.map(t=>({...t,steps:[{keys:["KeyA"],frames:100}]}))},
    {message:"combined overflow",stages:[{label:"A",actions:first.actions,test:{...check,steps:[{keys:["KeyD"],frames:61}]}},{label:"B",actions:[{op:"create",kind:"Group"}]}],tests:independent},
  ]){
    const x=mock(()=>bad);
    x.h.start({...cfg,autoApply:true});
    const f=await at(x.h,"failed");assert.equal(f.committed,false);assert.equal(x.commits,0);
  }
});
test("Staged plan re-runs both checkpoint and final test suite after final repair",async()=>{
  const goal={...check,expect:{objectAt:{name:"Key",p:[6,.5,0],tolerance:.1}}};
  const proposal={message:"stages",stages:[{label:"Seed",actions:first.actions,test:goal},{label:"Color",actions:[{op:"set",id:2,color:"#ff0000"}]}],tests:independent};
  const observations=[];
  const h=mock((_cfg,kind)=>kind==="plan"?proposal:fix,{test(rows,spec){
    const changed=rows.find(o=>o.id===3)?.p[0]===1;
    const final=spec.expect.result!==undefined;
    observations.push([final?spec.expect.result:"checkpoint",changed]);
    const ok=observations.length<=independent.length+2||(!final?!changed:spec.expect.result!=="lose"||changed);
    return {complete:true,passed:ok,checks:{ok},result:spec.expect.result,score:spec.expect.minScore??0};
  }});
  const run=h.h.start(cfg);await at(h.h,"review");h.h.approve(run);
  const done=await at(h.h,"failed");assert.equal(done.committed,false);
  assert.ok(observations.some(([name,changed])=>name==="checkpoint"&&changed));
  assert.equal(done.report.passed,false);assert.ok(done.scenarios.every(s=>s.report===null));
});

test("A malformed edit or over-budget candidate may not silently discard a valid scenario suite",async()=>{
  for(const broken of [
    {...fixtureSuite,actions:[{op:"set",id:2,position:[1,.5,0]}]},
    {...fixtureSuite,tests:independent.map(t=>({...t,steps:[{keys:[],frames:120}]}))},
  ]){
    const x=mock((_cfg,_kind,input)=>input.rejectedPlan?first:broken);
    x.h.start({...cfg,autoApply:true});
    const result=await at(x.h,"failed");assert.equal(result.committed,false);
    assert.deepEqual(x.calls[1][2].fixedTests.scenarios,broken.tests);
  }
  const broken={...fixtureSuite,actions:[{op:"set",id:2,position:[1,.5,0]}]};
  const x=mock((_cfg,_kind,input)=>input.rejectedPlan?fixtureSuite:broken,{test:(_rows,spec)=>({complete:true,passed:true,result:spec.expect?.result,score:1,checks:{result:true}})});
  x.h.start({...cfg,autoApply:true});
  const result=await at(x.h,"review");
  assert.deepEqual(result.proposal.tests,independent);x.h.stop(result);
});

test("Pinned suite uses canonical terminal-folded tests after a later structural retry",async()=>{
  const terminal={result:"win",minScore:1};
  const source=structuredClone(fixtureSuite);
  source.tests[1]={label:"Repeated idle",steps:[{keys:["KeyA"],frames:10,expect:terminal},{keys:[],frames:10,expect:terminal}],expect:terminal};
  const invalid={...source,actions:[{op:"set",id:99,p:[1,.5,0]}]};
  const x=mock((_cfg,_kind,input)=>input.rejectedPlan?{...source,tests:input.fixedTests.scenarios}:invalid,{test:(_rows,spec)=>({complete:true,passed:true,result:spec.expect?.result,score:1,checks:{result:true}})});
  x.h.start({...cfg,autoApply:true});
  const result=await at(x.h,"review");
  assert.equal(x.calls[1][2].correction.retainedScenarios,true);
  assert.equal(result.proposal.tests[1].steps.length,1);x.h.stop(result);
});

test("static position observer correction retains exact edit, discloses original and requires Review",async()=>{
  for(const field of ["playerAt","objectAt"]){
    const target={p:[2,.5,-1],tolerance:.01};
    const original={message:"Move marker",actions:[{op:"set",id:2,p:target.p}],
      test:{steps:[{frames:1}],expect:{[field]:{...target,...(field==="objectAt"?{id:2}:{})}}}};
    const checks=[];
    const x=mock(()=>original,{test(rows,spec){
      checks.push(spec);
      const q=spec.expect.objectAt;
      const pass=q?.id===2 && q.tolerance===target.tolerance && rows.some(o=>o.id===q.id && o.p.join(",")===q.p.join(","));
      return {passed:pass,complete:true,checks:{objectAt:pass}};
    }});
    const run=x.h.start({...cfg,prompt:"Move cube",autoApply:true});
    const review=await at(x.h,"review");
    assert.equal(x.calls.length,1);assert.equal(x.commits,0);
    assert.deepEqual(review.proposal.testCorrection.original,original.test);
    assert.deepEqual(review.proposal.actions,original.actions);
    assert.deepEqual(review.proposal.test.steps,[{keys:[],frames:1}]);
    assert.deepEqual(review.proposal.test.expect.objectAt,{id:2,p:target.p,tolerance:target.tolerance,...(field==="playerAt"?{space:"world"}:{})});
    assert.equal(checks.length,1);
    x.h.approve(run);
    assert.equal((await at(x.h,"done")).committed,true);
    assert.equal(checks.length,2);
  }
});

test("contact test correction only offers a replayed directional key under explicit Review",async()=>{
  const terminal={result:"win",minScore:1};
  const pickup={...first.actions[1],p:[-3,.5,0],s:[.8,.8,.8]};
  const player={...first.actions[0],s:[1,1,1]};
  const testSpec={steps:[{keys:[],frames:30,expect:{result:"running"}},{moveTo:{p:pickup.p,tolerance:.8},frames:70,expect:terminal}],expect:terminal};
  for(const [request,otherFailure,expectCorrection] of [
    ["Collect the pickup",false,true],
    ["Collect the pickup, then arrive at exact coordinates",false,false],
    ["Collect the pickup",true,false],
  ]){
    const x=mock(()=>({...first,actions:[player,pickup],test:testSpec}),{test(_rows,spec){
      const route=spec.steps[1].moveTo;
      const correction=!route && spec.steps[1].keys.join(",")==="KeyA";
      if(correction)return {complete:true,passed:true,result:"win",score:1,checks:{result:true,minScore:true}};
      return {complete:true,passed:false,result:"win",score:1,checks:{"step1.result":true,"step2.reached":false,result:true,minScore:!otherFailure},trace:[
        {step:1,player:[0,.5,0]},{step:2,route:{status:"game_ended"},player:[-2.133,.5,0]}
      ],testIssue:{code:"terminal_before_waypoint",step:2,message:"The expected ending occurred before the waypoint."}};
    }});
    const run=x.h.start({...cfg,prompt:request,autoApply:true});
    const review=await at(x.h,"review");
    assert.equal(x.commits,0);
    assert.deepEqual(review.proposal.actions,[player,pickup]);
    assert.equal(!!review.proposal.testCorrection,expectCorrection);
    if(expectCorrection){
      assert.deepEqual(review.proposal.testCorrection.original,testSpec);
      assert.deepEqual(review.proposal.test.steps[1],{keys:["KeyA"],frames:70,expect:terminal});
      assert.deepEqual(review.proposal.test.expect,terminal);
      x.h.approve(run);assert.equal((await at(x.h,"done")).committed,true);
    }else{
      assert.deepEqual(review.proposal.test,testSpec);x.h.stop(run);
    }
  }
});

test("action corrections move rejected fields into the schema without replacing valid geometry or identifiers",async()=>{
  const p={message:"Play the two checkpoint route",actions:[
    {op:"set",id:2,role:"Player"},
    {op:"create",kind:"Cube",name:"Stamp",p:[2,.5,0],trigger:{when:"enter",radius:1},set:"stamp"},
    {op:"create",kind:"Cube",name:"Finish",p:[4,.5,-3],trigger:{when:"enter",radius:1},requires:"stamp",finish:"win"},
  ],test:check};
  const corrected=structuredClone(p.actions);
  corrected[1].trigger.set="stamp";delete corrected[1].set;
  corrected[2].trigger.require="stamp";corrected[2].trigger.finish="win";delete corrected[2].requires;delete corrected[2].finish;
  for(const [alter,works] of [
    [a=>a,true],[a=>{a[2].p=[0,.5,-3];return a},false],
    [a=>{a[1].trigger.set="other";return a},false],
    [a=>{a[2].s=[99,99,99];return a},false],
    [a=>{a[0].id=9;return a},false],
    [a=>a.slice(1),false]
  ]){
    const x=mock((_cfg,_kind,input)=>input.rejectedPlan?{actions:alter(structuredClone(corrected))}:p);
    const run=x.h.start({...cfg,autoApply:true});
    const result=await at(x.h,works?"review":"failed");
    assert.equal(x.commits,0);
    assert.ok(x.calls[1][2].correction.actionFields.length===3);
    if(works){assert.deepEqual(result.proposal.actions,corrected);assert.deepEqual(result.proposal.test,check);x.h.stop(run);}
  }
});

test("ambiguous action correction preserves valid tests and malformed retries never bypass Auto Review",async()=>{
  for(const payload of [{...first,actions:[{op:"change",id:2,role:"Player"}]},{proposal:first}]){
    const x=mock((_cfg,_kind,input)=>input.rejectedPlan?first:payload);
    const run=x.h.start({...cfg,autoApply:true});
    const result=await at(x.h,"review");
    assert.equal(x.commits,0);assert.equal(x.calls.length,2);
    if(payload.actions){assert.deepEqual(x.calls[1][2].correction.fixedTest,first.test);assert.equal(x.calls[1][2].correction.actionFields,undefined);}
    assert.deepEqual(result.proposal.test,first.test);x.h.stop(run);
  }
});

// These are observable transport/engine boundaries, not measured LLM quality.
const queryBase=()=>({revision:0,rows:[{id:2,kind:"Cube",name:"Courier",p:[0,.5,0],r:[0,0,0],s:[1,1,1]}]});
test("read-only lookups deliver observations before the next plan, not extra ordinary repairs",async()=>{
  const answers=[{query:{ids:[2]}},{query:{name:"Nonexistent"}},first,
    {message:"retry",actions:[{op:"set",id:2,name:"outside scope"}]},fix];
  const x=mock((_c,_k,_i)=>answers.shift(),{capture:queryBase});
  x.h.start({...cfg,autoApply:true});
  const done=await at(x.h,"done");
  assert.equal(done.usage.calls,5);assert.equal(done.contextQueriesUsed,2);assert.equal(x.commits,1);
  assert.deepEqual(x.calls.slice(0,3).map(a=>a[2].canQuery),[true,true,false]);
  assert.equal(x.calls[2][2].observations[0].objects[0].id,2);
  assert.equal(x.calls[2][2].observations[1].total,0);
  assert.equal(x.calls[3][2].observations,undefined); // planning is not repair evidence
  assert.deepEqual(x.calls.slice(3).map(c=>c[2].test),[check,check]);
});
test("repeated, mixed or excess read envelopes never stage a scene",async()=>{
  for(const [answers,n] of [
    [[{query:{ids:[2]}},{query:{ids:[2],offset:0}}],2],
    [[{query:{name:"courier"}},{query:{ids:[2]}}],2],
    [[{query:{ids:[2]},actions:first.actions}],1],
    [[{query:{near:4}},{query:{name:"none"}},{query:{ids:[2]}}],3],
    [[{query:{ids:[2]}},{bad:1},{query:{ids:[2]}}],3],
  ]){
    const x=mock(()=>answers.shift(),{capture:queryBase});x.h.start({...cfg,autoApply:true});
    const fail=await at(x.h,"failed");assert.match(fail.error,/query/i);
    assert.equal(x.commits,0);assert.equal(x.calls.length,n);
  }
});
test("in-flight scene-query results are fenced by cancellation and live edits",async()=>{
  for(const changed of [true,false]){
    let finish;
    const x=mock(()=>new Promise(r=>finish=r),{capture:queryBase});
    const run=x.h.start(cfg);
    if(changed)x.edit();else x.h.stop(run);
    finish({query:{ids:[2]}});await timer();
    assert.equal(x.h.status().phase,changed?"failed":"stopped");
    assert.equal(x.calls.length,1);assert.equal(x.commits,0);
  }
});

const gatePlan={
  message:"Stamp then exit", actions:[
    {op:"set",id:2,role:"Player",speed:4},
    {op:"create",kind:"Cube",name:"Stamp",p:[4,.5,0],trigger:{when:"enter",radius:1,set:"stamp"}},
    {op:"create",kind:"Cube",name:"Exit",p:[0,.5,-4],trigger:{when:"enter",radius:1,require:"stamp",finish:"win"}},
  ],test:{steps:[{keys:["KeyD"],frames:60},{keys:["KeyW"],frames:60}],expect:{result:"win"}}
};
function gateReport(rows,options={}){
  const zone=rows.find(o=>o.name==="Exit");const ok=zone?.p[0]===4&&zone?.p[2]===-4;
  return {complete:true,passed:ok,checks:{result:ok},result:ok?"win":"running",flags:["stamp"],
    trace:[{step:1,frame:60,player:[4,.5,0]},{step:2,frame:120,player:[4,.5,-4]}],...options};
}
test("a missed newly authored gated finish allows one position amendment after measured input, explicit Review and a full rerun",async()=>{
  const replies=[gatePlan,structuredClone(gatePlan)];replies[1].actions[2].p=[4,.5,-4];let sims=0;
  const x=mock(()=>replies.shift(),{test(rows){sims++;return gateReport(rows)}});
  const run=x.h.start({...cfg,prompt:"Right then forward to win, not forward first",autoApply:true});
  const s=await at(x.h,"review");
  assert.equal(x.calls[1][2].route.geometry.actionIndex,2);assert.equal(sims,2);
  assert.deepEqual(s.proposal.test,gatePlan.test);
  assert.deepEqual(s.proposal.geometryCorrection,{actionIndex:2,from:[0,.5,-4],to:[4,.5,-4]});assert.equal(x.commits,0);
  x.h.approve(run);assert.equal((await at(x.h,"done")).committed,true);assert.equal(sims,3);
});
test("geometry scope never allows changing the route, gate semantics, another edit or an explicitly fixed position",async()=>{
  for(const [mutate,prompt,report,expectedHint] of [
    [p=>p.test.steps[0].frames=30,"Right then forward",{},true],
    [p=>p.actions[2].trigger.require="other","Right then forward",{},true],
    [p=>p.actions[0].speed=8,"Right then forward",{},true],
    [p=>p.actions[2].p=[1,.5,-4],"Right then forward",{},true],
    [p=>{}, "Put finish at [0,0.5,-4]. Right then forward",{},false],
    [p=>{}, "Right then forward",{flags:[]},false],
  ]){
    const retry=structuredClone(gatePlan);retry.actions[2].p=[4,.5,-4];mutate(retry);
    const x=mock((_c,_k,i)=>i.route?retry:gatePlan,{test:rows=>gateReport(rows,report)});
    x.h.start({...cfg,prompt,autoApply:true});await at(x.h,"failed");
    assert.equal(!!x.calls[1]?.[2].route?.geometry,expectedHint);
    assert.equal(x.commits,0);assert.equal(x.calls.length,expectedHint?2:1);
  }
});
test("evidence-based geometry correction retains intermediate checkpoint assertions and all three directional segments",async()=>{
  const plan=structuredClone(gatePlan);
  plan.test.steps=[{keys:["KeyD"],frames:30},{keys:["KeyD"],frames:30,expect:{flag:"stamp",result:"running"}},{keys:["KeyW"],frames:60}];
  const fixed=structuredClone(plan);fixed.actions[2].p=[4,.5,-4];
  for (const drop of [false,true]) {
    const changed=structuredClone(fixed);if(drop) delete changed.test.steps[1].expect;
    const x=mock((_c,_k,i)=>i.route?changed:plan,{test(rows){
      const o=gateReport(rows);return {...o,checks:{...o.checks,"step2.flag":true,"step2.result":true},trace:[
        {step:1,frame:30,player:[2,.5,0]},{step:2,frame:60,player:[4,.5,0]},{step:3,frame:120,player:[4,.5,-4]}]};
    }});
    const run=x.h.start({...cfg,autoApply:true});
    const s=await at(x.h,drop?"failed":"review");assert.equal(x.commits,0);
    if(!drop){assert.deepEqual(s.proposal.test,plan.test);x.h.stop(run);}
  }
});

test("field-only correction edits a held draft, keeps omitted siblings, requires Review even in Auto",async()=>{
  for (const change of [{value:1},{remove:true}]) {
    const draft={message:"Move the marker",actions:[
      {op:"set",id:2,role:"Player",body:"Dynamic",color:"#6444ab",
       collider3d:{parts:[{shape:"box",size:[1,1,1],offset:[0,-.5,0]}]},
       character3d:{view:"third",distance:4,jumpSpeed:0,runMultiplier:1}},
      {op:"create",kind:"Sphere",p:[1,.5,0],s:[.4,.4,.4],role:"Pickup",color:"#003300"}
    ],test:check};
    const original=structuredClone(draft);
    const x=mock((_c,_k,input)=>input.rejectedPlan?{patch:[{index:0,path:"character3d.jumpSpeed",...change}]}:draft);
    const run=x.h.start({...cfg,autoApply:true});
    const result=await at(x.h,"review");
    const expected=structuredClone(draft.actions);
    if(change.remove) delete expected[0].character3d.jumpSpeed; else expected[0].character3d.jumpSpeed=1;
    assert.deepEqual(result.proposal.actions,expected); assert.deepEqual(result.proposal.test,check);
    assert.deepEqual(draft,original);assert.equal(x.calls.length,2);assert.equal(x.commits,0);
    assert.deepEqual(x.calls[1][2].correction.patchSlots,[{index:0,path:"character3d.jumpSpeed",removable:true}]);
    x.h.approve(run);assert.equal((await at(x.h,"done")).committed,true);assert.equal(x.calls.length,2);
  }
});

test("field patches respect action locks, exact paths, count, array shape, required fields and fixed tests",async()=>{
  const actions=[{op:"set",id:2,role:"Player",character3d:{view:"fourth",jumpSpeed:0},
    collider3d:{parts:[{shape:"box",size:[0,1,1]},{shape:"sphere",size:[1,1,1]}]},p:[0,.5,0],color:"#abcdef"},
    first.actions[1]];
  const draft={message:"Play",actions,test:check}, original=structuredClone(draft);
  const a={index:0,path:"character3d.view",value:"third"},
    b={index:0,path:"character3d.jumpSpeed",value:2}, c={index:0,path:"collider3d.parts.0.size.0",value:1};
  const corrected=structuredClone(actions);
  corrected[0].character3d={view:"third",jumpSpeed:2};corrected[0].collider3d.parts[0].size[0]=1;
  for(const [response,works] of [
    [{patch:[c,b,a]},true],[{actions:corrected},true],
    [{patch:[{...c,path:"collider3d.parts.0.size.1"},b,a]},false],
    [{patch:[{...c,path:"collider3d.parts.constructor"},b,a]},false],
    [{patch:[{...c,path:"__proto__.polluted"},b,a]},false],
    [{patch:[c,b,{index:0,path:a.path,remove:true}]},false],
    [{patch:[{index:0,path:c.path,remove:true},b,a]},false],
    [{patch:[c,b,{...a,index:1}]},false],[{patch:[a,a,c]},false],[{patch:[c,b]},false],
    [{patch:[c,{...b,value:16},a]},false],[{patch:[c,{...b,remove:true},a]},false],
    [{patch:[c,{...b,value:{view:"third"}},a]},false],
    [{patch:[c,b,a],test:check},false],[{patch:[c,b,a],actions:corrected},false],
    [{actions:[{...corrected[0],color:"#ffffff"},corrected[1]]},false],
    [{actions:[{...corrected[0],collider3d:{parts:corrected[0].collider3d.parts.slice(0,1)}},corrected[1]]},false]
  ]){
    const x=mock((_c,_k,input)=>input.rejectedPlan?structuredClone(response):draft);
    const run=x.h.start({...cfg,autoApply:true});
    const r=await at(x.h,works?"review":"failed");
    if(works){assert.deepEqual(r.proposal.actions,corrected);assert.deepEqual(r.proposal.test,check);x.h.stop(run);}
    assert.deepEqual(draft,original);assert.equal(x.commits,0);assert(x.calls.length<=3);
  }
});

test("patch protocol is unavailable for unknown fields, missing required values or valid first turns",async()=>{
  for(const original of [
    {...first,actions:[{op:"set",id:2,role:"Player",character3d:{jumpSpeed:0}}]},
    {...first,actions:[{op:"set",id:2,role:"Player",character3d:{view:"third",jumpSpeed:0,unknown:1}}]},
    {patch:[{index:0,path:"speed",value:8}]}
  ]){
    const patch={patch:[{index:0,path:"character3d.jumpSpeed",value:1}]};
    const x=mock((_c,_k,input)=>input.rejectedPlan?patch:original);
    x.h.start({...cfg,autoApply:true});await at(x.h,"failed");
    assert.equal(x.commits,0);assert.equal(x.calls[1][2].correction?.patchSlots,undefined);
  }
});

test("route amendments cannot fit correct-looking checkpoints to the wrong spawn, speed, duration or user coordinates",async()=>{
  for(const [violation,allowed] of [["none",true],["speed",false],["spawn",false],["duration",false],["pinned",false]]){
    const plan=structuredClone(gatePlan);
    plan.tests=[
      {label:"Turn and win",steps:plan.test.steps,expect:plan.test.expect},
      {label:"Forward only",steps:[{keys:["KeyW"],frames:60}],expect:{result:"running"}}
    ];delete plan.test;
    plan.actions[1].p=[14,.5,0];
    if(violation==="speed")plan.actions[0].speed=8;
    if(violation==="spawn")plan.actions[0].p=[1,.5,0];
    if(violation==="duration")plan.tests[0].steps[0].frames=30;
    const prompt="Walk right for 1 second, then forward for 1 second. Use speed 4."+
      (violation==="pinned"?" Leave the first trigger at x=14.":"");
    let samples=0; const x=mock(()=>plan,{test(rows,spec){
      samples++;
      if(spec.steps.length===1)return {complete:true,passed:true,result:"running",checks:{result:true}};
      const first=rows.find(o=>o.name==="Stamp"),last=rows.find(o=>o.name==="Exit"),
        start=rows.find(o=>o.role==="Player"),
        t=spec.steps[0].frames,d=(start.speed/60)*t+start.p[0],
        stamped=Math.abs(first.p[0]-d)<=first.trigger.radius,
        done=stamped&&Math.abs(last.p[0]-d)<=last.trigger.radius;
      return {complete:true,passed:done,result:done?"win":"running",checks:{result:done},flags:stamped?["stamp"]:[],
        trace:[{step:1,frame:t,player:[d,.5,0],...(stamped?{flags:["stamp"]}:{})},{step:2,frame:t+60,player:[d,.5,-4]}]};
    }});
    const run=x.h.start({...cfg,prompt,autoApply:true});
    const result=await at(x.h,allowed?"review":"failed");
    assert.equal(x.calls.length,1);assert.equal(x.commits,0);assert.equal(samples,allowed?4:2);
    if(allowed){assert.deepEqual(result.proposal.tests,plan.tests);assert.equal(result.proposal.geometryCorrections.length,2);
      assert.equal(result.initialPreflight[0].passed,false);assert.equal(result.preflight[0].passed,true);x.h.stop(run);}
    else assert.equal(result.proposal,null);
  }
});

test("repair malformed actions without restating or weakening independent scenarios", async()=>{
  const broken={...fixtureSuite,actions:[{op:"set",id:2,position:[1,.5,0]}]};
  for(const [reply,expected] of [
    [{actions:fixtureSuite.actions},"review"],
    [{actions:fixtureSuite.actions,tests:independent.slice(1)},"failed"],
    [{actions:fixtureSuite.actions,test:first.test},"failed"],
    [{actions:fixtureSuite.actions,stages:[]},"failed"],
  ]){
    const x=mock((_cfg,_kind,input)=>input.rejectedPlan?reply:broken,
      {test:(_rows,spec)=>({complete:true,passed:true,result:spec.expect?.result,score:1,checks:{result:true}})});
    x.h.start({...cfg,autoApply:true});
    const result=await at(x.h,expected);
    assert.deepEqual(x.calls[1][2].correction,{replace:"actions",retainedScenarios:true});
    assert.deepEqual(x.calls[1][2].fixedTests.scenarios,independent);
    assert.equal(result.committed,false);
    if(expected==="review"){
      assert.deepEqual(result.proposal.tests,independent);
      x.h.stop(result);
    }
  }
});

test("an exact duplicated scenario retains every check and requires review, while a conflict fails",async()=>{
  const {label,...idle}=independent[0];
  for(const test of [idle,{...idle,expect:{result:"running",flag:"mustKeep"}},
      {...idle,steps:[{keys:[],frames:61}]}]){
    const x=mock(()=>({...fixtureSuite,test}),{test:(_rows,spec)=>({complete:true,passed:true,result:spec.expect?.result,score:1,checks:{result:true}})});
    x.h.start({...cfg,autoApply:true});
    const result=await at(x.h,test===idle?"review":"failed");
    assert.equal(result.committed,false);
    if(test===idle){
      assert.deepEqual(result.proposal.tests,independent);
      assert.equal(x.calls.length,1);
      x.h.stop(result);
    }
  }
});
