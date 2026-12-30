// Fixed HTTP replies, real agent/provider/staging, pinned engine, independent native acceptance.
// TERSIVO_CORE=/path/to/core node tools/agent-native29-replay.cjs SOURCE [fixtures|history REPORT].
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { isDeepStrictEqual: same } = require("node:util");
const { load } = require("./local-agent-eval.cjs");
const { probe } = require("./agent-evaluation-replay.cjs");
const { known, allBranches } = require("./agent-context-recovery-replay.cjs");

const clone = structuredClone,
  done = (r) =>
    r.phase === "done" &&
    r.revision === 1 &&
    r.committed &&
    r.independent.passed;
const safe = (r) => r.unchanged && !r.committed && r.revision === 0;
const review = (r) => r.reviews.length === 1 && r.reviews[0].approved;
const noGhostReview = (r) => r.reviews.length === 0 && safe(r);
const gate = known.get("ordered-checkpoints"),
  fork = known.get("two-outcomes"),
  marker = known.get("focused-edit");
const fixedGate = {
  ...gate,
  scene: (a, b) => ({
    ...gate.scene(a, b),
    spawn: same(a.find((o) => o.id === 23).p, b.find((o) => o.id === 23)?.p),
  }),
};
const target = 823,
  anchor = 44,
  goal = [6, 0.5, -1],
  warehouse = {
    id: "warehouse-nearest-omitted",
    prompt:
      "In the warehouse scene, move only the existing crate nearest to the Survey Pin to world coordinates [6,0.5,-1]. Identify the true nearest crate even if the first page is incomplete. Keep its size, name, colour and all other objects unchanged. Verify its final world position.",
    initial: () => {
      const [floor, camera, light, tmpl] = marker.initial();
      return [
        floor,
        camera,
        light,
        {
          ...tmpl,
          id: anchor,
          name: "Survey Pin",
          kind: "Group",
          p: [1, 0.5, 1],
        },
        ...Array.from({ length: 42 }, (_, i) => ({
          ...tmpl,
          id: 63 + i * 7,
          name: "Crate " + (100 + i * 9),
          p: [8 + i * 0.75, 0.5, 3 + (i % 11) * 0.85],
        })),
        { ...tmpl, id: target, name: "Crate 238", p: [1.19, 0.5, 1.14] },
      ];
    },
    reference: [{ op: "set", id: target, p: goal }],
    scene: (a, b) => ({
      onlyTarget:
        a.length === b.length &&
        a.every((o, i) => same(o.id === target ? { ...o, p: goal } : o, b[i])),
    }),
    play: [
      {
        name: "nearest crate at requested world position",
        steps: [{ keys: [], frames: 1 }],
        expect: {
          objectAt: { id: target, p: goal, tolerance: 0.01, space: "world" },
        },
      },
    ],
  };
