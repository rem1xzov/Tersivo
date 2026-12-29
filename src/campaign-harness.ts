import {dependencyPage} from "./dependencies";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  graphShape,
  campaignTestSchema,
  projectPlanSchema,
} from "./campaign-schema";
import { requiredInputStep } from "./playtest-spec";
import { Game } from "./simulation";
import { compile } from "./compile";
import { Project } from "./project";
const error = (msg: string): never => {
  throw Error(msg);
};
const matchRev = (a: number, b: number) => {
  if (a !== b)
    error("Project revision changed. Read the graph and request a new plan.");
};
const needsEdit = (p: Project) => {
  if (p.active.backup) error("Stop playback first");
};
const objective = (o: any) =>
  !!((o.role && o.role !== "None") || o.trigger || o.door);
export function campaignGraph(p: Project, revision: number, input: any = {}) {
  const q = z.object(graphShape).strict().parse(input);
  if(q.revision!==undefined)matchRev(q.revision,revision);
  const doc = p.serialize(),
    map = new Map(doc.levels.map((l) => [l.id, l])),
    path: string[] = [],
    seen = new Set<string>();
  let it = doc.start;
  while (it && !seen.has(it) && map.has(it)) {
    path.push(it);
    seen.add(it);
    it = map.get(it).next;
  }
  const levels = doc.levels.map((l) => {
    const rs = l.objects,
      triggers = rs.filter((o) => o.trigger),
      objectiveRows = rs.filter(objective);
    return {
      id: l.id,
      name: l.name,
      next: l.next,
      mode: rs.some((o) => o.camera2d) ? "2d" : "3d",
      reachable: seen.has(l.id),
      objects: rs.length,
      players: rs.filter((o) => o.role === "Player").length,
      winningTriggers: triggers.filter((o) => o.trigger.finish === "win")
        .length,
      pickups: rs.filter((o) => o.role === "Pickup").length,
      objectiveCount: objectiveRows.length,
      goals: objectiveRows
        .filter((o) => o.trigger?.finish || o.trigger?.message)
        .slice(0, 2)
        .map((o) => ({
          id: o.id,
          name: o.name,
          message: o.trigger.message,
          result: o.trigger.finish,
        })),
    };
  });
  let page: any = undefined;
  if (q.level) {
    const l = map.get(q.level);
    if (!l) error("Unknown level");
    const rs = l.objects.filter(objective),
      offset = q.offset || 0,
      limit = q.limit || 12,
      end = Math.min(rs.length, offset + limit);
    page = {
      level: q.level,
      total: rs.length,
      offset,
      nextOffset: end < rs.length ? end : null,
      objects: rs
        .slice(offset, end)
        .map((o) => ({
          id: o.id,
          name: o.name,
          kind: o.kind,
          role: o.role,
          trigger: o.trigger,
          door: o.door,
        })),
    };
  }
  return {
    revision,
    id: doc.id,
    title: doc.title,
    menu: doc.menu,
    ui: doc.ui || [],
    start: doc.start,
    current: doc.current,
    path,
    cycle: it || null,
    levels,
    prefabs: p.info().prefabs.map(({roots,...p})=>roots ? {...p,roots:roots.slice(0,32),omittedRoots:Math.max(0,roots.length-32)} : p),
    ...(q.dependencies?{dependencies:dependencyPage(doc,q.dependencies)}:{}),
    ...(page ? { page } : {}),
  };
}
/** Engine equivalent of Start Game, not a GUI click or screenshot. Starts the same
 * Game and follows authored win links with a fresh scene like player.ts. */
