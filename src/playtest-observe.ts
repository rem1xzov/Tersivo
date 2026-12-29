import {readSceneChannel} from "./timeline";
import { visibleInHierarchy, worldTransforms } from "./world-transform";
// Expose measured numbers and identifiers, never script sources, stacks or thrown text.
const word = (s: unknown) =>
  typeof s === "string" && /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(s);
const rounded = (n: number) => Number(n.toFixed(3));
const vector = (p: number[]) => p.map(rounded);
export function testDiagnostic(
  e: any,
  phase: "compile" | "start" | "step",
  frame: number,
) {
  const localMessage = String(e?.message ?? "").slice(0, 200);
  const knownId = Number.isSafeInteger(e?.scriptId) ? e.scriptId : undefined;
  const code =
    phase === "compile"
      ? "script_compile"
      : /budget|interrupt|deadline/i.test(localMessage)
        ? "execution_limit"
        : knownId !== undefined || /script/i.test(localMessage)
          ? "script_runtime"
          : "simulation_failed";
  return {
    complete: false,
    passed: false,
    checks: {},
    frames: frame,
    diagnostic: { phase, code, ...(knownId ? { objectId: knownId } : {}) },
  };
}
export function observation(game: any, s: any) {
  const r = s.rpg,
    c = s.character;
  return {
    player: game.player
      ? { id: game.player.id, p: vector(game.player.p) }
      : null,
    ...(c
      ? { character: { view: c.view, motion: c.motion, grounded: c.grounded } }
      : {}),
    ...(r
      ? {
          rpg: {
            hp: r.hp,
            maxHp: r.maxHp,
            defeatedCount: r.defeatedCount,
            ...(Array.isArray(r.completedQuests)
              ? {
                  completedQuests: r.completedQuests.filter(word).slice(0, 16),
                  completedQuestCount: r.completedQuestCount,
                }
              : {}),
            ...(r.dialogue
              ? {
                  dialogue: {
                    id: r.dialogue.id,
                    index: r.dialogue.index,
                    total: r.dialogue.total,
                  },
                }
              : {}),
            ...(Array.isArray(r.npc)
              ? {
                  npc: r.npc
                    .slice(0, 8)
                    .map((n) => ({
                      id: n.id,
                      mode: n.mode,
                      p: vector(n.p),
                      reachable: n.reachable,
                    })),
                  npcTotal: r.npc.length,
                }
              : {}),
            inventory: Object.fromEntries(
              Object.entries(r.inventory || {})
                .filter(([k, v]) => word(k) && Number.isFinite(v))
                .slice(0, 16),
            ),
            inventoryTotal: Object.keys(r.inventory || {}).length,
            events: (r.events || [])
              .slice(-8)
              .filter((e) => word(e.type))
              .map((e) => ({ type: e.type, id: e.id })),
            spawnedCount: r.spawned?.length ?? 0,
            removedCount: r.removedCount,
          },
        }
      : {}),
  };
}
export function evaluateExtras(
  expect: any,
  s: any,
  game: any,
  seen: Set<string>,
) {
  const checks: Record<string, boolean> = {},
    details: Record<string, any> = {},
    r = s.rpg;
  if (expect?.hp) {
    const { min, max } = expect.hp;
    checks.hp =
      !!r &&
      Number.isFinite(r.hp) &&
      (min === undefined || r.hp >= min) &&
      (max === undefined || r.hp <= max);
  }
  if (expect?.item) {
    const { key, min } = expect.item;
    const qty =
      r?.inventory && Object.hasOwn(r.inventory, key) ? r.inventory[key] : 0;
    checks.item = Number.isFinite(qty) && qty >= min;
    details.item = qty;
  }
  if (expect?.defeatedAtLeast !== undefined)
    checks.defeatedAtLeast = !!r && r.defeatedCount >= expect.defeatedAtLeast;
  if (expect?.event) checks.event = seen.has(expect.event);
  if (expect?.completedQuest)
    checks.completedQuest = Boolean(
      r?.completedQuests?.includes(expect.completedQuest),
    );
  if (expect?.dialogue)
    checks.dialogue = Boolean(
      r?.dialogue &&
      r.dialogue.id === expect.dialogue.id &&
      r.dialogue.index === expect.dialogue.index,
    );
  if(expect?.timeline){
    const q=expect.timeline,rows=new Map<number,any>(game.rows.map(o=>[o.id,o]));
    const hits=game.rows.filter(o=>(q.id!==undefined?q.id===o.id:q.name===o.name)&&visibleInHierarchy(o,rows,game.hidden));
    const o=hits.length===1?hits[0]:null,t=o&&game.timelines.get(o.id);
    // Compare the actual row, not a resampled ideal animation.
    const value=t&&q.property?readSceneChannel(o,q.property):null;
    checks.timeline=!!t&&t.name===q.state&&(q.property===undefined||(Object.hasOwn(t.pose,q.property)&&Number.isFinite(value)&&Math.abs(value!-q.value)<=(q.tolerance??.001)));
    details.timeline=t?{id:o.id,state:t.name,seconds:rounded(t.time),...(q.property?{property:q.property,value:rounded(value!)}:{})}:{matches:hits.length};
  }
  if(expect?.tagCount){
    const q=expect.tagCount,rows=new Map<number,any>(game.rows.map(o=>[o.id,o]));
    details.tagCount=game.rows.filter(o=>o.tags?.includes(q.tag)&&visibleInHierarchy(o,rows,game.hidden)).length;
    checks.tagCount=details.tagCount===q.count;
  }
  if (expect?.objectAt) {
    // Both spaces use the same live visible ancestor chain as script queries.
    // Matrices must be resolved from this tick, not design-time transforms.
    const rows = new Map<number, any>(game.rows.map(o => [o.id,o]));
    const q = expect.objectAt,
      matches = game.rows.filter(
        (o) =>
          (q.id !== undefined ? o.id === q.id : o.name === q.name) &&
          visibleInHierarchy(o,rows,game.hidden),
      );
    const obj = matches.length === 1 ? matches[0] : null;
    const space = q.space ?? "local";
    const p = obj && (space === "local" ? obj.p :
      worldTransforms(rows,game.hidden)(obj.id)?.elements.slice(12,15));
    const dist = p ? Math.hypot(...p.map((n, i) => n - q.p[i])) : null;
    checks.objectAt = dist !== null && dist <= q.tolerance;
    details.objectAt = p
      ? { id: obj.id, space, p: vector(p), distance: rounded(dist) }
      : { matches: matches.length };
  }
  return { checks, details };
}

