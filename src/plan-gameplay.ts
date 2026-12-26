import { contactRadius } from "./gameplay-rules";

// Preserve authored proximity zones, conditional effects and explicit leave rules.
// A new unconditional duplicate ending can bypass the role's actual contact.
function conflicts(rows) {
  const player = rows.find(o => o.role === "Player");
  const found = new Map<number,string>();
  if (!player?.s) return found;
  for (const o of rows) {
    const t = o.trigger;
    if (!o.s || t?.when !== "enter" || t.require || t.meter?.min) continue;
    const outcome = o.role === "Pickup" ? "win" : o.role === "Hazard" ? "lose" : null;
    if (!outcome || t.finish !== outcome) continue;
    const radius = contactRadius(o,player);
    if (t.radius > radius) found.set(o.id, JSON.stringify([o.role,t.radius,radius]));
  }
  return found;
}

export function earlyFinish(base,rows) {
  const existing = conflicts(base);
  for (const [id,signature] of conflicts(rows))
    if (signature !== existing.get(id)) return id;
}

// Only preflight plain directional routes. Scripts, checkpoints and waypoints
// must never be run or rewritten as part of this correction.
export function routeCandidate(plan,rows) {
  const {steps,expect} = plan.test;
  return !plan.stages && expect?.result === "win" && steps.length > 1 &&
    rows.some(o => o.role === "Player") && !rows.some(o => o.script) &&
    steps.every(s => !s.expect && s.keys?.length === 1 && /^Key[WASD]$/.test(s.keys[0])) &&
    new Set(steps.map(s => s.keys[0])).size > 1;
}

// In a collection-only game the simulator's only victory source is all pickups.
// Keep this independent of the provider's chosen assertions, including repairs.
export function checkCollection(rows,report) {
  if (report.result !== "win" || rows.some(o => o.script || o.rpg || o.trigger?.finish === "win")) return report;
  const total = rows.filter(o => o.role === "Pickup").length;
  if (!total) return report;
  const collectedAll = report.score >= total;
  return {...report,passed:report.passed && collectedAll,checks:{...report.checks,collectedAll}};
}
