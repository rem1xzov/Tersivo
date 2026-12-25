import {hasExtraGoal} from "./playtest-spec";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { editAction, playtestShape } from "./harness-schema";
import { checkedConfig, LIMITS } from "./autonomous-provider";
const stepAside = () => new Promise<void>((r) => setImmediate(r));
const action = editAction.refine(
  (a) =>
    a.op !== "delete" &&
    (a.op !== "set" || Object.keys(a).length > 2),
  "Only create/set edits are allowed.",
);
const fields = {
  message: z.string().trim().min(1).max(900),
  actions: z.array(action).min(1).max(LIMITS.actions),
};
const testSpec = z
  .object(playtestShape)
  .strict()
  .refine(
    (t) => t.steps.reduce((n, s) => n + s.frames, 0) <= 240,
    "At most 240 frames",
  )
  .refine(
    (t) =>
      !!(
        t.expect?.result === "win" ||
        t.expect?.result === "lose" ||
        (t.expect?.minScore ?? 0) > 0 ||
        t.expect?.flag ||
        t.expect?.meter || hasExtraGoal(t.expect)
      ),
    "Test needs an observable gameplay goal.",
  );
const initial = z.object({ ...fields, test: testSpec }).strict(),
  repair = z.object(fields).strict();
const safeError = (e) =>
  e instanceof z.ZodError
    ? "Invalid proposal: " +
      e.issues
        .slice(0, 2)
        .map((i) => (i.path.join(".") || "plan") + " " + i.message)
        .join("; ")
        .slice(0, 220)
    : String(e?.message || "Agent operation failed.").slice(0, 260);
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
const hasScript = (a:any) => Object.hasOwn(a,"script");
function scriptPermission(actions:any[],enabled:boolean) {
  if(!enabled && actions.some(hasScript))
    throw Error("Enable sandboxed scripts for this run before requesting code.");
  if(actions.reduce((n,a)=>n+(a.script?.length??0),0)>8000) throw Error("Script edit budget exceeded.");
}
function allowedRepair(actions, scope, origin, created, scriptIds) {
  for (const a of actions) {
    // A repair may revise only an originally proposed script slot, not introduce more code.
    if(hasScript(a) && (a.op!=="set" || !scriptIds.has(a.id)))
      throw Error("Repair would write a script outside the approved script scope.");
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
    io.observe?.(phase,state);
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
      const data = await model(r, "plan", {
        request: r.cfg.prompt, scriptAuthoring:r.scriptAuthoring,
        scene: io.context(r.base.rows, r.cfg.prompt),
      });
      if (Array.isArray(data?.actions) && data.actions.length === 0)
        throw Error(
          "Model proposed no actions. " +
            String(data.message || "").slice(0, 160),
        );
      const p = initial.parse(data),
        scope = scopeFor(p.actions, r.origin);
      scriptPermission(p.actions,r.scriptAuthoring);
      let probe;
      try {
        probe = io.stage(r.base);
        probe.batch(p.actions);
        if (probe.rows().length > LIMITS.objects)
          throw Error("Proposed edits exceed the 256-object playtest limit.");
      } finally {
        probe?.close();
      }
      fence(r);
      state.proposal = { ...p, scope };
      if(r.autoApply && !p.actions.some(hasScript)){
        fence(r);
        note(r,"applying","Auto enabled: running validated edits and their fixed test on a disposable scene.");
        await execute(r);
        return;
      }
      note(r, "review", "Review exact edits, test and permitted repairs.");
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
        approved = proposal.scope,
        all = [],
        created = new Set<number>(),
        scriptIds = new Set<number>(),
        authored = new Map<number,string>();
      let next = proposal.actions;
      for (let attempt = 1; attempt <= LIMITS.calls; attempt++) {
        fence(r);
        state.attempt = attempt;
        note(r, "applying", "Applying proposed edits on a disposable scene.");
        await stepAside();
        fence(r);
        if (state.actionsUsed + next.length > LIMITS.actions)
          throw Error("Action budget reached. Nothing was committed.");
        state.actionsUsed += next.length;
        const entry: any = {
          attempt,
          actions: structuredClone(next),
          outcome: "pending",
        };
        state.history.push(entry);
        try {
          scriptPermission(next,r.scriptAuthoring);
          if (attempt > 1) allowedRepair(next, approved, r.origin, created, scriptIds);
          const ids = stage.batch(next);
          ids.forEach((x,i)=>{
            if(x.op==="create")created.add(x.id);
            if(hasScript(next[i])){
              if(attempt===1)scriptIds.add(x.id);
              authored.set(x.id,next[i].script);
            }
          });
          all.push(...next);
          entry.outcome = "staged";
          note(
            r,
            "testing",
            "Running the original approved inputs and assertions.",
          );
          await stepAside();
          fence(r);
          const report = io.test(stage.rows(), proposal.test);
          state.report = structuredClone(report);
          entry.report = structuredClone(report);
          if (report.passed === true) {
            await stepAside();
            fence(r);
            // This synchronous check+single transaction is the only mutation of the visible project.
            try {
              io.commit(r.base, all);
            } catch (e) {
              end(r, "failed", safeError(e));
              return;
            }
            state.committed = true;
            end(
              r,
              "done",
              "Approved playtest passed; changes committed in one undo step.",
            );
            return;
          }
          entry.diagnostic = report.complete===false
            ? "Simulation did not complete. Inspect the classified diagnostic."
            : "One or more approved playtest assertions failed.";
        } catch (e) {
          if (!active(state.phase) || current !== r) throw e;
          fence(r);
          if (entry.outcome === "pending") entry.outcome = "rejected";
          entry.diagnostic = safeError(e);
        }
        if (attempt === LIMITS.calls || state.actionsUsed >= LIMITS.actions)
          throw Error(
            entry.diagnostic + " Repair budget exhausted; no live changes.",
          );
        note(r, "repairing", entry.diagnostic);
        await stepAside();
        fence(r);
        let diagnostic = entry.diagnostic;
        for (;;) {
          const value = await model(r, "repair", {
            request: r.cfg.prompt, scriptAuthoring:r.scriptAuthoring,
            ...(authored.size ? {authoredScripts:[...authored].slice(0,8).map(([id,body])=>({id,body:body.slice(0,600),omittedChars:Math.max(0,body.length-600)}))} : {}),
            scene: io.context(stage.rows(), r.cfg.prompt),
            scope: approved,
            test: proposal.test,
            report: entry.report ?? null,
            diagnostic,
            remainingActions: LIMITS.actions - state.actionsUsed,
          });
          const parsed = repair.safeParse(value);
          if (parsed.success) {
            next = parsed.data.actions;
            break;
          }
          diagnostic = safeError(parsed.error);
          note(r, "repairing", diagnostic);
          if (state.usage.calls >= LIMITS.calls)
            throw Error(diagnostic + " No repair calls left.");
        }
      }
    } catch (e) {
      end(r, "failed", safeError(e));
    } finally {
      stage?.close();
    }
  }
  return {
    status,
    start(raw,history:any[]=[]) {
      if (current) throw Error("Finish or stop the active run first.");
      const cfg = {...checkedConfig(raw),history},
        base = io.capture();
      if (base.rows.length > LIMITS.objects)
        throw Error("Autonomous playtest supports at most 256 scene objects.");
      const u = new URL(cfg.url),
        r = {
          id: randomUUID(),
          autoApply:raw.autoApply===true,
          scriptAuthoring:raw.scriptAuthoring===true,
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
