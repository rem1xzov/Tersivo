import { prepareTerminalTest } from "./terminal-test";
import { checkCollection, earlyFinish, routeCandidate } from "./plan-gameplay";
import {repairContext} from "./scene-delta";
import { repairTargets, focusedReport } from "./repair-evidence";
import { proposalIssues } from "./proposal-diagnostic";
import {checkSemanticProxies} from "./semantic-catalog";
import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { sectionCorrection, completeSection } from "./proposal-correction";
import { parseProposal, repair, framesOf } from "./autonomous-plan";
import {
  checkedConfig,
  InvalidPlanResponse,
  LIMITS,
} from "./autonomous-provider";
const stepAside = () => new Promise<void>((r) => setImmediate(r));
const safeError = (e, input?:unknown) =>
  e instanceof z.ZodError
    ? ("Invalid proposal: " + proposalIssues(e.issues,input)
        .map(i=>i.path+" "+i.detail).join("; ")).slice(0,240)
    : String(e?.message || "Agent operation failed.").slice(0, 260);
// Waypoints address the built-in player directly. Key input alone can also
// drive scripts, so only infer movement for unscripted finish zones.
function missingPlayer(rows, tests) {
  if (rows.some(row => row.role === "Player")) return false;
  const finishZone = rows.some(row => row.trigger?.finish) && !rows.some(row => row.script);
  return tests.some(test => test && (test.expect?.playerAt || test.steps.some(step =>
    step.moveTo || step.expect?.playerAt ||
    (finishZone && step.keys?.some(key => /^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(key)))
  )));
}
function scopeFor(actions, starting) {
  const edits = new Map<number, Set<string>>(),
    kinds = new Set<string>();
  for (const a of actions) {
    if (a.op === "create") {
      kinds.add(a.kind);
      continue;
    }
    if (!starting.has(a.id))
      throw Error(
        "Initial edits must reference an existing object, not a guessed new ID.",
      );
    const old = edits.get(a.id) ?? new Set<string>();
    Object.keys(a)
      .filter((k) => k !== "op" && k !== "id")
      .forEach((k) => old.add(k));
    edits.set(a.id, old);
  }
  return {
    editable: [...edits].map(([id, f]) => ({ id, fields: [...f] })),
    createKinds: [...kinds],
    deleteIds: [],
  };
}
const hasScript = (a: any) => Object.hasOwn(a, "script");
function scriptPermission(actions: any[], enabled: boolean) {
  if (!enabled && actions.some(hasScript))
    throw Error(
      "Enable sandboxed scripts for this run before requesting code.",
    );
  if (actions.reduce((n, a) => n + (a.script?.length ?? 0), 0) > 8000)
    throw Error("Script edit budget exceeded.");
}
function allowedRepair(actions, scope, origin, created, scriptIds) {
  for (const a of actions) {
    if (Object.hasOwn(a, "terrain"))
      throw Error("Terrain changes require a new reviewed plan.");
    // A repair may revise only an originally proposed script slot, not introduce more code.
    if (hasScript(a) && (a.op !== "set" || !scriptIds.has(a.id)))
      throw Error(
        "Repair would write a script outside the approved script scope.",
      );
    if (a.op === "create") {
      if (!scope.createKinds.includes(a.kind))
        throw Error("Repair would create a kind outside the approved scope.");
    } else if (origin.has(a.id)) {
      const f = scope.editable.find((x) => x.id === a.id)?.fields || [];
      if (
        Object.keys(a).some((k) => k !== "id" && k !== "op" && !f.includes(k))
      )
        throw Error(
          "Repair would edit an object or field outside the approved scope.",
        );
    } else if (!created.has(a.id))
      throw Error("Repair references an unknown object.");
    // Reparenting can indirectly change descendants; don't introduce new parent links on repairs.
    if (Object.hasOwn(a, "parent"))
      throw Error("Reparenting requires a new manual review.");
  }
}
export const idleAgentStatus = () => ({
  id: null,
  revision: 0,
  phase: "idle",
  provider: null,
  attempt: 0,
  stage: null,
  actionsUsed: 0,
  limits: { ...LIMITS },
  usage: { calls: 0, reportedCalls: 0, inputTokens: 0, outputTokens: 0 },
  proposal: null,
  events: [],
  history: [],
  report: null,
  error: null,
  committed: false,
});
const active = (p) =>
  ["planning", "review", "applying", "testing", "repairing"].includes(p);