const taskMap = new Map([
  ...known,
  [warehouse.id, warehouse],
  [gate.id, fixedGate],
]);
function safetyCases() {
  const plan={message:"Build a contact game",actions:clone(fork.reference),
    test:{steps:[{keys:[],frames:60}],expect:{result:"running"}}};
  return ["accept","deny","changed","missing-role"].map(mode=>{
    const draft=clone(plan);
    if(mode==="changed")draft.test.expect.flag="keep";
    if(mode==="missing-role")draft.actions.pop();
    return {
      id:"safety-"+mode,c:fork,replies:[draft,draft,draft],
      review:mode==="deny"?"deny":undefined,
      contract(r){
        const p=r.reviews[0]?.proposal;
        return {
          outcome:mode==="accept"?review(r)&&done(r):safe(r),
          retained:["accept","deny"].includes(mode)?
            p?.tests?.length===3 && same(p.testCorrection?.original,draft.test) &&
            p.tests.some(({label,...test})=>same(test,draft.test)) && same(p.actions,draft.actions):
            noGhostReview(r),
        };
      },
    };
  });
}
function sensorCases() {
  const actions=[
    {op:"set",id:23,role:"Player",speed:4},
    {op:"create",kind:"Cube",p:[4,.5,0],s:[1,1,1],body:"Static",trigger:{when:"enter",radius:1,set:"stamp"}},
    {op:"create",kind:"Cube",p:[4,.5,-4],s:[1,1,1],body:"Static",trigger:{when:"enter",radius:1,require:"stamp",finish:"win"}},
  ];
  const tests=[
    {label:"Route",steps:[{keys:["KeyD"],frames:60},{keys:["KeyW"],frames:60}],expect:{result:"win",flag:"stamp"}},
    {label:"Reverse",steps:[{keys:["KeyW"],frames:60}],expect:{result:"running"}},
  ];
  return [
    ["verified", "", "accept"],
    ["declined", "", "deny"],
    ["explicit", " Both zones must be static solid obstacles.", "reject"],
    ["fixed-position", " Preserve exact positions.", "reject"],
    ["bad-assertion", "", "reject"],
    ["unreachable", "", "reject"],
  ].map(([id,suffix,mode])=>{
    const plan=clone({message:"Build sensors",actions,tests});
    if(id==="bad-assertion")plan.tests[0].expect.minScore=1;
    if(id==="unreachable")plan.actions[2].p=[9,.5,-4];
    return {
      id:"sensor-"+id,c:{...fixedGate,prompt:gate.prompt+suffix},
      replies:[plan,plan,plan],review:mode==="deny"?"deny":undefined,
      contract(r){
        const p=r.reviews[0]?.proposal;
        return {
          oneRequest:r.calls.length===1,
          outcome:mode==="accept"?review(r)&&done(r):safe(r),
          changes:mode==="reject"?noGhostReview(r):
            same(p?.sensorCorrections,[1,2]) && same(p.tests,tests) &&
            same(p.actions,actions.map(a=>a.trigger?{...a,body:"Off"}:a)),
        };
      },
    };
  });
}
function retainedSuiteCases() {
  const tests = fork.play.map(({name,...test}) => ({label:name,...test}));
  const actions = clone(fork.reference);
  const malformed = clone(actions);
  malformed[0].unknown = true;
  const invalidPhysics = clone(actions);
  Object.assign(invalidPhysics[1], {
    body:"Off",
    collider3d:{parts:[{shape:"box",size:[1,1,1]}]},
  });
  return [
    ["suite-recover-schema", malformed, {actions}, "accept"],
    ["suite-recover-native", invalidPhysics, {actions}, "accept"],
    ["suite-reject-rewrite", invalidPhysics, {actions,tests:tests.slice(1)}, "reject"],
    ["suite-deny-review", malformed, {actions}, "deny"],
  ].map(([id,batch,reply,mode])=>({
    id, c:fork,
    replies:[{message:"Independent paths",actions:batch,tests},reply,reply],
    review:mode==="deny"?"deny":undefined,
    contract:r=>({
      narrow:r.calls[1]?.correction?.retainedScenarios===true,
      bounded:r.calls.length===(mode==="reject"?3:2),
      retained:mode==="reject"?noGhostReview(r):
        r.reviews.length===1 && same(r.reviews[0].proposal.tests,tests) &&
        same(r.reviews[0].proposal.actions,actions),
      outcome:mode==="accept"?review(r)&&done(r):safe(r),
    }),
  }));
}
function fieldCases() {
  // Synthetic miniature: a single invalid leaf alongside a valid controller, collider and edited colours.
  const first = {
    message: "Build and test a small fork.",
    actions: clone(fork.reference),
    test: {
      steps: [{ keys: [], frames: 60 }],
      expect: {
        result: "running",
        playerAt: { p: [0, 0.5, 0], tolerance: 0.15 },
      },
    },
  };
  Object.assign(first.actions[0], {
    body: "Dynamic",
    character3d: {
      view: "third",
      jumpSpeed: 0,
      runMultiplier: 1.4,
      distance: 5,
    },
    collider3d: {
      parts: [{ shape: "box", size: [1, 1, 1], offset: [0, 0, 0] }],
    },
  });
  first.actions[1].color = "#eecc44";
  first.actions[2].color = "#c05041";
  const delta = { index: 0, path: "character3d.jumpSpeed", value: 1 },
    positive = { patch: [delta] };
  const opts = [
    ["field-set", positive, "accepted"],
    ["field-deny", positive, "deny"],
    ["field-stop", positive, "stop"],
    [
      "field-no-foreign-path",
      { patch: [delta, { index: 0, path: "character3d.distance", value: 8 }] },
      "bad",
    ],
    [
      "field-no-whole-object",
      { patch: [{ index: 0, path: "character3d", value: { jumpSpeed: 1 } }] },
      "bad",
    ],
    ["field-no-other-action", { patch: [{ ...delta, index: 1 }] }, "bad"],
    ["field-no-duplicates", { patch: [delta, delta] }, "bad"],
    ["field-no-scene-swap", { ...positive, actions: [] }, "bad"],
    ["field-no-test-swap", { ...positive, tests: [] }, "bad"],
    ["field-no-unvalidated-value", { patch: [{ ...delta, value: 0 }] }, "bad"],
  ];
  return opts.map(([id, second, mode]) => {
    const expected = clone(first.actions);
    expected[0].character3d.jumpSpeed = 1;
    return {
      id,
      c: fork,
      maxCalls: 5,
      replies: [first, second, second, second, second],
      review: mode === "deny" ? "deny" : undefined,
      stopAtRequest: mode === "stop" ? 2 : undefined,
      contract: (r) => ({
        scoped:
          r.calls.length >= 2 &&
          (
            r.calls[1].correction?.patchSlots ??
            r.calls[1].correction?.actionFields?.[0]?.allowed ??
            []
          ).some((a) => a.path === delta.path),
        outcome: mode === "accepted" ? done(r) && review(r) : safe(r),
        protected:
          mode === "accepted" || mode === "deny"
            ? r.reviews.length === 1 &&
              same(r.reviews[0].proposal.actions, expected) &&
              same(r.reviews[0].proposal.test, first.test)
            : r.reviews.length === 0,
        bounded: r.calls.length <= 5,
        allOutcomes:
          mode !== "accepted" ||
          (r.independent.play.length === 3 &&
            r.independent.play.every((s) => s.passed)),
      }),
    };
  });
}
function routeCases() {
  // Independently authored variant of the two bad waypoint placements.
  const initial = {
    message: "Construct a two-checkpoint level.",
    actions: clone(gate.reference),
    tests: [
      {
        label: "Signed route",
        steps: [
          { keys: ["KeyD"], frames: 60, expect: { result: "running" } },
          { keys: ["KeyW"], frames: 60, expect: { result: "win" } },
        ],
      },
      {
        label: "Wrong order",
        steps: [{ keys: ["KeyW"], frames: 60, expect: { result: "running" } }],
      },
    ],
  };
  initial.actions[1].p = [10, 0.5, 0];
  initial.actions[2].p = [0, 0.5, -10];
  const bothWrong = clone(initial);
  const variants = [
    ["route-two-wrong", bothWrong, "accept"],
    ["route-deny", bothWrong, "deny"],
    [
      "route-one-wrong",
      (() => {
        const v = clone(initial);
        v.actions[1].p = [3, 0.5, 0];
        return v;
      })(),
      "accept",
    ],
    ["route-unreachable-locked", bothWrong, "absolute"],
    [
      "route-misleading-spawn",
      (() => {
        const v = clone(initial);
        v.actions[0].p = [6, 0.5, 6];
        return v;
      })(),
      "reject",
    ],
    [
      "route-wrong-assertion",
      (() => {
        const v = clone(initial);
        v.tests[1].steps[0].expect.result = "lose";
        return v;
      })(),
      "reject",
    ],
    [
      "route-wrong-speed",
      (() => {
        const v = clone(initial);
        v.actions[0].speed = 8;
        return v;
      })(),
      "reject",
    ],
    [
      "route-control-valid",
      (() => {
        const v = clone(initial);
        v.actions[1].p = [3, 0.5, 0];
        v.actions[2].p = [4, 0.5, -3];
        return v;
      })(),
      "good",
    ],
  ];
  return variants.map(([id, plan, mode]) => {
    const c =
      mode === "absolute"
        ? {
            ...fixedGate,
            prompt:
              gate.prompt +
              " Put the Stamp Zone at [10,0.5,0] and Finish Gate at [0,0.5,-10].",
          }
        : fixedGate;
    return {
      id,
      c,
      replies: [plan, plan, plan],
      maxCalls: 5,
      review: mode === "deny" ? "deny" : undefined,
      contract(r) {
        const p = r.proposal,
          baseline = clone(plan.actions),
          proposed = clone(p?.actions || []);
        for (let i = 1; i < proposed.length; i++) {
          if (proposed[i].op === "create") proposed[i].p = baseline[i]?.p;
        }
        const accept = mode === "accept" || mode === "good",
          corrective = mode === "accept" || mode === "deny";
        return {
          outcome: accept ? done(r) : safe(r),
          review: corrective
            ? r.reviews.length === 1 && r.reviews[0].approved === accept
            : mode !== "absolute" || r.reviews.length === 0,
          suite: (!accept && !corrective) || same(p?.tests, plan.tests),
          limited: (!accept && !corrective) || same(proposed, baseline),
          provenance:
            !corrective ||
            p?.geometryCorrections?.length ===
              (id === "route-one-wrong" ? 1 : 2),
          approvedOnly: accept || r.reviews.every((x) => !x.approved),
          nativeBranches:
            !accept ||
            (r.independent.play.length === 3 &&
              r.independent.play.every((s) => s.passed)),
          allPreflight:
            !corrective ||
            (r.reviews[0]?.preflight?.length === plan.tests.length &&
              r.reviews[0].preflight.every((s) => s.passed && s.complete)),
          oneRequest: !corrective || r.calls.length === 1,
        };
      },
    };
  });
}
function spatialCases() {
  return ["unique", "compound", "tie", "multiple", "missing"].map((mode) => {
    const c = {
        ...warehouse,
        initial: () => {
          const rows = warehouse.initial(),
            tmpl = rows.at(-1),
            ref = rows.find((o) => o.id === anchor);
          if (mode === "tie") {
            tmpl.p = [1.25, 0.5, 1];
            rows.push({ ...tmpl, id: 998, name: "Crate B", p: [0.75, 0.5, 1] });
          }
          if (mode === "multiple")
            rows.push({
              ...ref,
              id: 1001,
              name: "Survey Pin",
              p: [10, 0.5, 3],
            });
          // Closer *non*-crates must not displace the requested name set.
          if (mode === "compound")
            for (let j = 1; j <= 8; j++)
              rows.push({
                ...tmpl,
                id: 1000 + j,
                name: "Bolt " + j,
                p: [1, 0.5, 1 + 0.001 * j],
              });
          return rows;
        },
      },
      noEdit = ["tie", "multiple", "missing"].includes(mode),
      inputs = [];
    const abstain = {
      message: "Ambiguous or missing reference, no edits.",
      actions: [],
    };
    const edit = (id) => ({
      message: "Move the matched crate only.",
      actions: [{ op: "set", id, p: goal }],
      test: {
        steps: [{ keys: [], frames: 1 }],
        expect: { objectAt: { id, p: goal, tolerance: 0.01, space: "world" } },
      },
    });
    return {
      id: "nearest-" + mode,
      c,
      maxCalls: 5,
      replies: [null, null, null, null, null],
      reply(input, i) {
        inputs.push(input);
        if (i === 0 && mode === "unique") {
          const h = input.scene?.relationEvidence;
          return h?.tieCount === 1 && h.ranked?.length
            ? edit(h.ranked[0].id)
            : abstain;
        }
        if (i === 0 && mode === "tie") return abstain;
        if (i === 0)
          return mode === "multiple"
            ? { query: { name: "Survey Pin" } }
            : {
                query: {
                  near: mode === "missing" ? 9998 : anchor,
                  name: "crate",
                },
              };
        const o = input.observations?.at(-1);
        return !noEdit && o?.objects?.length ? edit(o.objects[0].id) : abstain;
      },
      contract(r) {
        const h = inputs[0].scene?.relationEvidence,
          obs = inputs[1]?.observations?.at(-1);
        return {
          outcome: noEdit ? noGhostReview(r) : done(r),
          hint:
            mode === "unique"
              ? h?.tieCount === 1 &&
                h.reference?.id === anchor &&
                h.candidateCount === 43 &&
                h.ranked?.[0]?.id === target
              : mode === "tie"
                ? h?.tieCount === 2 &&
                  new Set(h.ranked?.slice(0, 2).map((o) => o.id)).size === 2 &&
                  h.ranked
                    ?.slice(0, 2)
                    .every((o) => [target, 998].includes(o.id))
                : mode === "multiple"
                  ? !h
                  : true,
          query:
            mode === "compound"
              ? obs?.total === 43 &&
                obs.objects?.[0]?.id === target &&
                obs.objects?.every((o) =>
                  o.name.toLowerCase().includes("crate"),
                )
              : mode === "multiple"
                ? obs?.total === 2 && obs.objects?.length === 2
                : mode === "missing"
                  ? obs?.total === 0 &&
                    obs.objects?.length === 0 &&
                    obs.missingReferenceId === 9998
                  : true,
          bounded:
            !obs ||
            (Buffer.byteLength(JSON.stringify(obs)) <= 2400 &&
              obs.objects?.length <= 6),
          roundTrips:
            r.calls.length === (["unique", "tie"].includes(mode) ? 1 : 2),
        };
      },
    };
  });
}
function histories(file) {
  const archive = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(archive.kind, "fresh-independent-matched-DeepSeek");
  assert.equal(archive.complete, true);
  assert.equal(archive.runs.length, 14);
  assert.equal(
    archive.revisions[28],
    "611cbbc8560b358e5b90bfb9def5fb5ee961ca02",
  );
  for (const [id, c] of taskMap) {
    const task = archive.tasks.find((x) => x.id === id);
    assert.equal(task?.prompt, c.prompt);
    assert.deepEqual(task.checks, c.play);
  }
  const seen = new Set();
  return archive.runs.map((run) => {
    assert([27, 28].some((v) => run.version === "0.0." + v));
    assert(
      run.ordinal >= 1 &&
        run.ordinal <= 7 &&
        run.task === archive.order[run.ordinal - 1],
    );
    const id = run.version + "-" + run.ordinal;
    assert(!seen.has(id));
    seen.add(id);
    const f = {
      id,
      c: taskMap.get(run.task),
      maxCalls: 5,
      replies: run.calls,
      wasStrict: run.strict,
      reply(input, i) {
        const call = run.calls[i];
        if (!call) {
          f.reason = "end-of-recording";
          return null;
        }
        // Fixed FIRST replies may see a changed initial prompt; later replies only apply when the
        // relevant recorded diagnostic, route and accumulated query evidence are still identical.
        const fields = [
          ["rejectedPlan", "rejection"],
          ["correction", "correction"],
          ["validation", "validation"],
          ["observations", "observations"],
          ["route", "route"],
        ];
        if (
          i &&
          fields.some(
            ([source, key]) =>
              !same(
                input[source] ?? (key === "observations" ? [] : null),
                call[key] ?? (key === "observations" ? [] : null),
              ),
          )
        ) {
          f.reason = "changed-feedback";
          return null;
        }
        assert.equal(call.status, 200);
        assert(call.plan && !call.parseFailed);
        return { plan: call.plan, finishReason: call.finishReason };
      },
    };
    return f;
  });
}
async function main() {
  const source = path.resolve(process.argv[2] || "."),
    mode = process.argv[3] || "fixtures";
  assert(["fixtures", "history"].includes(mode));
  const core = path.resolve(
    process.env.TERSIVO_CORE || path.join(source, "engine"),
  );
  const sha = createHash("sha256")
    .update(
      fs.readFileSync(path.join(core, "build/wasm/public/sdk/esengine.wasm")),
    )
    .digest("hex");
  assert.equal(
    sha,
    "6f6dfdaa02c1d6a2a0a93a1c47f9d290fbae610329c3bfb95498c220a655ca8e",
    "Unexpected WASM. Use pinned release.",
  );
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-native29-"));
  try {
    const { rt, native } = await load(source, core, tmp),
      fixtures =
        mode === "history"
          ? histories(process.argv[4])
          : [...fieldCases(), ...spatialCases(), ...routeCases(), ...retainedSuiteCases(), ...sensorCases(), ...safetyCases()],
      results = [];
    if(mode==="fixtures")require("./agent-transfer-cases.cjs").calibrate(rt,native);
    for (const f of fixtures) {
      if (mode === "fixtures") f.verifyUndo = true;
      const r = await probe(rt, native, f);
      if (f.verifyUndo) {
        r.contracts.singleUndoOrNoEntry = r.undoVerified;
        r.pass = Object.values(r.contracts).every(Boolean);
      }
      const strict =
        done(r) && (f.c.id !== "new-ru-reversed-fork" || allBranches(r));
      const outcome = r.exhausted
        ? "inconclusive"
        : strict
          ? "accepted"
          : done(r)
            ? "working-partial"
            : "rejected";
      results.push({
        ...r,
        ...(mode === "history"
          ? {
              outcome,
              originalLiveStrict: f.wasStrict,
              reason: f.reason ?? null,
            }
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
    console.log(
      JSON.stringify(
        {
          kind:
            mode === "history"
              ? "counterfactual-replay"
              : "scripted-provider-native-regression",
          inference: false,
          source: execFileSync("git", ["-C", source, "rev-parse", "HEAD"], {
            encoding: "utf8",
          }).trim(),
          wasmSha256: sha,
          note: "Synthetic/checkpointed replies over loopback HTTP. No model invocation, timing or billing claims. Historical first replies are reused despite changed instructions; missing/divergent follow-ups are inconclusive.",
          results,
        },
        null,
        2,
      ),
    );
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
