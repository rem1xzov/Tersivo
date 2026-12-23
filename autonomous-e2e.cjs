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
  const server = http.createServer(async (req, res) => {
    let text = "";
    for await (const c of req) text += c;
    const body = JSON.parse(text),
      input = JSON.parse(body.messages.at(-1).content);
    reqs.push(input);
    let value = first;
    if (reqs.length > 1) {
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
  } finally {
    await new Promise((r) => server.close(r));
  }
};
exports.inEditor = async (page) =>
  exports.scenario((op, a) =>
    page.evaluate(([op, a]) => window.call(op, a), [op, a]),
  );