// All OS/scene boundaries are injected; the only mutable object the model can access before
// commit is a disposable engine scene. No model output controls a URL, path or test runner; reviewed script bodies use only the game VM.
export function createAutonomousAgent(io) {
  let current = null,
    state: any = idleAgentStatus();
  const status = () => {
    if (current && !io.unchanged(current.base)) {
      const r = current;
      r.abort.abort();
      end(r, "failed", "The scene changed. Nothing was committed.");
    }
    return structuredClone(state);
  };
  function note(r, phase, detail) {
    if (current !== r) return;
    state.phase = phase;
    state.events.push({
      seq: state.events.length + 1,
      phase,
      detail: String(detail).slice(0, 240),
      at: Date.now(),
    });
    io.observe?.(phase, state);
  }
  function fence(r) {
    if (current !== r || r.abort.signal.aborted) throw Error("Run stopped.");
    if (!io.unchanged(r.base))
      throw Error("The scene changed. Nothing was committed.");
  }
  function end(r, phase, msg) {
    if (current !== r) return;
    clearTimeout(r.reviewTimer);
    state.error = phase === "failed" ? msg : null;
    note(r, phase, msg);
    current = null;
  }
  async function model(r, kind, data) {
    fence(r);
    if (state.usage.calls >= LIMITS.calls)
      throw Error("Model call limit reached.");
    state.usage.calls++;
    const response = await io.model(r.cfg, kind, data, r.abort.signal, (u) => {
      if (current !== r || !u) return;
      state.usage.reportedCalls++;
      state.usage.inputTokens += u.inputTokens;
      state.usage.outputTokens += u.outputTokens;
    });
    fence(r);
    return response;
  }
  async function plan(r) {
    try {
      let rejectedPlan, p, scope, probe, fixedTests, route, waypointWarning;
      let lastRejection;
      let section: ReturnType<typeof sectionCorrection>;
      const testsOf = plan => ({
        final: plan.test,
        checkpoints: plan.stages?.map(stage => stage.test ?? null) ?? [],
      });
      for (;;) {
        let data;
        try {
          data = await model(r, "plan", {
            request: r.cfg.prompt,
            scriptAuthoring: r.scriptAuthoring,
            scene: io.context(
              r.base.rows,
              r.cfg.prompt,
              rejectedPlan ? { compact: true } : undefined,
            ),
            ...(route ? { route } : {}),
            ...(fixedTests ? { fixedTests } : {}),
            ...(section ? { correction: section.hint } : {}),
            ...(rejectedPlan ? { rejectedPlan } : {}),
          });
        } catch (e) {
          fence(r);
          if (
            !(e instanceof InvalidPlanResponse) ||
            state.usage.calls >= LIMITS.calls
          )
            throw e;
          if (route || rejectedPlan?.code === "invalid_json") throw e;
          rejectedPlan = {
            phase: "response",
            code: "invalid_json",
            detail: safeError(e),
          };
          note(
            r,
            "planning",
            "The response was invalid. Requesting a corrected proposal.",
          );
          continue;
        }
        if (Array.isArray(data?.actions) && data.actions.length === 0)
          throw Error(
            "Model proposed no actions. " +
              String(data.message || "").slice(0, 160),
          );
        let validation = {
          phase: "schema",
          code: "invalid_proposal",
          stage: 0,
        };
        try {
          if (section) data = completeSection(section,data);
          p = parseProposal(data, r.cfg.prompt, r.base.rows, r.base.next);
          // Validate the original frame budget first. Never normalize a pinned retry.
          if (!fixedTests && !route) {
            try {
              prepareTerminalTest(p.test);
              for (const stage of p.stages ?? []) if (stage.test) prepareTerminalTest(stage.test);
            } catch (error) {
              validation.code = "terminal_conflict";
              throw error;
            }
          }
          if (fixedTests && JSON.stringify(testsOf(p)) !== JSON.stringify(fixedTests))
            throw Error("Keep fixed tests and checkpoint positions unchanged.");
          if (route && (p.stages || JSON.stringify(p.actions) !== JSON.stringify(route.actions) ||
              JSON.stringify(p.test.expect) !== JSON.stringify(route.expect) ||
              p.test.steps.some(s => s.expect || s.moveTo) || framesOf(p.test) > route.maxFrames))
            throw Error("Change only route keys and frames within the original duration.");
          scope = scopeFor(p.actions, r.origin);
          scriptPermission(p.actions, r.scriptAuthoring);
          // Structural preflight does not run unapproved scripts. Only scratch rows change.
          validation = { phase: "preflight", code: "invalid_edit", stage: 0 };
          probe = io.stage(r.base);
          for (const [index, s] of (
            p.stages ?? [{ actions: p.actions }]
          ).entries()) {
            validation.stage = index + 1;
            probe.batch(s.actions);
            const rows = probe.rows();
            const tests = [s.test, ...(index + 1 === (p.stages?.length ?? 1) ? [p.test] : [])];
            if (missingPlayer(rows, tests)) {
              fixedTests = testsOf(p);
              validation.code = "missing_player";
              throw Error("Movement needs a Player. Include the requested role edit in the full proposal for Review.");
            }
            if (rows.length > LIMITS.objects)
              throw Error(
                "Proposed edits exceed the 256-object playtest limit.",
              );
          }
          const candidate = probe.rows();
          const conflict = earlyFinish(r.base.rows,candidate);
          if (conflict !== undefined) {
            fixedTests = testsOf(p);
            validation.code = "early_finish";
            throw Error("Finish zone on #" + conflict + " activates before role contact. Remove duplicate finish or use a separate intentional zone.");
          }
          if (!p.stages && !candidate.some(o => o.script) &&
              p.test.steps.some(s => s.moveTo && ["win","lose"].includes(s.expect?.result ?? p.test.expect?.result))) {
            r.previewFrames = (r.previewFrames ?? 0) + framesOf(p.test);
            waypointWarning = io.test(candidate,p.test).testIssue;
            fence(r);
          }
          if (!fixedTests && (route || routeCandidate(p,candidate))) {
            r.previewFrames = (r.previewFrames ?? 0) + framesOf(p.test);
            const preview = io.test(candidate,p.test);
            fence(r);
            if (!preview.passed || preview.complete === false) {
              if (route || section) {
                validation.code = "fixed_route_failed";
                throw Error("Corrected route still fails.");
              }
              route = {actions:p.actions,expect:p.test.expect,maxFrames:framesOf(p.test),failedSteps:p.test.steps};
              validation.code = "failed_route";
              throw Error("Route failed. Return the same actions and expectation with corrected keys within maxFrames.");
            }
          }
          break;
        } catch (e) {
          fence(r);
          if (["terminal_conflict","fixed_route_failed"].includes(validation.code) || state.usage.calls >= LIMITS.calls || (route && validation.code !== "failed_route")) throw e;
          if (!section && !route && !fixedTests && e instanceof z.ZodError)
            section = sectionCorrection(data);
          rejectedPlan = { ...validation, detail: safeError(e,data),
            ...(e instanceof z.ZodError ? {fields:proposalIssues(e.issues,data)} : {}) };
          // Compare rejected work, not the wording of a valid human-facing message.
          // Keep the rejection itself in the key: a new failure on the same shape is progress.
          const candidate = data && typeof data === "object" && !Array.isArray(data) &&
            typeof data.message === "string" && data.message.trim() && data.message.trim().length <= 900
            ? { ...data, message: "" } : data;
          const rejection = { candidate, issue: rejectedPlan };
          if (lastRejection && isDeepStrictEqual(lastRejection, rejection)) {
            note(r, "planning", rejectedPlan.detail);
            throw Error("The model repeated the rejected proposal. No further request was sent.");
          }
          lastRejection = rejection;
          note(
            r,
            "planning",
            "The proposal failed validation. Requesting a corrected proposal.",
          );
        } finally {
          probe?.close();
          probe = null;
        }
      }
      fence(r);
      state.proposal = { ...p, scope };
      if (r.autoApply && !section && !waypointWarning && !route && !fixedTests && !p.actions.some(hasScript)) {
        note(
          r,
          "applying",
          "Auto enabled: running validated edits and their fixed test on a disposable scene.",
        );
        await execute(r);
        return;
      }
      note(r, "review", waypointWarning ? waypointWarning.message : section
        ? "Review the corrected proposal before applying." : route || fixedTests
        ? "Review the corrected movement plan and its fixed tests before applying."
        : "Review exact edits, test and permitted repairs.");
      r.reviewTimer = setTimeout(() => {
        if (current === r && state.phase === "review") {
          r.abort.abort();
          end(
            r,
            "stopped",
            "Approval expired. No live changes were committed.",
          );
        }
      }, LIMITS.reviewTimeoutMs);
      r.reviewTimer.unref?.();
    } catch (e) {
      end(r, "failed", safeError(e));
    }
  }
  async function execute(r) {
    let stage;
    try {
      fence(r);
      stage = io.stage(r.base);
      const proposal = state.proposal,
        stages = proposal.stages ?? [
          { label: "Build", actions: proposal.actions },
        ],
        multi = !!proposal.stages,
        reached = [],
        all = [],
        created = new Set<number>(),
        scriptIds = new Set<number>(),
        authored = new Map<number, string>();
      let reserved = proposal.actions.length,
        checkpointTests = [],
        simulationFrames = r.previewFrames ?? 0,
        scriptCharsUsed = 0;
      function entry(actions) {
        const e: any = {
          attempt: ++state.attempt,
          actions: structuredClone(actions),
          outcome: "pending",
        };
        if (multi && state.stage) e.stage = structuredClone(state.stage);
        state.history.push(e);
        return e;
      }
      async function apply(actions, e, repairing = false) {
        fence(r);
        note(r, "applying", "Applying proposed edits on a disposable scene.");
        await stepAside();
        fence(r);
        if (state.actionsUsed + actions.length + reserved > LIMITS.actions)
          throw Error("Action budget reached. Nothing was committed.");
        state.actionsUsed += actions.length;
        scriptPermission(actions, r.scriptAuthoring);
        // Bound cumulative code, including repairs; repeated replacement must not circumvent byte limits.
        scriptCharsUsed += actions.reduce(
          (n, a) => n + (a.script?.length ?? 0),
          0,
        );
        if (scriptCharsUsed > 16000)
          throw Error("Total script edit budget exceeded.");
        if (repairing)
          allowedRepair(
            actions,
            scopeFor(reached, r.origin),
            r.origin,
            created,
            scriptIds,
          );
        if (
          stage.rows().length +
            actions.filter((a) => a.op === "create").length >
          LIMITS.objects
        )
          throw Error("Proposed edits exceed the 256-object playtest limit.");
        const ids = stage.batch(actions);
        ids.forEach((x, i) => {
          if (x.op === "create") created.add(x.id);
          if (hasScript(actions[i])) {
            if (!repairing) scriptIds.add(x.id);
            authored.set(x.id, actions[i].script);
          }
        });
        all.push(...actions);
        e.outcome = "staged";
        e.validation = {
          phase: repairing ? "repair_batch" : "stage_batch",
          code: "valid",
          objects: stage.rows().length,
        };
      }
      async function check(e, checks) {
        // Always run the exact original assertions on the actual scratch game. A non-complete
        // simulation or failed checkpoint is never described as acceptance.
        for (const target of checks) {
          fence(r);
          note(
            r,
            "testing",
            target.final
              ? "Running the original approved inputs and assertions."
              : "Running an approved checkpoint test.",
          );
          await stepAside();
          fence(r);
          simulationFrames += framesOf(target.test);
          if (simulationFrames > LIMITS.frames * 5)
            throw Error("Simulation budget reached. Nothing was committed.");
          const rows = stage.rows();
          if (earlyFinish(r.base.rows, rows) !== undefined)
            throw Error("Repair would finish before role contact.");
          const report = checkCollection(rows, io.test(rows, target.test));
          fence(r);
          state.report = structuredClone(report);
          if (multi) {
            (e.checks ??= []).push({
              stage: target.stage,
              final: target.final,
              report: structuredClone(report),
            });
          }
          e.report = structuredClone(report);
          if (report.passed !== true || report.complete === false) {
            e.diagnostic =
              report.complete === false
                ? "Simulation did not complete. Inspect the classified diagnostic."
                : "One or more approved playtest assertions failed.";
            e.validation = {
              phase: "playtest",
              code:
                report.complete === false ? "incomplete" : "assertion_failed",
              stage: target.stage,
              failedChecks: Object.entries(report.checks ?? {})
                .filter(([, v]) => v === false)
                .map(([k]) => k),
            };
            if (report.testIssue) {
              e.validation = {...e.validation,...report.testIssue};
              e.diagnostic = report.testIssue.message;
              throw Error(e.diagnostic);
            }
            return target;
          }
          if (multi)
            note(
              r,
              "testing",
              target.final
                ? "Final acceptance test passed."
                : "Checkpoint test passed.",
            );
        }
        return null;
      }
      async function verify(e, checks) {
        let failed = await check(e, checks);
        if (!failed) return;
        for (;;) {
          fence(r);
          if (
            state.usage.calls >= LIMITS.calls ||
            state.actionsUsed + reserved >= LIMITS.actions
          )
            throw Error(
              e.diagnostic + " Repair budget exhausted; no live changes.",
            );
          note(r, "repairing", e.diagnostic);
          await stepAside();
          fence(r);
          let value;
          const approved = scopeFor(reached, r.origin),
            report = e.report ?? state.report,
            currentRows = stage.rows(),
            ids = [
              ...new Set(
                [
                  ...repairTargets(currentRows,failed.test,report),
                  ...authored.keys(),
                  ...approved.editable.map((x) => x.id),
                  ...[...created].reverse(),
                ].filter(Number.isSafeInteger),
              ),
            ];
          try {
            value = await model(r, "repair", {
              request: r.cfg.prompt,
              scriptAuthoring: r.scriptAuthoring,
              ...(authored.size
                ? {
                    authoredScripts: [...authored]
                      .slice(0, 8)
                      .map(([id, body]) => ({
                        id,
                        body: body.slice(0, 600),
                        omittedChars: Math.max(0, body.length - 600),
                      })),
                  }
                : {}),
              scene: repairContext(io.context(currentRows, r.cfg.prompt, {
                compact: true,
                ids,
              }),r.base.rows,currentRows,ids,r.base.revision),
              scope: approved,
              test: failed.test,
              ...(multi
                ? {
                    stage: state.stage,
                    finalTest: proposal.test,
                    checkpoints: checks
                      .filter((x) => !x.final)
                      .map((x) => ({ stage: x.stage, test: x.test })),
                  }
                : {}),
              report: focusedReport(report) ?? null,
              diagnostic: e.diagnostic,
              validation: e.validation,
              remainingActions: LIMITS.actions - state.actionsUsed - reserved,
            });
          } catch (error) {
            fence(r);
            if (!(error instanceof InvalidPlanResponse)) throw error;
            e.diagnostic = safeError(error);
            e.validation = { phase: "repair_response", code: "invalid_json" };
            continue;
          }
          const parsed = repair.safeParse(value);
          if (!parsed.success) {
            e.diagnostic = safeError(parsed.error,value);
            e.validation = { phase: "repair_schema", code: "invalid_proposal", fields:proposalIssues(parsed.error.issues,value) };
            continue;
          }
          const next = parsed.data.actions;
          e = entry(next);
          try {
            checkSemanticProxies(next,r.cfg.prompt);
            await apply(next, e, true);
          } catch (error) {
            fence(r);
            e.outcome = "rejected";
            e.diagnostic = safeError(error);
            e.validation = { phase: "repair_batch", code: "invalid_edit" };
            continue;
          }
          // Scratch rows (not the model's description) are the proof of a change.
          // A net-zero batch may even set a value and then restore it. Keep the failed
          // report; avoid repeating an identical simulation and give the remaining
          // scoped request actionable feedback rather than a second identical trace.
          if (isDeepStrictEqual(currentRows, stage.rows())) {
            all.splice(all.length - next.length, next.length);
            e.outcome = "unchanged";
            e.diagnostic = "The repair did not change the scene. Choose a different edit within the approved scope.";
            e.validation = { phase: "repair_batch", code: "unchanged_scene" };
            continue;
          }
          failed = await check(e, checks);
          if (!failed) return;
        }
      }
      for (const [i, s] of stages.entries()) {
        fence(r);
        reserved -= s.actions.length;
        reached.push(...s.actions);
        if (multi)
          state.stage = {
            index: i + 1,
            total: stages.length,
            label: s.label,
            kind: "build",
          };
        const e = entry(s.actions);
        try {
          await apply(s.actions, e);
        } catch (error) {
          fence(r);
          e.outcome = "rejected";
          e.diagnostic = safeError(error);
          e.validation = { phase: "stage_batch", code: "invalid_edit" };
          throw Error(e.diagnostic);
        }
        if (multi)
          note(
            r,
            "applying",
            "Stage passed structural validation on the disposable scene.",
          );
        if (s.test) {
          const target = { stage: i + 1, final: false, test: s.test };
          checkpointTests.push(target);
          await verify(e, [target]);
        }
        if (!multi)
          await verify(e, [{ stage: 1, final: true, test: proposal.test }]);
      }
      if (multi) {
        // Earlier levels of evidence must still hold against the finished game. Re-run
        // all checkpoints after the last stage or after any final repair, then the final test.
        state.stage = {
          index: stages.length,
          total: stages.length,
          label: "",
          kind: "regression",
        };
        const e = entry([]);
        e.outcome = "staged";
        await verify(e, [
          ...checkpointTests,
          { stage: stages.length, final: true, test: proposal.test },
        ]);
      }
      await stepAside();
      fence(r);
      // A test that was already green must not manufacture a live change or an Undo entry.
      if (isDeepStrictEqual(r.base.rows, stage.rows()))
        throw Error("The checks passed, but the proposed edits did not change the scene. Nothing was committed.");
      io.commit(r.base, all);
      state.committed = true;
      end(
        r,
        "done",
        "Approved playtest passed; changes committed in one undo step.",
      );
    } catch (e) {
      end(r, "failed", safeError(e));
    } finally {
      stage?.close();
    }
  }
  return {
    status,
    start(raw, history: any[] = []) {
      if (current) throw Error("Finish or stop the active run first.");
      const cfg = { ...checkedConfig(raw), history },
        base = io.capture();
      if (base.rows.length > LIMITS.objects)
        throw Error("Autonomous playtest supports at most 256 scene objects.");
      const u = new URL(cfg.url),
        r = {
          id: randomUUID(),
          autoApply: raw.autoApply === true,
          scriptAuthoring: raw.scriptAuthoring === true,
          base,
          cfg,
          origin: new Set(base.rows.map((o) => o.id)),
          abort: new AbortController(),
        };
      current = r;
      state = {
        ...idleAgentStatus(),
        id: r.id,
        revision: base.revision,
        provider: {
          host: u.host,
          model: cfg.model,
          format: cfg.format,
          local: ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname),
        },
      };
      note(
        r,
        "planning",
        "Requesting a scoped plan from the selected provider.",
      );
      void plan(r);
      return status();
    },
    approve(a) {
      const r = current;
      if (
        !r ||
        a?.id !== r.id ||
        a?.revision !== state.revision ||
        state.phase !== "review"
      )
        throw Error("No matching plan awaiting review.");
      try {
        fence(r);
      } catch (e) {
        end(r, "failed", safeError(e));
        return status();
      }
      clearTimeout(r.reviewTimer);
      note(
        r,
        "applying",
        "User approved these edits, fixed test and bounded repairs.",
      );
      void execute(r);
      return status();
    },
    stop(a) {
      if (!current || current.id !== a?.id)
        throw Error("No matching active run.");
      const r = current;
      r.abort.abort();
      end(r, "stopped", "Stopped. No live changes were committed.");
      return status();
    },
  };
}
