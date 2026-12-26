// Called from test.cjs against a disposable test project over the real editor MCP.
// Checks history/rollback, fixed-step playback and an opt-in single retry without paid providers.
const assert = require("node:assert/strict");
const http = require("node:http");
module.exports = async function (page, tool) {
  const snapshot = await tool("state");
  await require("./playtest-route-preview.cjs")(tool);
  const q = await tool("scene_query", { limit: 3 });
  assert.equal(q.revision, snapshot.revision);
  assert(q.objects.length <= 3);
  const candidate={revision:q.revision,actions:[{op:"create",kind:"Group",name:"provisional-marker",script:"self.p[0]=2;"}]};
  const staged=await tool("playtest",{preview:candidate,steps:[{keys:[],frames:1}],expect:{objectAt:{name:"provisional-marker",p:[2,.5,0],tolerance:.01}}});
  assert.equal(staged.preview,true);assert.equal(staged.passed,true,JSON.stringify(staged));assert.equal(staged.edits.length,1);
  assert.deepEqual((await tool("state")).objects,snapshot.objects);assert.equal((await tool("scene_query",{limit:1})).revision,q.revision);
  await assert.rejects(()=>tool("playtest",{preview:{...candidate,revision:q.revision+1},steps:[{keys:[],frames:1}]}),/Scene changed/);
  const stages=[{label:"Marker",actions:candidate.actions,test:{steps:[{keys:[],frames:1}],expect:{objectAt:{name:"provisional-marker",p:[2,.5,0],tolerance:.01}}}},{label:"End",actions:[{op:"create",kind:"Sphere",name:"end-marker",p:[3,.5,0]}]}], final={steps:[{keys:[],frames:1}],expect:{objectAt:{name:"end-marker",p:[3,.5,0],tolerance:.01}}};
  const multi=await tool("playtest",{preview:{revision:q.revision,stages},...final});assert.equal(multi.passed,true,JSON.stringify(multi));assert.equal(multi.stages.length,2);assert.equal(multi.stages[1].regression,true);
  const impossible=structuredClone(stages);impossible[0].test.expect.objectAt.p=[5,.5,0];
  const failed=await tool("playtest",{preview:{revision:q.revision,stages:impossible},...final});assert.equal(failed.passed,false);assert.equal(failed.edits.length,1);
  assert.deepEqual((await tool("state")).objects,snapshot.objects);
  const created = await tool("apply_batch", {
    revision: q.revision,
    actions: [
      { op: "create", kind: "Group", name: "Harness sample" },
      { op: "create", kind: "Sphere", name: "Harness pickup", role: "Pickup" },
    ],
  });
  assert.equal(created.results.length, 2);
  assert.equal((await tool("state")).count, snapshot.count + 2);
  await assert.rejects(
    () =>
      tool("apply_batch", {
        revision: q.revision,
        actions: [{ op: "delete", id: created.results[0].id }],
      }),
    /Scene changed/,
  );
  const next = await tool("scene_query", { name: "Harness" });
  assert.equal(next.total, 2);
  await assert.rejects(
    () =>
      tool("apply_batch", {
        revision: next.revision,
        actions: [
          { op: "delete", id: created.results[0].id },
          { op: "set", id: 999999, name: "no match" },
        ],
      }),
    /Action 2/,
  );
  assert.deepEqual(await tool("scene_query", { name: "Harness" }), next);
  await tool("undo");
  assert.deepEqual((await tool("state")).objects, snapshot.objects);
  const ipc = (op, a) => page.evaluate(([op, a]) => call(op, a), [op, a]);
  await require("./selection-editor-e2e.cjs")(page, ipc, tool);
  await require("./chat-editor-e2e.cjs")(ipc, tool);
  await require("./deleted-objects.cjs").editorCheck(ipc, tool);
  await require("./auto-editor-e2e.cjs")(ipc, tool);
  await require("./script-run-e2e.cjs")(ipc);
  await require("./staged-run-e2e.cjs")(ipc);
  await require("./world-staged-e2e.cjs")((op,a)=>op==="playtest"?tool(op,a):ipc(op,a));
  await require("./team-editor-e2e.cjs")(ipc, tool);
  for (const optIn of [false, true]) {
    const requests = [];
    const server = http.createServer(async (req, res) => {
      let body = "";
      for await (const data of req) body += data;
      requests.push(JSON.parse(body));
      const data = {
        message: "fixture",
        actions:
          requests.length === 1
            ? [{ op: "set", id: 999999, name: "no match" }]
            : [{ op: "create", kind: "Sphere", name: "Retry fixture" }],
      };
      res.end(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(data) } }],
        }),
      );
    });
    try {
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      const plan = await ipc("ask", {
        url: "http://127.0.0.1:" + server.address().port + "/fixture",
        model: "fixture",
        prompt: "Create a sphere",
        format: "Chat",
        repairOnce: optIn,
      });
      assert.equal(requests.length, optIn ? 2 : 1);
      assert.deepEqual((await tool("state")).objects, snapshot.objects);
      if (optIn) {
        assert(plan.repaired);
        assert(!plan.error);
        assert(
          JSON.parse(
            requests[1].messages.at(-1).content,
          ).fixRejectedPlan.diagnostic.includes("Unknown entity"),
        );
        assert((await ipc("apply")).ok);
        await tool("undo");
      } else assert.match(plan.error, /Unknown entity/);
    } finally {
      server.close();
    }
  }
  await require("./world-mcp-e2e.cjs")(tool);
  console.log(
    "PASS: live MCP batch/undo, stale+invalid rollback, preflight, one opt-in provider retry",
  );
};
