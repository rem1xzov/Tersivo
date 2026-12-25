// Real host/provider wire + native copy + physics + Undo. Fixture responses are not an LLM.
const assert = require("node:assert/strict"),
  http = require("node:http");
module.exports = async function stagedRun(call) {
  const before = await call("state"),
    player = before.objects.find((o) => o.kind === "Cube");
  const checkpoint = {
    steps: [{ keys: [], frames: 1 }],
    expect: {
      objectAt: { name: "Quest beacon", p: [1.65, 0.55, 0], tolerance: 0.01 },
    },
  };
  const final = {
    steps: [{ keys: ["KeyD"], frames: 60 }],
    expect: { result: "win", minScore: 1 },
  };
  const stagePlan = {
    message: "Build a beacon challenge.",
    stages: [
      {
        label: "Set up player and beacon",
        actions: [
          { op: "set", id: player.id, role: "Player", p: [0, 0.65, 0] },
          {
            op: "create",
            kind: "Sphere",
            name: "Quest beacon",
            role: "Pickup",
            p: [7, 0.55, 0],
            s: [0.4, 0.4, 0.4],
          },
        ],
        test: checkpoint,
      },
      {
        label: "Decorate route",
        actions: [
          { op: "place", key: "oak", name: "Path oak", p: [-3, 0, -3] },
        ],
      },
    ],
    test: final,
  };
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const s of req) body += s;
    const wire = JSON.parse(body),
      input = JSON.parse(wire.messages.at(-1).content);
    requests.push({ input, bytes: Buffer.byteLength(body) });
    // First reply deliberately malformed; repaired preflight spends same bounded request allowance.
    const value =
      requests.length === 1
        ? "{not valid json"
        : requests.length === 2
          ? JSON.stringify(stagePlan)
          : JSON.stringify({
              message: "Move the beacon into range.",
              actions: [
                {
                  op: "set",
                  id: input.scene.objects.find((o) => o.name === "Quest beacon")
                    .id,
                  p: [1.65, 0.55, 0],
                },
              ],
            });
    res.end(JSON.stringify({ choices: [{ message: { content: value } }] }));
  });
  await new Promise((ok, no) => {
    server.once("error", no);
    server.listen(0, "127.0.0.1", ok);
  });
  async function until(want) {
    const limit = Date.now() + 15000;
    while (Date.now() < limit) {
      const s = await call("autoStatus");
      if (s.phase === want) return s;
      if (["done", "failed", "stopped"].includes(s.phase))
        assert.fail(JSON.stringify(s));
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail("Timeout: " + want);
  }
  try {
    const started = await call("autoPlan", {
      format: "Chat",
      url: `http://127.0.0.1:${server.address().port}/staged`,
      model: "staged-fixture",
      prompt: "Build a two-stage beacon game with a checkpoint and a win test.",
    });
    const review = await until("review");
    assert.equal(review.usage.calls, 2);
    assert.equal(requests[1].input.rejectedPlan.code, "invalid_json");
    assert.equal(review.proposal.stages.length, 2);
    assert.equal(review.proposal.stages[1].actions[0].kind, "Model");
    assert.deepEqual((await call("state")).objects, before.objects);
    await call("autoApprove", { id: started.id, revision: review.revision });
    const done = await until("done");
    assert.equal(done.usage.calls, 3);
    assert.equal(done.actionsUsed, 4);
    assert.deepEqual(requests[2].input.test, checkpoint);
    assert.equal(requests[2].input.report.passed, false);
    assert.equal(
      requests[2].input.scene.objects.some((o) => o.name === "Path oak"),
      false,
    );
    assert.equal(done.report.result, "win");
    assert.equal(done.report.passed, true);
    assert.equal(
      done.events.filter((e) => e.detail === "Checkpoint test passed.").length,
      2,
    );
    assert(
      (await call("state")).objects.some(
        (o) => o.name === "Path oak" && o.kind === "Model",
      ),
    );
    await call("undo");
    assert.deepEqual((await call("state")).objects, before.objects);
    console.log(
      "PASS staged authoring: malformed response corrected, actual checkpoint failed/repaired, catalog model created, checkpoint regression/final win passed and one Undo. HTTP fixture, native WASM/physics.",
    );
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
};
