// Native editor handler + real world physics/navigation/quest runtime; provider is a deterministic fixture.
const assert = require("node:assert/strict");
const http = require("node:http");
module.exports = async function worldStage(call) {
  const before = await call("state"),
    player = before.objects.find((o) => o.kind === "Cube"),
    floor = before.objects.find((o) => o.kind === "Floor");
  const checkpoint = {
    steps: [{ keys: [], frames: 1 }],
    expect: {
      objectAt: { name: "Terrain · temperate", p: [0, 0, 0], tolerance: 0.01 },
    },
  };
  const final = {
    steps: [
      { keys: [], frames: 1 },
      { keys: ["KeyE"], frames: 1 },
      { keys: [], frames: 1 },
      { keys: ["KeyE"], frames: 1 },
    ],
    expect: {
      completedQuest: "deliver",
      result: "win",
      hp: { min: 5 },
      event: "questComplete",
    },
  };
  const plan = {
    message: "Create a small village encounter.",
    stages: [
      {
        label: "World",
        actions: [
          { op: "set", id: floor.id, p: [0, -2, 0] },
          {
            op: "world",
            seed: 42,
            size: 24,
            biome: "temperate",
            relief: 1.5,
            water: true,
            roads: true,
            trees: 3,
            buildings: 1,
          },
        ],
        test: checkpoint,
      },
      {
        label: "NPC quest",
        actions: [
          {
            op: "set",
            id: player.id,
            role: "Player",
            p: [0, 0.65, 0],
            rpg: { type: "player", maxHp: 5 },
          },
          {
            op: "create",
            kind: "Sphere",
            name: "gem",
            p: [0, 0.55, 0],
            s: [0.3, 0.3, 0.3],
            rpg: { type: "item", key: "Gem", amount: 1, radius: 1 },
          },
          {
            op: "create",
            kind: "Cube",
            name: "Quest",
            p: [0.8, 0.65, 0],
            rpg: {
              type: "quest",
              key: "Gem",
              amount: 1,
              radius: 2,
              title: "Deliver gem",
              chain: { id: "deliver", finish: true },
              dialogue: ["Thanks!"],
            },
          },
        ],
      },
    ],
    test: final,
  };
  const calls = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    calls.push(JSON.parse(JSON.parse(body).messages.at(-1).content));
    res.end(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify(plan) } }],
      }),
    );
  });
  await new Promise((ok, no) => {
    server.once("error", no);
    server.listen(0, "127.0.0.1", ok);
  });
  async function until(want) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const s = await call("autoStatus");
      if (s.phase === want) return s;
      if (["done", "failed", "stopped"].includes(s.phase))
        assert.fail(JSON.stringify(s));
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail("Timeout " + want);
  }
  try {
    const started = await call("autoPlan", {
      format: "Chat",
      url: `http://127.0.0.1:${server.address().port}/test`,
      model: "local-world-fixture",
      prompt: "Build a playable village with a gem delivery quest",
    });
    const review = await until("review");
    assert(review.proposal.stages[0].actions.some((a) => a.terrain));
    assert(
      review.proposal.stages[0].actions.some(
        (a) => a.kind === "Model" && a.body === "Static",
      ),
    );
    assert.deepEqual((await call("state")).objects, before.objects);
    await call("autoApprove", { id: started.id, revision: review.revision });
    const done = await until("done");
    assert(done.committed);
    assert.equal(done.report.checks.completedQuest, true);
    assert.equal(done.report.checks.event, true);
    assert.equal(done.report.result, "win");
    assert.equal(calls.length, 1);
    assert.equal(done.actionsUsed, 9);
    assert.equal(
      done.events.filter((e) => e.detail === "Checkpoint test passed.").length,
      2,
    );
    const live = await call("state"),
      q = live.objects.find((o) => o.name === "Quest");
    assert(q);
    if (live.revision !== undefined) {
      const pending = await call("playtest", {
        steps: [{ keys: ["KeyE"], frames: 1 }],
        expect: { dialogue: { id: q.id, index: 0 } },
      });
      assert.equal(pending.passed, true, JSON.stringify(pending));
    }
    await call("undo");
    assert.deepEqual((await call("state")).objects, before.objects);
    const state = await call("state");
    if (state.revision !== undefined) {
      const preview = await call("playtest", {
        preview: { revision: state.revision, stages: plan.stages },
        ...final,
      });
      assert.equal(preview.passed, true, JSON.stringify(preview));
      assert.equal(preview.stages[1].regression, true);
      assert.deepEqual((await call("state")).objects, before.objects);
    }
    console.log(
      "PASS integrated autonomous world/quest fixture: nine exact expanded edits, fixed terrain checkpoint and final quest win; dialogue check; MCP scratch preview; one Undo.",
    );
  } finally {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
};