export function campaignPlaytest(p: Project, raw: any) {
  needsEdit(p);
  const spec = campaignTestSchema.parse(raw),
    d = p.serialize(),
    levels = new Map(d.levels.map((l) => [l.id, l]));
  let game: Game | null = null,
    l: any = null,
    frames = 0,
    outcome = "running",
    why = "",
    failedStep: number | undefined,
    observed: any = null;
  const visited: string[] = [],
    events: any[] = [],
    deadline = performance.now() + 2400;
  const enter = (id: string) => {
    l = levels.get(id);
    if (!l) error("Unknown level");
    if (l.objects.length > 384 || l.objects.filter((o) => o.script).length > 4)
      error(
        "Campaign tests allow at most 384 objects and 4 scripts per played level",
      );
    const rows = structuredClone(l.objects);
    game = new Game(rows, compile(rows), true);
    visited.push(id);
    events.push({ event: "enter", level: id, frame: frames });
  };
  try {
    enter(d.start);
    for (const [index, s] of spec.steps.entries()) {
      if (outcome !== "running") {
        if (!requiredInputStep(s)) continue;
        failedStep = index + 1;
        why = `Input step ${index + 1} was not executed: the campaign already ended`;
        break;
      }
      if (s.level && l.id !== s.level) {
        failedStep = index + 1;
        why = `Input step ${failedStep} level did not match the running level`;
        break;
      }
      game!.keys = new Set(s.keys);
      for (let i = 0; i < s.frames; i++) {
        if (performance.now() > deadline)
          error("Campaign simulation time budget exceeded");
        game!.step(1 / 60);
        frames++;
        if (!game!.result) continue;
        const won = game!.result === "You win";
        events.push({
          event: won ? "win" : "lose",
          level: l.id,
          frame: frames,
          score: game!.score,
        });
        if (!won || !l.next) {
          outcome = won ? "win" : "lose";
          break;
        }
        if (visited.length >= 25)
          error("Campaign test transition limit reached");
        game!.close();
        game = null;
        enter(l.next);
        if (s.level) break;
        game!.keys = new Set(s.keys);
      }
    }
    observed = game!.status();
    const checks = [
      {
        name: "result",
        expected: spec.expect.result,
        actual: outcome,
        pass: outcome === spec.expect.result,
      },
    ];
    if (spec.expect.visited)
      checks.push({
        name: "visited",
        expected: spec.expect.visited,
        actual: visited,
        pass: JSON.stringify(visited) === JSON.stringify(spec.expect.visited),
      });
    if (failedStep !== undefined)
      checks.push({name:`step${failedStep}.executed`,expected:true,actual:false,pass:false});
    return {
      passed: checks.every((x) => x.pass),
      launch: d.menu ? "start-menu selection (simulated)" : "direct entry",
      start: d.start,
      end: l.id,
      result: outcome,
      frames,
      visited,
      events,
      checks,
      ...(why ? { reason: why } : {}),
      score: observed.score,
      flags: observed.flags,
      meters: observed.meters,
    };
  } finally {
    game?.close();
  }
}
const previewTTL = 10 * 60e3;
export function projectTransactions(
  io: {
    get: () => { p: Project; revision: number; dirty?: boolean };
    swap: (p: Project, dirty?: boolean) => number;
  },
  now = Date.now,
) {
  let pending: any = null,
    undo: any = null,
    serial = 0;
  const ledger = new Map<string, any>();
  const record = (r: any) => {
    ledger.set(r.id, r);
    while (ledger.size > 24) ledger.delete(ledger.keys().next().value);
    serial++;
    return r;
  };
  function finish(status: string, extra: any = {}) {
    const j = pending;
    pending = null;
    j.staged?.close();
    return record({ id: j.id, status, revision: io.get().revision, ...extra });
  }
  function clean() {
    let cur = io.get();
    if (
      pending &&
      (now() > pending.until ||
        pending.base !== cur.p ||
        pending.revision !== cur.revision)
    )
      finish(now() > pending.until ? "expired" : "stale");
    if (
      undo &&
      (undo.p !== cur.p || undo.revision !== cur.revision || now() > undo.until)
    ) {
      undo.old.close();
      undo = null;
      serial++;
    }
  }
  const info = () => {
    clean();
    return { serial, pendingId: pending?.id || null, canUndo: !!undo && !undo.redo, canRedo: !!undo?.redo };
  };
  function fresh(p: Project) {
    needsEdit(p);
    const d = p.serialize();
    if (d.levels.reduce((n, l) => n + l.objects.length, 0) > 3000)
      error("Project transactions support up to 3000 objects");
    return p.fork();
  }
  function propose(input: any, source: string, focus = false) {
    clean();
    if (pending) error("A project plan is already awaiting review.");
    const spec = projectPlanSchema.parse(input);
    if (Buffer.byteLength(JSON.stringify(spec)) > 26000)
      error("Project proposal is too large");
    const { p, revision } = io.get();
    matchRev(revision, spec.revision);
    const staged = fresh(p),
      aliases = new Map<string, string>(),
      logs: any[] = [];
    const ref = (s: string) =>
      s?.startsWith("$")
        ? aliases.get(s) || error("Unknown proposal alias: " + s)
        : s;
    const go = (id: string) => {
      if (staged.doc.current !== id) staged.edit({ op: "switchScene", id });
    };
    let adoptId: any = null,
      legacyId: any;
    try {
      for (const [i, a] of spec.actions.entries()) {
        if ("as" in a && aliases.has(a.as))
          error("Duplicate proposal alias: " + a.as);
        const lid = "level" in a ? ref(a.level) : null;
        let ret: any = {},
          before: any = null;
        try {
          switch (a.op) {
            case "addLevel":
              ret = staged.edit({ op: "addScene", name: a.name, mode: a.mode });
              aliases.set(a.as, ret.id);
              adoptId = ret.id;
              break;
            case "renameLevel":
              before = staged.doc.levels.find((l) => l.id === lid)?.name;
              ret = staged.edit({ op: "renameScene", id: lid, name: a.name });
              break;
            case "startLevel":
              before = staged.doc.start;
              ret = staged.edit({ op: "startScene", id: lid });
              break;
            case "linkWin":
              before = staged.doc.levels.find((l) => l.id === lid)?.next;
              ret = staged.edit({
                op: "linkWin",
                id: lid,
                to: a.to === null ? null : ref(a.to),
              });
              break;
            case "setGameUI":
              before = staged.doc.ui;
              ret = staged.edit(a);
              break;
            case "menu":
              before = { title: staged.doc.title, enabled: staged.doc.menu };
              ret = staged.edit(a);
              break;
            case "music":
              before = staged.doc.levels.find((l) => l.id === lid)?.music;
              ret = staged.edit({ ...a, id: lid });
              break;
            case "savePrefab":
              go(lid!);
              ret = staged.edit({
                op: "prefabSave", linked:a.linked,
                entityId: a.entityId,
                name: a.name,
              });
              aliases.set(a.as, ret.id);
              break;
            case "placePrefab":
              go(lid!);
              ret = staged.edit({
                op: "prefabPlace", linked:a.linked,
                id: ref(a.prefab),
                at: a.at,
              });
              break;
            case "copyObjects":
              go(lid!);
              ret=staged.edit(a);
              break;
            case "updatePrefab":
              go(lid!);
              ret=staged.edit({...a,prefab:ref(a.prefab)});
              break;
            case "editObject":
              go(lid!);
              if (a.edit.op !== "create") {
                const row = staged.scene.rows().find((o) => o.id === a.edit.id);
                if (!row) error("Unknown entity");
                before =
                  a.edit.op === "delete"
                    ? {
                        id: row.id,
                        name: row.name,
                        kind: row.kind,
                        childrenDetached: staged.scene
                          .rows()
                          .filter((o) => o.parent === row.id).length,
                      }
                    : Object.fromEntries(
                        Object.keys(a.edit)
                          .filter((k) => k !== "op")
                          .map((k) => [k, row[k] ?? null]),
                      );
              }
              ret = staged.scene.batch([a.edit])[0];
              break;
          }
        } catch (e) {
          throw Error("Project step " + (i + 1) + ": " + e.message);
        }
        legacyId = ret.id;
        logs.push({
          action: a,
          level: lid || undefined,
          before,
          generated: ret.id ?? undefined,
          ...(ret.copies ? {copies:ret.copies} : {}),
          ...(ret.changes ? {propagated:ret.changes} : {}),
        });
      }
      if (!focus || !adoptId) go(p.doc.current);
      const d = staged.serialize();
      for (const l of d.levels) compile(l.objects); // syntax only; never run unconfirmed game code
      const test = spec.test && {
        steps: spec.test.steps.map((s) => ({
          ...s,
          ...(s.level ? { level: ref(s.level) } : {}),
        })),
        expect: {
          ...spec.test.expect,
          ...(spec.test.expect.visited
            ? { visited: spec.test.expect.visited.map(ref) }
            : {}),
        },
      };
      // The project controller, not per-level Ctrl-Z, owns this complete transaction.
      staged.scene.past = [];
      staged.scene.future = [];
      const id = randomUUID();
      pending = {
        id,
        base: p,
        revision,
        staged,
        source,
        logs,
        aliases: Object.fromEntries(aliases),
        test,
        until: now() + previewTTL,
        legacyId,
      };
      return record({
        id,
        status: "awaiting_user",
        revision,
        actionCount: logs.length,
      });
    } catch (e) {
      staged.close();
      throw e;
    }
  }
  function review() {
    clean();
    return pending
      ? {
          id: pending.id,
          status: "awaiting_user",
          revision: pending.revision,
          source: pending.source,
          changes: pending.logs,
          test: pending.test,
          aliases: pending.aliases,
        }
      : info();
  }
  function decision(id: string, approve: boolean) {
    clean();
    if (!pending || id !== pending.id)
      error("No current project plan with that ID");
    if (!approve) return finish("declined");
    const j = pending;
    const { p, revision, dirty } = io.get();
    matchRev(revision, j.revision);
    needsEdit(p);
    try {
      const report = j.test ? campaignPlaytest(j.staged, j.test) : null;
      if (report && !report.passed) return finish("test_failed", { report });
      // The reviewed, tested instance is swapped as one operation. Keep previous instance
      // only while this revision remains current to avoid losing subsequent author edits.
      const next = io.swap(j.staged);
      pending = null;
      undo?.old.close();
      undo = {
        old: p,
        dirty,
        p: j.staged,
        revision: next,
        until: now() + previewTTL,
      };
      return record({
        id,
        status: "committed",
        revision: next,
        aliases: j.aliases,
        entityId: j.legacyId,
        ...(report ? { report } : {}),
      });
    } catch (e) {
      return finish("failed", { error: String(e.message || e).slice(0, 240) });
    }
  }
  function revert(redo=false) {
    clean();
    if (!undo || !!undo.redo !== redo || pending) error("No current project transaction to undo");
    const u = undo;
    const dirty=io.get().dirty;
    const revision = io.swap(u.old, u.dirty);
    undo={old:u.p, p:u.old, revision, dirty, redo:!redo, until:now()+previewTTL};
    serial++;
    return { ok: true, revision };
  }
  function status(id: string) {
    clean();
    return ledger.get(id) ?? { id, status: "unknown" };
  }
  return { info, review, propose, decision, revert, status };
}
