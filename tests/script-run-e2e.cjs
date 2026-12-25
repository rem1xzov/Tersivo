// Fixed local provider over real HTTP, native scene, QuickJS and real production host loop.
// This is a workflow acceptance test, not a DeepSeek benchmark.
const { strict: assert } = require("node:assert");
const http = require("node:http");
module.exports = async function checkScriptRun(call) {
  const prior = await call("state"),
    src = 'if (keys.includes("KeyE")) self.p[0] = 4;';
  const target = "Echo marker",
    fixed = {
      steps: [
        { keys: [], frames: 1 },
        { keys: ["KeyE"], frames: 1 },
      ],
      expect: { objectAt: { name: target, p: [4, 0.5, 0], tolerance: 0.01 } },
    };
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let b = "";
    for await (const s of req) b += s;
    const input = JSON.parse(JSON.parse(b).messages.at(-1).content);
    requests.push(input);
    let response =
      requests.length === 1
        ? {
            message: "Make the marker move.",
            actions: [
              {
                op: "create",
                kind: "Sphere",
                name: target,
                script: "self.p[0] = ;",
              },
            ],
            test: fixed,
          }
        : {
            message: "Fix the movement body.",
            actions: [
              { op: "set", id: input.authoredScripts?.[0]?.id, script: src },
            ],
          };
    res.end(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(response) } }],
      }),
    );
  });
  await new Promise((ok, no) => {
    server.once("error", no);
    server.listen(0, "127.0.0.1", ok);
  });
  async function until(want) {
    const limit = Date.now() + 10000;
    while (Date.now() < limit) {
      const s = await call("autoStatus");
      if (s.phase === want) return s;
      if (["failed", "done", "stopped"].includes(s.phase))
        assert.fail(JSON.stringify(s));
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail("timeout: " + want);
  }
  try {
    const started = await call("autoPlan", {
      format: "Chat",
      url: `http://127.0.0.1:${server.address().port}/test`,
      model: "local-qa",
      prompt: "Move Echo marker on E, then prove it.",
      scriptAuthoring: true,
      autoApply: true,
    });
    const p = await until("review");
    assert.equal(requests.length, 1);
    assert.deepEqual((await call("state")).objects, prior.objects);
    await call("autoApprove", { id: started.id, revision: p.revision });
    const done = await until("done");
    assert.equal(done.committed, true);
    assert.equal(requests.length, 2);
    assert.deepEqual(requests[1].test, fixed);
    assert.equal(requests[1].scriptAuthoring, true);
    assert.equal(requests[1].report.diagnostic.code, "script_compile");
    assert.equal(
      requests[1].report.diagnostic.objectId,
      requests[1].authoredScripts[0].id,
    );
    assert.equal(requests[1].report.passed, false);
    assert.equal(done.report.complete, true);
    assert.equal(done.report.frames, 2);
    assert.deepEqual(done.report.observed.objectAt.p, [4, 0.5, 0]);
    assert.equal(done.report.checks.objectAt, true);
    const row = (await call("state")).objects.find((o) => o.name === target);
    assert.equal(row.script, src);
    assert.deepEqual(row.p, [0, 0.5, 0]);
    await call("undo");
    assert.deepEqual((await call("state")).objects, prior.objects);
    console.log(
      "PASS: real TypeScript compile diagnostic -> scoped script repair -> fixed input/object assertion -> one-step Undo. Local provider fixture; real native WASM and QuickJS.",
    );
  } finally {
    server.closeAllConnections();
    await new Promise((ok) => server.close(ok));
  }
};
