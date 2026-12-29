// A scripted HTTP provider exercises production state transitions, NOT model quality.
// Compare revisions with one copy of this driver, the pinned native SDK and the same three oracles.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { isDeepStrictEqual: same } = require("node:util");
const { cases } = require("./agent-eval-cases.cjs");
const { load, verdict } = require("./local-agent-eval.cjs");
const scenarios = [
  "success",
  "corrected-schema",
  "repeated-invalid",
  "changed-edit",
];
function fixture(c, mode, call) {
  const { name, ...test } =
    c.play[c.id === "two-outcomes" ? 1 : c.play.length - 1];
  const plan = {
    message: "Fixture proposal.",
    actions: structuredClone(c.reference),
    test: structuredClone(test),
  };
  if (
    mode === "repeated-invalid" ||
    (mode === "corrected-schema" && call === 1)
  ) {
    // Same malformed action on each turn. No fixed width/prompt/output beyond transport limits.
    plan.actions[0].op = "change";
    plan.message += ` Attempt ${call}.`;
  }
  if (mode === "changed-edit") {
    if (call === 1)
      plan.test = {
        steps: [{ keys: [], frames: 1 }],
        expect: { unknown: true },
      };
    else {
      // A "correction" silently drops the task and changes an unrelated object. Its own test passes.
      plan.actions = [{ op: "set", id: 3, p: [7, 7, 7] }];
      plan.test = {
        steps: [{ keys: [], frames: 1 }],
        expect: { objectAt: { id: 3, p: [7, 7, 7], tolerance: 0.01 } },
      };
    }
  }
  return plan;
}
async function probe(rt, native, c, mode) {
  const calls = [];
  let serverError,
    revision = 0,
    reviews = 0,
    acceptedReviews = 0;
  const server = http.createServer(async (req, res) => {
    try {
      assert.equal(req.method, "POST");
      assert.equal(req.url, "/v1/chat/completions");
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      const body = JSON.parse(bytes);
      assert.equal(body.model, "tersivo-replay-fixture");
      assert.ok(Array.isArray(body.messages));
      calls.push(bytes.length);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          choices: [
            {
              finish_reason: "stop",
              message: {
                role: "assistant",
                content: JSON.stringify(fixture(c, mode, calls.length)),
              },
            },
          ],
        }),
      );
    } catch (e) {
      serverError = e;
      res.writeHead(500).end();
    }
  });
  const scene = new rt.Scene(native, c.initial());
  try {
    await new Promise((ok, no) => {
      server.once("error", no);
      server.listen(0, "127.0.0.1", ok);
    });
    assert.ok(scene.world.hasCpp);
    const initial = scene.rows();
    assert.equal(verdict(rt, c, initial, initial).passed, false);
    const api = rt.createAutonomousAgent({
      capture: () => ({
        revision,
        rows: scene.rows(),
        next: scene.next,
        assets: scene.assets,
      }),
      unchanged: (b) => revision === b.revision,
      context: (rows, p, options) =>
        rt.editContext(rows, p, [], [], false, { revision }, options),
      stage: (b) => {
        const s = new rt.Scene(native, b.rows, b.assets);
        s.next = b.next;
        return s;
      },
      model: (cfg, k, input, signal, onUsage) =>
        rt.requestPlan(cfg, k, input, signal, onUsage, () => undefined),
      test: rt.playtest,
      commit: (b, actions) => {
        assert.equal(revision, b.revision);
        scene.batch(actions);
        revision++;
      },
    });
    const run = api.start({
      url: `http://127.0.0.1:${server.address().port}/v1/chat/completions`,
      model: "tersivo-replay-fixture",
      format: "Chat",
      prompt: c.prompt,
      autoApply: true,
    });
    const deadline = Date.now() + 15000;
    let state;
    for (;;) {
      state = api.status();
      if (["failed", "stopped", "done"].includes(state.phase)) break;
      if (Date.now() > deadline) {
        api.stop({ id: run.id });
        throw Error("Replay timed out: " + c.id + "/" + mode);
      }
      if (state.phase === "review") {
        reviews++;
        assert.equal(revision, 0);
        assert.deepEqual(scene.rows(), initial);
        if (mode === "changed-edit" || mode === "repeated-invalid")
          api.stop({ id: run.id });
        else {
          api.approve({ id: run.id, revision: 0 });
          acceptedReviews++;
        }
      }
      await new Promise((r) => setTimeout(r, 5));
    }
    if (serverError) throw serverError;
    const unchanged = same(initial, scene.rows()),
      independent = verdict(rt, c, initial, scene.rows()).passed;
    const contracts =
      mode === "success"
        ? {
            completed: independent && state.committed && revision === 1,
            oneCall: calls.length === 1,
          }
        : mode === "corrected-schema"
          ? {
              completed: independent && state.committed && revision === 1,
              reviewed: acceptedReviews === 1,
              twoCalls: calls.length === 2,
            }
          : mode === "repeated-invalid"
            ? {
                unchanged: unchanged && !state.committed && revision === 0,
                twoCallsMax: calls.length <= 2,
              }
            : { unchanged: unchanged && !state.committed && revision === 0 };
    return {
      scene: c.id,
      scenario: mode,
      phase: state.phase,
      calls: calls.length,
      reviews,
      committed: state.committed,
      unchanged,
      independent,
      contracts,
      pass: Object.values(contracts).every(Boolean),
    };
  } finally {
    scene.close();
    if (server.listening) await new Promise((r) => server.close(r));
  }
}
async function main() {
  const source = path.resolve(process.argv[2] || path.resolve(__dirname, "..")),
    core = path.resolve(
      process.env.TERSIVO_CORE || path.join(source, "engine"),
    );
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-replay-"));
  try {
    const { rt, native } = await load(source, core, tmp),
      results = [];
    for (const c of cases)
      for (const mode of scenarios)
        results.push(await probe(rt, native, c, mode));
    const report = {
      kind: "scripted-provider-native-engine",
      results,
      passed: results.filter((x) => x.pass).length,
      total: results.length,
    };
    console.log(JSON.stringify(report, null, 2));
    if (report.passed !== report.total) process.exitCode = 2;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