// Same observer for a particular input step and the final state. Events are
// supplied by the caller so a checkpoint cannot inherit an event from before it.
export function checkPlayback(
  expect: import("./playtest-spec").PlayExpectation | undefined,
  s: any,
  game: any,
  events: Set<string>,
) {
  const { checks, details } = evaluateExtras(expect, s, game, events);
  const outcome =
    s.result === "You win"
      ? "win"
      : s.result === "Game over"
        ? "lose"
        : "running";
  if (expect?.result !== undefined) checks.result = expect.result === outcome;
  if (expect?.minScore !== undefined)
    checks.minScore = s.score >= expect.minScore;
  if (expect?.flag !== undefined)
    checks.flag = (s.flags ?? []).includes(expect.flag);
  if (expect?.meter) {
    const { key, value } = expect.meter;
    checks.meter = Object.hasOwn(s.meters, key) && s.meters[key] === value;
  }
  if (expect?.playerAt) {
    const measure = measurePlayer(game.player, expect.playerAt);
    checks.playerAt = measure.reached;
    details.playerAt = {
      distance: measure.distance === null ? null : rounded(measure.distance),
    };
  }
  return { checks, details, outcome };
}
export function measurePlayer(
  player: { p: number[] } | null | undefined,
  target: { p: number[]; tolerance: number },
) {
  const d = player
    ? Math.hypot(...player.p.map((n, i) => n - target.p[i]))
    : NaN;
  const distance = Number.isFinite(d) ? d : null;
  return {
    distance,
    reached: distance !== null && distance <= target.tolerance,
  };
}
