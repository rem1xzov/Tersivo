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
            ...(Array.isArray(r.completedQuests)?{completedQuests:r.completedQuests.filter(word).slice(0,16),completedQuestCount:r.completedQuestCount}:{}),
            ...(r.dialogue?{dialogue:{id:r.dialogue.id,index:r.dialogue.index,total:r.dialogue.total}}:{}),
            ...(Array.isArray(r.npc)?{npc:r.npc.slice(0,8).map(n=>({id:n.id,mode:n.mode,p:vector(n.p),reachable:n.reachable})),npcTotal:r.npc.length}:{}),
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
  if(expect?.completedQuest)checks.completedQuest=Boolean(r?.completedQuests?.includes(expect.completedQuest));
  if(expect?.dialogue)checks.dialogue=Boolean(r?.dialogue&&r.dialogue.id===expect.dialogue.id&&r.dialogue.index===expect.dialogue.index);
  if (expect?.objectAt) {
    const q = expect.objectAt,
      matches = game.rows.filter(
        (o) =>
          (q.id !== undefined ? o.id === q.id : o.name === q.name) &&
          !game.hidden.has(o.id),
      );
    const obj = matches.length === 1 ? matches[0] : null;
    const dist = obj ? Math.hypot(...obj.p.map((n, i) => n - q.p[i])) : null;
    checks.objectAt = dist !== null && dist <= q.tolerance;
    details.objectAt = obj
      ? { id: obj.id, p: vector(obj.p), distance: rounded(dist) }
      : { matches: matches.length };
  }
  return { checks, details };
}
