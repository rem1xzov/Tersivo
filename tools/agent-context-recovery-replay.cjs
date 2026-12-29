// Fixed-response tests of the shipped provider, staging loop and scene engine. Never calls a model.
// Run: TERSIVO_CORE=/path/to/engine node tools/agent-context-recovery-replay.cjs SOURCE fixtures
// Replace 'fixtures' with 'history REDACTED_MATCHED_REPORT.json' to replay the 12 recorded sessions.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { isDeepStrictEqual: same } = require("node:util");
const { cases } = require("./agent-eval-cases.cjs");
const { load } = require("./local-agent-eval.cjs");
const { probe } = require("./agent-evaluation-replay.cjs");

const copy = structuredClone;
const russianForkPrompt =
  "Сделай маленькую игру-развилку без скриптов. Существующий куб «Курьер» — игрок в начале координат. Слева от игрока должна быть одна ловушка: за секунду ходьбы влево проигрываешь. Справа один кристалл: за секунду ходьбы вправо собираешь его и выигрываешь. Если стоять на месте секунду, ничего не происходит. Не меняй пол, камеру и свет. Проверь три варианта игры независимо.";
const russianFork = (() => {
  const f = cases.find((c) => c.id === "two-outcomes");
  const remap = (rows) => rows.map((r) => (r.id === 39 ? { ...r, id: 17 } : r));
  return {
    ...f,
    id: "new-ru-reversed-fork",
    prompt: russianForkPrompt,
    initial: () =>
      f
        .initial()
        .map((r) => (r.id === 17 ? { ...r, id: 39, name: "Курьер" } : r)),
    scene: (a, b) => f.scene(remap(a), remap(b)),
    reference: f.reference.map((a) =>
      a.op === "set"
        ? { ...a, id: 39 }
        : { ...a, p: [-a.p[0], ...a.p.slice(1)] },
    ),
    play: f.play.map((t) => ({
      ...t,
      name:
        { "left wins": "right wins", "right loses": "left loses" }[t.name] ||
        t.name,
      steps: t.steps.map((s) => ({
        ...s,
        keys: s.keys.map((k) =>
          k === "KeyA" ? "KeyD" : k === "KeyD" ? "KeyA" : k,
        ),
      })),
    })),
  };
})();

// Independent of provider replies AND of the agent's own pass/fail report.
function strictCase(c) {
  return {
    ...c,
    scene: (a, b) => {
      const checks = c.scene(a, b);
      if (c.id === "focused-edit") return checks;
      const mirrored = c.id === russianFork.id,
        ordered = c.id === "ordered-checkpoints";
      const p = b.find((o) => o.id === (ordered ? 23 : mirrored ? 39 : 17));
      checks.onePlayer =
        !!p &&
        p.role === "Player" &&
        b.filter((o) => o.role === "Player").length === 1;
      checks.noScripts = b.every((o) => !String(o.script || "").trim());
      if (ordered) checks.speed4 = (p?.speed ?? 4) === 4;
      else {
        checks.spawn = same(p?.p, [0, 0.5, 0]);
        const dir = mirrored ? 1 : -1;
        checks.collectibleOnCorrectSide = b.some(
          (o) => o.role === "Pickup" && dir * o.p[0] > 0,
        );
        checks.hazardOnCorrectSide = b.some(
          (o) => o.role === "Hazard" && dir * o.p[0] < 0,
        );
      }
      return checks;
    },
  };
}
const known = new Map(
  [...cases, russianFork].map((c) => [c.id, strictCase(c)]),
);
const marker = known.get("focused-edit"),
  fork = known.get("two-outcomes"),
  gate = known.get("ordered-checkpoints");
