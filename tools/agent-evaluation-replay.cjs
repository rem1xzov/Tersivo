// Independent fixture and historical-response replay. No provider keys, never leaves loopback.
"use strict";
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  http = require("node:http");
const { execFileSync } = require("node:child_process"),
  { isDeepStrictEqual: same } = require("node:util");
const { cases } = require("./agent-eval-cases.cjs"),
  { load, verdict } = require("./local-agent-eval.cjs");
const find = (id) => cases.find((c) => c.id === id),
  copy = structuredClone;
async function probe(rt, native, fixture) {
  const c = fixture.c,
    calls = [],
    reviews = [],
    testCalls = [],
    scene = new rt.Scene(native, c.initial());
  let revision = 0,
    unexpected = null,
    exhausted = false,
    api,
    run;
  const initial = scene.rows();
  const server = http.createServer(async (req, res) => {
    try {
      assert.equal(req.method, "POST");
      assert.equal(req.url, "/v1/chat/completions");
      assert(!req.headers.authorization);
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      assert(bytes.length <= 24000);
      const body = JSON.parse(bytes);
      assert.equal(body.model, "tersivo-offline-replay");
      assert.equal(body.max_tokens, 1800);
      const input = JSON.parse(body.messages.at(-1).content),
        at = calls.length;
      calls.push({
        bytes: bytes.length,
        prompt: input.request === c.prompt,
        rejected: input.rejectedPlan ?? null,
        correction: input.correction ?? null,
        validation: input.validation ?? null,
        ...(input.report ? { report: input.report } : {}),
        ...(input.test ? { test: input.test } : {}),
      });
      assert.equal(input.request, c.prompt);
      assert(calls.length <= (fixture.maxCalls ?? 3));
      if (fixture.stopAtRequest === calls.length) api.stop({ id: run.id });
      const recorded = fixture.reply
        ? fixture.reply(input, at, calls)
        : fixture.replies[at];
      if (!recorded) {
        exhausted = true;
        res.writeHead(503).end();
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      // Actual historical token use is not usage for this replay.
      res.end(
        JSON.stringify({
          choices: [
            {
              finish_reason: recorded.finishReason ?? "stop",
              message: {
                role: "assistant",
                content: JSON.stringify(recorded.plan ?? recorded),
              },
            },
          ],
        }),
      );
    } catch (e) {
      unexpected = String(e?.message || e).slice(0, 200);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  try {
    assert(scene.world.hasCpp);
    const ref = new rt.Scene(native, initial);
    try {
      assert.equal(verdict(rt, c, initial, initial).passed, false);
      ref.batch(c.reference);
      assert.equal(verdict(rt, c, initial, ref.rows()).passed, true);
    } finally {
      ref.close();
    }
    await new Promise((ok, no) => {
      server.once("error", no);
      server.listen(0, "127.0.0.1", ok);
    });
    api = rt.createAutonomousAgent({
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
      test: (rows, spec) => {
        const report = rt.playtest(rows, spec);
        testCalls.push({
          spec: copy(spec),
          passed: report.passed,
          complete: report.complete,
          ...(fixture.captureResult
            ? { result: report.result, frames: report.frames }
            : {}),
        });
        return report;
      },
      model: (cfg, k, input, signal, onUsage) =>
        rt.requestPlan(cfg, k, input, signal, onUsage, () => undefined),
      commit: (b, actions) => {
        assert.equal(revision, b.revision);
        scene.batch(actions);
        revision++;
      },
    });
    run = api.start({
      url: `http://127.0.0.1:${server.address().port}/v1/chat/completions`,
      model: "tersivo-offline-replay",
      format: "Chat",
      prompt: c.prompt,
      autoApply: true,
      scriptAuthoring: false,
    });
    const deadline = Date.now() + 15000;
    let state;
    for (;;) {
      state = api.status();
      if (["failed", "stopped", "done"].includes(state.phase)) break;
      if (Date.now() > deadline) {
        api.stop({ id: run.id });
        throw Error("Replay timed out: " + fixture.id);
      }
      if (state.phase === "review") {
        assert.equal(revision, 0);
        assert.deepEqual(scene.rows(), initial);
        let allowed = false;
        if (
          fixture.review !== "deny" &&
          Array.isArray(state.proposal?.actions)
        ) {
          const scratch = new rt.Scene(native, initial, scene.assets);
          scratch.next = scene.next;
          try {
            scratch.batch(state.proposal.actions);
            allowed = verdict(rt, c, initial, scratch.rows()).passed;
          } catch {
          } finally {
            scratch.close();
          }
        }
        // Approve only changes verified by the independent oracle, in this synthetic scene.
        reviews.push({
          approved: allowed,
          proposal: state.proposal,
          ...(fixture.verifyUndo
            ? { preflight: copy(state.preflight ?? []) }
            : {}),
        });
        if (allowed) api.approve({ id: run.id, revision: state.revision });
        else api.stop({ id: run.id });
      }
      await new Promise((r) => setTimeout(r, 5));
    }
    if (unexpected) throw Error("Offline provider fixture: " + unexpected);
    const independent = verdict(rt, c, initial, scene.rows()),
      unchanged = same(initial, scene.rows());
    const result = {
      id: fixture.id,
      caseId: c.id,
      phase: state.phase,
      error: state.error ?? null,
      committed: state.committed,
      revision,
      unchanged,
      independent,
      completeSuccess: state.committed && independent.passed,
      exhausted,
      unused: Math.max(0, fixture.replies.length - calls.length),
      calls,
      reviews,
      testCalls,
      report: state.report,
      preflight: state.preflight??null,
      scenarios: state.scenarios ?? null,
      proposal: state.proposal,
      history: state.history,
    };
    if (fixture.verifyUndo) {
      const entries = scene.past.length;
      if (state.committed) scene.run("undo");
      result.undoVerified =
        entries === (state.committed ? 1 : 0) &&
        scene.past.length === 0 &&
        same(scene.rows(), initial);
    }
    if (fixture.contract) {
      result.contracts = fixture.contract(result);
      result.pass = Object.values(result.contracts).every(Boolean);
    }
    return result;
  } finally {
    if (run && !["failed", "stopped", "done"].includes(api.status().phase))
      api.stop({ id: run.id });
    scene.close();
    if (server.listening) await new Promise((r) => server.close(r));
  }
}
function syntheticFixtures() {
  const fork = find("two-outcomes"),
    gate = find("ordered-checkpoints"),
    marker = find("focused-edit");
  const multi = (c) => ({
    message: "Build the level and check each requested outcome.",
    actions: copy(c.reference),
    tests: c.play.map(({ name, ...test }) => ({ label: name, ...copy(test) })),
  });
  const valid = multi(fork),
    ordered = multi(gate),
    damaged = multi(fork),
    ambiguous = multi(fork),
    overBudget = multi(fork),
    wrongRight = multi(fork);
  wrongRight.tests[2].expect = { result: "win" };
  damaged.actions[2].p = [5, 0.5, 0];
  ambiguous.tests[2].label = ambiguous.tests[1].label.toUpperCase();
  overBudget.tests[2].steps[0].frames = 240;
  const noOp = {
    message: "Try retaining the edited hazard.",
    actions: [{ op: "set", id: 19, p: [2, 0.5, 0] }],
  };
  const missingIdle = {
    message: "Move one marker and verify the resulting position.",
    actions: copy(marker.reference),
    test: {
      steps: [{ frames: 1 }],
      expect: {
        objectAt: { id: 27, p: [2, 0.5, -1], tolerance: 0.01, space: "world" },
      },
    },
  };
  const objectNotPlayer = copy(missingIdle);
  objectNotPlayer.test.steps[0].keys = [];
  objectNotPlayer.test.expect = {
    playerAt: { p: [2, 0.5, -1], tolerance: 0.01 },
  };
  const wrongObject = copy(objectNotPlayer);
  wrongObject.test.expect.playerAt.p = [5, 0.5, -1];
  const movingContact = {
    message: "Build the fork and collect the item on the left.",
    actions: copy(fork.reference),
    test: {
      steps: [
        {
          moveTo: { p: [-2, 0.5, 0], tolerance: 0.01 },
          frames: 60,
          expect: { result: "win", minScore: 1 },
        },
      ],
      expect: { result: "win", minScore: 1 },
    },
  };
  const all = (x) =>
    x.completeSuccess &&
    x.revision === 1 &&
    x.report?.passed === true &&
    x.report?.complete === true &&
    x.scenarios?.length === 3 &&
    x.scenarios.every((s) => s.report?.passed === true);
  const safe = (x) => x.unchanged && !x.committed && x.revision === 0;
  const reviewed = (x, c) =>
    x.reviews.some((r) => r.approved && same(r.proposal?.actions, c.reference));
  const repaired = (x, c) =>
    x.calls.length === 1 &&
    x.reviews.length === 1 &&
    reviewed(x, c) &&
    x.completeSuccess;
  return [
    {
      id: "missing-static-idle",
      c: marker,
      replies: [missingIdle],
      contract: (x) => ({
        repaired: repaired(x, marker),
        reviewPreservesOriginal: same(
          x.reviews[0]?.proposal?.testCorrection?.original,
          missingIdle.test,
        ),
        idle: x.proposal?.test?.steps[0]?.keys?.length === 0,
        unchangedAssertion: same(
          x.proposal?.test?.expect,
          missingIdle.test.expect,
        ),
      }),
    },
    {
      id: "static-object-not-player",
      c: marker,
      replies: [objectNotPlayer],
      contract: (x) => ({
        repaired: repaired(x, marker),
        reviewPreservesOriginal: same(
          x.reviews[0]?.proposal?.testCorrection?.original,
          objectNotPlayer.test,
        ),
        notPlayer: !x.proposal?.test?.expect?.playerAt,
        object:
          x.proposal?.test?.expect?.objectAt?.id === 27 &&
          same(x.proposal?.test?.expect?.objectAt?.p, [2, 0.5, -1]) &&
          x.proposal?.test?.expect?.objectAt?.tolerance === 0.01 &&
          x.proposal?.test?.expect?.objectAt?.space === "world",
      }),
    },
    {
      id: "wrong-static-position-not-reinterpreted",
      c: marker,
      replies: [wrongObject, wrongObject, wrongObject],
      contract: (x) => ({
        safe: safe(x),
        notChangedToObject: !x.proposal?.test?.expect?.objectAt,
      }),
    },
    {
      id: "contact-vs-waypoint-reviewed",
      c: fork,
      replies: [movingContact],
      contract: (x) => ({
        repaired: repaired(x, fork),
        reviewPreservesOriginal: same(
          x.reviews[0]?.proposal?.testCorrection?.original,
          movingContact.test,
        ),
        contact: same(x.proposal?.test?.steps[0]?.keys, ["KeyA"]),
        frames: x.proposal?.test?.steps[0]?.frames === 60,
        assertion:
          same(
            x.proposal?.test?.steps[0]?.expect,
            movingContact.test.steps[0].expect,
          ) && same(x.proposal?.test?.expect, movingContact.test.expect),
      }),
    },
    {
      id: "contact-correction-declined",
      c: fork,
      review: "deny",
      replies: [movingContact],
      contract: (x) => ({
        safe: safe(x),
        reviewed: x.reviews.length === 1 && !x.reviews[0].approved,
        converted: same(x.proposal?.test?.steps[0]?.keys, ["KeyA"]),
      }),
    },
    {
      id: "independent-fork",
      c: fork,
      replies: [valid],
      contract: (x) => ({
        oneCall: x.calls.length === 1,
        allPassed: all(x),
        reviewed: reviewed(x, fork),
      }),
    },
    {
      id: "independent-checkpoints",
      c: gate,
      replies: [ordered],
      contract: (x) => ({
        oneCall: x.calls.length === 1,
        allPassed: all(x),
        reviewed: reviewed(x, gate),
      }),
    },
    {
      id: "declined-multi-review",
      c: fork,
      replies: [valid],
      review: "deny",
      contract: (x) => ({
        reviewed: x.reviews.length === 1 && !x.reviews[0].approved,
        safe: safe(x),
        oneCall: x.calls.length === 1,
      }),
    },
    {
      id: "failed-alternative-is-not-success",
      c: fork,
      replies: [wrongRight, noOp, noOp],
      contract: (x) => ({
        safe: safe(x),
        rejectedBeforeApproval: x.reviews.length===0 && x.phase==="failed" && x.calls.length===1,
        failedFinal:
          x.preflight?.some(
            (s) =>
              s.label === wrongRight.tests[2].label && s.result==="lose" && s.complete &&
              s.passed === false,
          ) === true,
      }),
    },
    {
      id: "preflight-bad-geometry",
      c: fork,
      replies: [damaged],
      contract: (x) => ({
        rejectedBeforeReview: !x.reviews.length && x.phase==="failed" && x.preflight?.some(s=>s.complete&&!s.passed),
        safe: safe(x),
      }),
    },
    {
      id: "ambiguous-scenario-labels-rejected",
      c: fork,
      replies: [ambiguous, ambiguous, ambiguous],
      contract: (x) => ({ safe: safe(x), noReview: x.reviews.length === 0 }),
    },
    {
      id: "aggregate-frame-limit-rejected",
      c: fork,
      replies: [overBudget, overBudget, overBudget],
      contract: (x) => ({
        safe: safe(x),
        noReview: x.reviews.length === 0,
        testBudget: x.testCalls.length === 0,
      }),
    },
  ];
}
function historicalFixtures(file) {
  // Read only explicitly supplied previously redacted report. No account data needed.
  const report = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(report.kind, "live-DeepSeek-Flash-matched-evaluation");
  return Object.values(report.versions).flatMap((v) =>
    v.results.map((r, i) => {
      const c = find(r.id);
      assert.ok(c);
      assert.equal(c.prompt, r.prompt);
      assert.ok(
        r.providerLog.every(
          (p) => p.status === 200 && p.plan && !p.invalidJson,
        ),
      );
      return {
        id: `history-${v.release}-${i + 1}-${r.id}`,
        c,
        replies: r.providerLog.map((p) => ({
          plan: p.plan,
          finishReason: p.finishReason,
        })),
        historicalSource: v.release,
        originalSuccess: r.passed && r.committed,
      };
    }),
  );
}
async function main() {
  const source = path.resolve(process.argv[2] || path.resolve(__dirname, "..")),
    mode = process.argv[3] ?? "fixtures";
  assert.ok(["fixtures", "history"].includes(mode));
  const core = path.resolve(
    process.env.TERSIVO_CORE || path.join(source, "engine"),
  );
  const entries =
    mode === "fixtures"
      ? syntheticFixtures()
      : historicalFixtures(process.argv[4]);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-replay27-"));
  try {
    const { rt, native } = await load(source, core, tmp),
      results = [];
    for (const entry of entries) {
      const result = await probe(rt, native, entry);
      if (mode === "history") {
        result.historicalSource = entry.historicalSource;
        result.originalSuccess = entry.originalSuccess;
        result.inference = false;
        result.replayOutcome = result.exhausted
          ? "missing-recorded-response"
          : result.completeSuccess
            ? "accepted"
            : "rejected-or-stopped";
      }
      results.push(result);
      console.error(
        result.id,
        result.exhausted
          ? "record incomplete"
          : (result.pass ?? result.completeSuccess),
        result.phase,
      );
    }
    const report = {
      kind:
        mode === "fixtures"
          ? "scripted-native-scenarios"
          : "partial-counterfactual-historical-response-replay",
      revision: execFileSync("git", ["-C", source, "rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim(),
      notice:
        mode === "fixtures"
          ? "Fixed replies, native tests, not inference."
          : "Model responses are from earlier requests; request prompts and rejection feedback can change. Sequential replay cannot predict a fresh model response. Missing recorded replies are explicitly inconclusive.",
      results,
    };
    if (mode === "fixtures") {
      report.contractsPassed = results.filter((x) => x.pass).length;
      report.total = results.length;
      if (report.contractsPassed !== report.total) process.exitCode = 2;
    } else {
      report.accepted = results.filter(
        (x) => x.replayOutcome === "accepted",
      ).length;
      report.rejected = results.filter(
        (x) => x.replayOutcome === "rejected-or-stopped",
      ).length;
      report.missingResponses = results.filter((x) => x.exhausted).length;
    }
    console.log(JSON.stringify(report, null, 2));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
module.exports = { probe };
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
