// A deterministic model PROVIDER FIXTURE, not an LLM benchmark. The editor/transport, game
// simulation/physics and undo log used by this test are real. Use only a disposable starter scene.
const http = require("node:http"),
  assert = require("node:assert/strict");
exports.scenario = async function (call) {
  const reqs = [],
    initial = await call("state");
  assert.equal(initial.count, 4);
  const player = initial.objects.find((o) => o.kind === "Cube");
  const first = {
    message: "Walk right and collect the gold beacon.",
    actions: [
      { op: "set", id: player.id, role: "Player", p: [0, 0.65, 0] },
      {
        op: "create",
        kind: "Sphere",
        name: "QA beacon",
        role: "Pickup",
        p: [7, 0.55, 0],
        s: [0.4, 0.4, 0.4],
      },
    ],
    test: {
      steps: [{ keys: ["KeyD"], frames: 60 }],
      expect: { minScore: 1, result: "win" },
    },
  };
  const gate = {
    message:"Walk right through the gate.",
    actions:[first.actions[0],{op:"create",kind:"Cube",name:"Gate",
      p:[3,0.75,0], trigger:{when:"enter",radius:1.4,finish:"win"}}],
    test:{steps:first.test.steps,expect:{result:"win"}},
  };
  const fork = {
    message:"Independent outcomes.",
    actions:[first.actions[0],{...first.actions[1],p:[-1.65,.55,0]},{op:"create",kind:"Cube",name:"Branch trap",p:[1.65,.55,0],s:[.4,.4,.4],role:"Hazard"}],
    tests:[
      {label:"Idle safety",steps:[{keys:[],frames:60}],expect:{result:"running"}},
      {label:"Left wins",steps:[{keys:["KeyA"],frames:60}],expect:{result:"win",minScore:1}},
      {label:"Right loses",steps:[{keys:["KeyD"],frames:60}],expect:{result:"lose"}},
    ],
  };
  const server = http.createServer(async (req, res) => {
    let text = "";
    for await (const c of req) text += c;
    const body = JSON.parse(text),
      input = JSON.parse(body.messages.at(-1).content);
    reqs.push(input);
    let value = first;
    if(reqs.length===16) {
      value={message:"Move the existing starter cube.",actions:[{op:"set",id:player.id,p:[2,.5,-1]}],
        test:{steps:[{frames:1}],expect:{playerAt:{p:[2,.5,-1],tolerance:.01}}}};
    } else if(reqs.length===15) {
      value={...first,actions:[first.actions[0],{...first.actions[1],p:[-2,0.5,0]}],
        test:{steps:[{keys:[],frames:30,expect:{result:"running"}},{moveTo:{p:[-2,0.5,0],tolerance:0.5},frames:60,expect:{result:"win",minScore:1}}],expect:{result:"win",minScore:1}}};
    } else if (reqs.length >= 13) {
      // A wrong third scenario must leave the entire editor scene untouched.
      if(reqs.length===13)value=fork;
      else if(reqs.length===14)value={...fork,tests:[...fork.tests.slice(0,2),{...fork.tests[2],expect:{result:"win"}}]};
      else value={message:"No change",actions:[{op:"set",id:player.id,p:[0,.65,0]}]};
    } else if (reqs.length >= 11) {
      // Only a corrected test comes back; no scene edits are echoed.
      value = reqs.length === 11
        ? {...first,actions:[first.actions[0],{...first.actions[1],p:[1.65,0.55,0]}],
            test:{...first.test,expect:{...first.test.expect,result:"victory"}}}
        : {test:first.test};
    } else if (reqs.length >= 9) {
      const expect={result:"win",minScore:1};
      const steps=[{keys:[],frames:30,expect:{result:"running"}}];
      if(reqs.length===9) steps.push({keys:["KeyA"],frames:30,expect},{keys:[],frames:30,expect});
      else steps.push({moveTo:{p:[-2,0.5,0],tolerance:0.5},frames:60,expect});
      value={...first,actions:[first.actions[0],{...first.actions[1],p:[-2,0.5,0]}],test:{steps,expect}};
    } else if (reqs.length >= 5) {
      const pickup={...first.actions[1],p:[2,0.75,0]};
      if(reqs.length===5) pickup.trigger={when:"enter",radius:1,finish:"win"};
      const steps=reqs.length===7?[{keys:["KeyW"],frames:40},{keys:["KeyD"],frames:50}]:first.test.steps;
      value={...first,actions:[first.actions[0],pickup],test:{steps,expect:{result:"win"}}};
    } else if (reqs.length >= 3) {
      value = reqs.length === 3 ? {...gate,actions:gate.actions.slice(1)} : gate;
    } else if (reqs.length > 1) {
      const obj = input.scene.objects.find((o) => o.name === "QA beacon");
      value = {
        message: "Bring the beacon within one second’s walk.",
        actions: [{ op: "set", id: obj?.id || 999, p: [1.65, 0.55, 0] }],
      };
    }
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(value) } }],
        usage: { prompt_tokens: 120, completion_tokens: 50 },
      }),
    );
  });
  await new Promise((ok, no) => {
    server.once("error", no);
    server.listen(0, "127.0.0.1", ok);
  });
  const cfg = {
    url: "http://127.0.0.1:" + server.address().port + "/v1/chat/completions",
    format: "Chat",
    model: "deterministic-qa-fixture",
    prompt: "Build a gold-beacon game won by walking right within one second.",
  };
  async function wait(phase) {
    const until = Date.now() + 15000;
    while (Date.now() < until) {
      const s = await call("autoStatus");
      if (s.phase === phase) return s;
      if (s.error || ["stopped", "failed", "done"].includes(s.phase))
        assert.fail(JSON.stringify(s));
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail("Timeout waiting for " + phase);
  }
  try {
    const start = await call("autoPlan", cfg);
    assert(start.id, JSON.stringify(start));
    const proposal = await wait("review");
    assert.equal(reqs.length, 1);
    assert.deepEqual((await call("state")).objects, initial.objects);
    assert.deepEqual(proposal.proposal.test, first.test);
    const a = await call("autoApprove", {
      id: start.id,
      revision: start.revision,
    });
    assert(!a.error, JSON.stringify(a));
    const done = await wait("done");
    assert.equal(reqs.length, 2);
    assert.equal(done.committed, true);
    assert.equal(done.history[0].report.result, "running");
    assert.equal(done.history[1].report.result, "win");
    assert.equal(done.report.passed, true);
    assert.equal(done.report.score, 1);
    assert.deepEqual(reqs[1].test, first.test);
    assert.equal(done.actionsUsed, 3);
    assert.equal(done.usage.outputTokens, 100);
    assert.equal(done.usage.reportedCalls, 2);
    assert(
      (await call("state")).objects.some(
        (o) => o.name === "QA beacon" && Math.abs(o.p[0] - 1.65) < 0.001,
      ),
    );
    await call("undo");
    assert.deepEqual((await call("state")).objects, initial.objects);
    console.log(
      "PASS autonomous fixture: approved once, failed original playtest, bounded provider repair, same test won, one Undo restored the original starter scene.",
    );
    const next = await call("autoPlan",{...cfg,autoApply:true,prompt:"Use the cube as player and win by walking right through a gate."});
    const corrected = await wait("review");
    assert.equal(reqs.length,4);
    assert.equal(reqs[3].rejectedPlan.code,"missing_player");
    assert.deepEqual(reqs[3].fixedTests.final,gate.test);
    assert.deepEqual(corrected.proposal.test,gate.test);
    assert.deepEqual((await call("state")).objects,initial.objects);
    await call("autoApprove",{id:next.id,revision:next.revision});
    assert.equal((await wait("done")).report.result,"win");
    assert.equal(reqs.length,4);
    await call("undo");
    assert.deepEqual((await call("state")).objects,initial.objects);
    console.log("PASS missing Player: Auto paused for Review, fixed gate test won and Undo restored starter.");
    for(const [index,code] of [[5,"early_finish"],[7,"failed_route"]]){
      const run=await call("autoPlan",{...cfg,autoApply:true});
      const review=await wait("review");
      assert.equal(reqs.length,index+1);
      assert.equal(reqs[index].rejectedPlan.code,code);
      assert.deepEqual((await call("state")).objects,initial.objects);
      await call("autoApprove",{id:run.id,revision:run.revision});
      const result=await wait("done");
      assert.equal(result.report.score,1);
      assert.equal(result.report.result,"win");
      await call("undo");
      assert.deepEqual((await call("state")).objects,initial.objects);
      console.log("PASS reviewed gameplay correction",code);
    }
    for(const waypoint of [false,true]){
      const run=await call("autoPlan",{...cfg,autoApply:waypoint,prompt:waypoint?"Collect the beacon; reach the exact waypoint.":"Collect the beacon on the left after waiting."});
      const review=await wait("review");
      assert.equal(review.proposal.test.steps.length,2);
      assert.deepEqual(review.proposal.test.steps[1].expect,{result:"win",minScore:1});
      await call("autoApprove",{id:run.id,revision:run.revision});
      const result=await wait(waypoint?"failed":"done");
      assert.equal(result.usage.calls,1);
      assert.equal(result.report.score,1);
      if(waypoint){
        assert.equal(result.report.checks["step2.reached"],false);
        assert.equal(result.history[0].validation.code,"terminal_before_waypoint");
        assert.equal(result.committed,false);
      } else await call("undo");
      assert.deepEqual((await call("state")).objects,initial.objects);
    }
    console.log("PASS duplicate terminal checkpoint and strict unreachable waypoint, one request each");
    const correctedRun = await call("autoPlan",{...cfg,autoApply:true});
    const held = await wait("review");
    assert.equal(reqs.length,12);
    assert.deepEqual(reqs[11].correction.preserve.expect,{result:null,minScore:1});
    assert.deepEqual(held.proposal.test,first.test);
    assert.deepEqual((await call("state")).objects, initial.objects);
    await call("autoApprove",{id:correctedRun.id,revision:correctedRun.revision});
    const accepted=await wait("done");
    assert.equal(accepted.usage.calls,2);
    assert.deepEqual([accepted.report.result,accepted.report.score,accepted.committed],["win",1,true]);
    await call("undo");
    assert.deepEqual((await call("state")).objects,initial.objects);
    console.log("PASS section-only HTTP correction: retained pickup edits, fixed score and inputs, real victory and one Undo.");
    for(const positive of [true,false]){
      const run=await call("autoPlan",{...cfg,autoApply:true,prompt:"The game must win walking left, lose walking right, and be safe while idle."});
      if(!positive) {
        const denied=await wait("failed");
        assert.deepEqual(denied.preflight.map(s=>s.result),["running","win","lose"]);
        assert.deepEqual(denied.preflight.map(s=>s.passed),[true,true,false]);
        assert.equal(denied.proposal,null);assert.equal(denied.committed,false);
        assert.equal(denied.usage.calls,1);assert.deepEqual((await call("state")).objects,initial.objects);
        continue;
      }
      const review=await wait("review");
      assert.deepEqual((await call("state")).objects,initial.objects);
      assert.equal(review.proposal.tests.length,3);
      await call("autoApprove",{id:run.id,revision:run.revision});
      const result=await wait(positive?"done":"failed");
      assert.equal(result.report.complete,true);
      assert.equal(result.report.passed,positive);
      assert.deepEqual(result.scenarios.map(s=>s.report.result),["running","win","lose"]);
      assert.equal(result.scenarios[2].report.passed,positive);
      assert.equal(result.committed,positive);
      if(positive)await call("undo");
      assert.deepEqual((await call("state")).objects,initial.objects);
    }
    console.log("PASS independent idle/win/loss on fresh native games, one Undo, incorrect third expectation rejected atomically.");
    for(const [prompt,field] of [
      ["Collect the beacon on the left after waiting.","contact"],
      ["Move the existing starter cube to world coordinates [2,0.5,-1].","position"],
    ]) {
      const proposed = await call("autoPlan",{...cfg,autoApply:true,prompt});
      const reviewed = await wait("review");
      assert.ok(reviewed.proposal.testCorrection,JSON.stringify(reviewed));
      assert.equal(reviewed.usage.calls,1);
      assert.deepEqual((await call("state")).objects, initial.objects);
      if(field==="contact"){
        assert.deepEqual(reviewed.proposal.test.steps[1].keys,["KeyA"]);
        assert.deepEqual(reviewed.proposal.testCorrection.original.steps[1].moveTo.p,[-2,.5,0]);
      }else{
        assert.deepEqual(reviewed.proposal.test.expect.objectAt,{id:player.id,space:"world",p:[2,.5,-1],tolerance:.01});
        assert.deepEqual(reviewed.proposal.testCorrection.original.steps,[{frames:1}]);
      }
      await call("autoApprove",{id:proposed.id,revision:proposed.revision});
      const applied=await wait("done");assert.equal(applied.committed,true);assert.equal(applied.usage.calls,1);
      await call("undo");
      assert.deepEqual((await call("state")).objects,initial.objects);
      console.log("PASS explicit corrected self-test Review, native acceptance and one Undo:",field);
    }


  } finally {
    await new Promise((r) => server.close(r));
  }
};
exports.inEditor = async (page) =>
  exports.scenario((op, a) =>
    page.evaluate(([op, a]) => window.call(op, a), [op, a]),
  );