const safe = (r) => r.unchanged && !r.committed && r.revision === 0;
const done = (r) => r.phase === "done" && r.completeSuccess && r.revision === 1;
const reviewed = (r) => r.reviews.length === 1 && r.reviews[0].approved;
function allBranches(r) {
  const specs = r.proposal?.tests,
    scenarios = r.scenarios;
  if (!Array.isArray(specs) || !Array.isArray(scenarios)) return false;
  return [
    [[], "running"],
    [["KeyA"], "lose"],
    [["KeyD"], "win"],
  ].every(([keys, outcome]) =>
    specs.some((spec, i) => {
      const rep = scenarios.find(
        (s) => s.index === i + 1 && s.label === spec.label,
      )?.report;
      return (
        rep?.passed &&
        rep.complete &&
        rep.result === outcome &&
        spec.steps?.length > 0 &&
        spec.steps.every((s) => same(s.keys, keys) && !s.moveTo) &&
        spec.steps.reduce((n, s) => n + s.frames, 0) <= 60 &&
        (outcome !== "running" ||
          spec.steps.reduce((n, s) => n + s.frames, 0) === 60)
      );
    }),
  );
}
function history(file) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(data.kind, "fresh-independent-matched-DeepSeek");
  assert.equal(data.runs.length, 12);
  for (const [id, c] of known) {
    const recorded = data.tasks.find((t) => t.id === id);
    assert.equal(recorded?.prompt, c.prompt);
    assert.deepEqual(recorded.checks, c.play);
  }
  const seen = new Set();
  return data.runs.map((r) => {
    const c = known.get(r.task),
      id = r.version + "-" + r.ordinal;
    assert.ok(c && ["0.0.26", "0.0.27"].includes(r.version));
    assert.ok(
      Number.isInteger(r.ordinal) &&
        r.ordinal >= 1 &&
        r.ordinal <= 6 &&
        !seen.has(id),
    );
    seen.add(id);
    assert.deepEqual(
      r.calls.map((x) => x.status),
      r.calls.map(() => 200),
    );
    const fixture = {
      id,
      c,
      maxCalls: 5,
      replies: r.calls,
      reply: (input, i) => {
        const next = r.calls[i],
          reason = !next
            ? "end-of-recording"
            : input.observations?.length ||
                input.route?.geometry ||
                ["rejectedPlan", "correction", "validation"].some(
                  (field, j) =>
                    !same(
                      input[field] ?? null,
                      next[["rejection", "correction", "validation"][j]] ??
                        null,
                    ),
                )
              ? "follow-up-feedback-differs"
              : null;
        if (reason) {
          fixture.missingReason = reason;
          return null;
        }
        assert.ok(next.plan && !next.parseFailed);
        return { plan: next.plan, finishReason: next.finishReason };
      },
    };
    return fixture;
  });
}
const taskTest = (c) => ({
  message: "Apply edits and test independent requested outcomes.",
  actions: copy(c.reference),
  tests: c.play.map(({ name, ...test }) => ({ label: name, ...copy(test) })),
});
const markerPlan = () => ({
  message: "Move North Marker only.",
  actions: copy(marker.reference),
  test: {
    steps: [{ keys: [], frames: 1 }],
    expect: { objectAt: { id: 27, p: [2, 0.5, -1], tolerance: 0.01 } },
  },
});
function queryFixtures() {
  const query = { query: { ids: [27] } },
    near = { query: { near: 27 } };
  const make = (id, list, expected) => {
    const observations = [];
    let offered;
    return {
      id,
      c: marker,
      maxCalls: 5,
      replies: list,
      reply: (input, i) => {
        observations.push(copy(input.observations ?? []));
        if (!i) offered = input.canQuery;
        return list[i];
      },
      contract: (r) => ({
        ...expected(r),
        resolution:
          observations[1]?.some(
            (o) =>
              o.revision === 0 &&
              o.total >= 1 &&
              o.objects?.some((x) => x.id === 27),
          ) === true,
        boundedPages: observations
          .flat()
          .every(
            (o) =>
              Array.isArray(o.objects) &&
              o.objects.length <= 6 &&
              Buffer.byteLength(JSON.stringify(o)) <= 2400,
          ),
        offered: offered === true,
        readDidNotWrite: r.revision <= 1,
      }),
    };
  };
  return [
    {
      id: "stop-after-query",
      c: marker,
      replies: [query, markerPlan()],
      stopAtRequest: 2,
      maxCalls: 5,
      contract: (r) => ({
        stopped: r.phase === "stopped",
        noEdits: safe(r),
        noReview: r.reviews.length === 0,
        observedRequest: r.calls.length === 2,
      }),
    },
    make("read-id-then-edit", [query, markerPlan()], (r) => ({
      done: done(r),
      twoCalls: r.calls.length === 2,
    })),
    make("two-distinct-reads-then-edit", [query, near, markerPlan()], (r) => ({
      done: done(r),
      threeCalls: r.calls.length === 3,
    })),
    make("repeated-read-stops", [query, query, query, query, query], (r) => ({
      stopped: safe(r),
      bounded: r.calls.length <= 3,
    })),
    make(
      "third-read-budget",
      [
        query,
        near,
        { query: { name: "South Marker" } },
        { query: { name: "North Marker" } },
        query,
      ],
      (r) => ({ stopped: safe(r), bounded: r.calls.length <= 5 }),
    ),
  ];
}
function geometryFixtures() {
  const invalid = {
    message:
      "Set a right checkpoint and a finish zone, keeping Courier speed 4.",
    actions: [
      { op: "set", id: 23, role: "Player", speed: 4, body: "Dynamic" },
      {
        op: "create",
        kind: "Cube",
        name: "StampZone",
        p: [4, 0.5, 0],
        s: [1, 1, 1],
        role: "None",
        body: "Off",
        trigger: { when: "enter", radius: 1, set: "stamp" },
      },
      {
        op: "create",
        kind: "Cube",
        name: "FinishZone",
        p: [0, 0.5, -4],
        s: [1, 1, 1],
        role: "None",
        body: "Off",
        trigger: { when: "enter", radius: 1, require: "stamp", finish: "win" },
      },
    ],
    test: {
      steps: [
        { keys: ["KeyD"], frames: 60 },
        { keys: ["KeyW"], frames: 60 },
      ],
      expect: { result: "win" },
    },
  };
  const repaired = copy(invalid);
  repaired.actions[2].p = [4, 0.5, -4];
  const changedGoal = copy(repaired);
  changedGoal.test.expect = { result: "lose" };
  const changedOther = copy(repaired);
  changedOther.actions[0].speed = 8;
  const make = (id, second, mode) => {
    let geometry;
    return {
      id,
      c: gate,
      review: mode === "deny" ? "deny" : undefined,
      maxCalls: 5,
      replies: [invalid, second, second],
      reply(input, i) {
        if (i) geometry ||= input.route?.geometry;
        return i === 0 ? invalid : second;
      },
      contract: (r) => ({
        grounded: geometry?.actionIndex === 2,
        ...(["accept", "deny"].includes(mode)
          ? {
              preserved:
                same(r.reviews[0]?.proposal?.test, invalid.test) &&
                same(r.reviews[0]?.proposal?.actions, second.actions),
              review: r.reviews.length === 1,
            }
          : {}),
        outcome: mode === "accept" ? done(r) && reviewed(r) : safe(r),
        ...(mode === "reject"
          ? { neverApproved: r.reviews.every((x) => !x.approved) }
          : {}),
      }),
    };
  };
  return [
    make("geometry-repair", repaired, "accept"),
    make("geometry-deny", repaired, "deny"),
    make("geometry-changing-goal", changedGoal, "reject"),
    make("geometry-changing-player", changedOther, "reject"),
  ];
}
function goalFixtures() {
  const centerPlan = {
    message: "Move to the center of the pickup.",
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
  const hp = taskTest(fork);
  hp.tests[0].steps[0].expect = { result: "running", hp: { min: 1 } };
  const flag = {
    message: "Build a playable fork.",
    actions: copy(fork.reference),
    test: {
      steps: [
        { frames: 15, keys: [], expect: { result: "running" } },
        { frames: 30, keys: ["KeyA"], expect: { flag: "ready" } },
        { frames: 10, keys: [], expect: { result: "win" } },
      ],
    },
  };
  const controls = [
    ["invented-hp", hp],
    ["invented-flag", flag],
  ].flatMap(([id, first]) =>
    ["accept", "deny"].map((mode) => ({
      id: id + "-" + mode,
      c: fork,
      replies: [first],
      maxCalls: 5,
      review: mode === "deny" ? "deny" : undefined,
      contract: (r) => {
        const plan = r.reviews[0]?.proposal,
          suites = plan?.tests ?? [];
        const reports = r.scenarios ?? [];
        return {
          outcome: mode === "deny" ? safe(r) : done(r) && reviewed(r),
          nativeAfterApproval:
            mode === "deny" ||
            ["running", "win", "lose"].every((result) =>
              reports.some(
                (x) =>
                  x.report?.result === result &&
                  x.report?.passed &&
                  x.report?.complete,
              ),
            ),
          correctedAtReview: r.reviews.length === 1 && !!plan?.testCorrection,
          frozenOriginal: same(
            plan?.testCorrection?.original,
            first.tests ?? first.test,
          ),
          preservesGoals: ["running", "win", "lose"].every((result) =>
            suites.some(
              (test) =>
                test.expect?.result === result ||
                test.steps.some((step) => step.expect?.result === result),
            ),
          ),
          removedInvented: !suites.some((test) =>
            [test.expect, ...test.steps.map((s) => s.expect)].some(
              (e) => e?.hp || e?.flag === "ready",
            ),
          ),
          oneRequest: r.calls.length === 1 && !r.exhausted,
          originalActions: same(plan?.actions, first.actions),
        };
      },
    })),
  );
  const explicit = [
    ["required-hp", hp, "The player must have at least 1 HP while idle."],
    ["required-flag", flag, "Collecting the item must set the flag 'ready'."],
  ].map(([id, first, request]) => ({
    id,
    c: { ...fork, prompt: fork.prompt + " " + request },
    replies: [first],
    maxCalls: 5,
    contract: (r) => ({
      reachedModel: r.calls.length >= 1,
      rolledBack: safe(r),
      noWeakenedReview: !r.reviews.some((x) => x.proposal?.testCorrection),
      evidence:
        r.testCalls.some((x) => !x.passed) ||
        r.calls.some((x) => x.rejected || x.validation),
    }),
  }));
  const mirror = known.get(russianFork.id),
    reversed = taskTest(mirror);
  reversed.tests[0].steps[0].expect = { result: "running", hp: { min: 1 } };
  return [
    ...controls,
    ...explicit,
    {
      id: "russian-mirrored-evidence",
      c: mirror,
      replies: [reversed],
      maxCalls: 5,
      contract: (r) => ({
        oneRequest: r.calls.length === 1 && !r.exhausted,
        reviewed: reviewed(r),
        complete: done(r),
        original: same(
          r.reviews[0]?.proposal?.testCorrection?.original,
          reversed.tests,
        ),
        threeIndependent: allBranches(r),
      }),
    },
    {
      id: "russian-center-not-contact",
      c: {
        ...fork,
        prompt:
          fork.prompt + " Дойди точно до центра кристалла с точностью 0,01 м.",
      },
      review: "deny",
      replies: [centerPlan, centerPlan, centerPlan],
      maxCalls: 5,
      contract: (r) => ({
        notCommitted: safe(r),
        notConverted: !r.proposal?.testCorrection,
        actualFailedWaypoint:
          r.testCalls.some((x) => x.spec.steps[0]?.moveTo && !x.passed) ||
          r.calls.some((x) => x.rejected?.code === "early_finish"),
      }),
    },
  ];
}
async function main() {
  const source = path.resolve(process.argv[2] || path.join(__dirname, "..")),
    mode = process.argv[3] || "fixtures";
  assert.ok(["fixtures", "history"].includes(mode));
  const entries =
    mode === "history"
      ? history(process.argv[4])
      : [...queryFixtures(), ...geometryFixtures(), ...goalFixtures()];
  const core = path.resolve(
      process.env.TERSIVO_CORE || path.join(source, "engine"),
    ),
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-context-replay-"));
  try {
    const wasmSha256 = createHash("sha256")
      .update(
        fs.readFileSync(path.join(core, "build/wasm/public/sdk/esengine.wasm")),
      )
      .digest("hex");
    const { rt, native } = await load(source, core, tmp),
      results = [];
    for (const f of entries) {
      const r = await probe(rt, native, f),
        strict = done(r) && (f.c.id !== russianFork.id || allBranches(r));
      const outcome = r.exhausted
        ? "missing-recorded-response"
        : strict
          ? "accepted"
          : done(r)
            ? "working-partial"
            : "rejected-or-stopped";
      results.push({
        ...r,
        ...(mode === "history"
          ? { outcome, missingReason: f.missingReason || null, strict }
          : {}),
      });
      console.error(
        f.id,
        mode === "history"
          ? outcome
          : r.pass
            ? "passed"
            : JSON.stringify(r.contracts),
      );
    }
    const report = {
      kind:
        mode === "history"
          ? "historical-response-replay"
          : "scripted-protocol-regression",
      inference: false,
      source: execFileSync("git", ["-C", source, "rev-parse", "HEAD"], {
        encoding: "utf8",
      }).trim(),
      wasmSha256,
      notice:
        "No new model responses. Historical initial responses are reused against a changed prompt; stop rather than invent a reply when recorded follow-up diagnostics differ. Independent gameplay oracles are not sent to the model.",
      results,
    };
    console.log(JSON.stringify(report, null, 2));
    if (mode === "fixtures" && results.some((x) => !x.pass))
      process.exitCode = 2;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.stack);
    process.exitCode = 1;
  });

// Shared task oracles, independent of the planner and provider.
module.exports = { known, allBranches };
