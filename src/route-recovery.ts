import { isDeepStrictEqual as equal } from "node:util";

const position = (v:unknown): v is number[] => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
const distance = (a:number[],b:number[]) => Math.hypot(...a.map((v,i)=>v-b[i]));
const radius = (a) => a.trigger.radius;

// Broader than the legacy key-only route retry: checkpoints may have explicit
// assertions. Running them is read-only, and a geometry correction retains them.
export function authoredGoalRoute(plan, rows) {
  return !plan.stages && !plan.tests && !rows.some(o=>o.script) &&
    plan.test.expect?.result==="win" && plan.test.steps.length>=2 &&
    plan.test.steps.every(s=>s.keys?.length===1 && /^Key[WASD]$/.test(s.keys[0])) &&
    plan.actions.some(a=>a.op==="create" && a.trigger?.when==="enter" && a.trigger.require && a.trigger.finish==="win");
}

export function specifiedRoute(request:string, steps) {
  // False positives restrict (not expand) the permissible repair. A numeric
  // position alone isn't an input instruction.
  const keyWords = {
    KeyW:/\b(?:KeyW|W|forward|up)\b|впер[её]д|вверх/iu,
    KeyA:/\b(?:KeyA|A\s+key|left)\b|влево|налево/iu,
    KeyS:/\b(?:KeyS|S|backward|backwards|down)\b|назад|вниз/iu,
    KeyD:/\b(?:KeyD|D|right)\b|вправо|направо/iu,
  };
  return /walk|mov(?:e|ing)|press|then|strafe|second|holding|наж|ид[иёт]|секунд|затем|потом|прой/iu.test(request) &&
    steps.every(s=>s.keys?.length === 1 && keyWords[s.keys[0]]?.test(request));
}

// The scene, not model prose, identifies a missed authored goal. This is a
// separate pre-Review repair contract, not permission to move existing objects
// or relax an approved test. No inference for absolute placement instructions.
export function missedGoal(plan, rows, preview, request:string) {
  if (!preview?.complete || preview.passed !== false || preview.result !== "running" || preview.testIssue ||
      rows.some(o=>o.script || o.rpg || o.timeline || o.character3d || o.camera2d) ||
      /\[[^\]]*\d[^\]]*\]|\(\s*-?\d+(?:\.\d+)?\s*,\s*-?\d|\b[xyz]\s*[=:]\s*[+-]?\d|coordinates?|координат|позици|центр|точност|tolerance|exact\s+(?:point|position)|do not move|не (?:двиг|перемещ)/iu.test(request)) return;
  const {steps,expect}=plan.test;
  if (!authoredGoalRoute(plan,rows) ||
      expect?.result!=="win" || preview.checks?.result!==false ||
      Object.entries(preview.checks).some(([k,v])=>k!=="result" && v!==true)) return;
  const trace=preview.trace;
  let frames=0;
  if (!Array.isArray(trace) || trace.length!==steps.length || !trace.every((t,i)=>{
    frames+=steps[i].frames;
    return t.step===i+1 && !t.skipped && position(t.player) && t.frame===frames;
  })) return;
  const endpoint=trace.at(-1).player;
  const gates = plan.actions.flatMap((a,i)=>a.op==="create" && !a.parent && a.trigger?.when==="enter" &&
    a.trigger.finish===expect.result && a.trigger.require && position(a.p) &&
    Number.isFinite(radius(a)) && radius(a)>0 && (!a.role||a.role==="None") &&
    (!a.body||a.body==="Off") ? [{a,i}] : []);
  if (gates.length!==1) return;
  const {a,i}=gates[0],flag=a.trigger.require;
  if (rows.filter(o=>o.trigger?.finish===expect.result).length!==1 ||
      !preview.flags?.includes(flag) || distance(endpoint,a.p)<=radius(a) ||
      Math.abs(endpoint[1]-a.p[1])>radius(a)) return;
  // A prerequisite flag must be witnessed along the approach, not inferred from an
  // unrelated script/meter. Reject ambiguous multiple producers and parents.
  const setters=rows.filter(o=>o.trigger?.set===flag);
  if (setters.length!==1 || setters[0].parent || setters[0].trigger.when!=="enter" ||
      !position(setters[0].p) || !Number.isFinite(radius(setters[0])) ||
      !trace.slice(0,-1).some(t=>distance(t.player,setters[0].p)<=radius(setters[0])+.002 && distance(t.player,endpoint)>radius(a)*2)) return;
  return {actionIndex:i,from:[...a.p],endpoint:[...endpoint],radius:radius(a),prerequisite:flag};
}

// A witnessed missed finish keeps the user's exact route. Legacy voluntary
// route fixes retain their narrower edit-free contract in the caller.
export function matchesGoalCorrection(plan, route) {
  const hint=route.geometry;
  if (!hint || plan.stages || plan.tests || !equal(plan.test.steps,route.failedSteps) ||
      !equal(plan.test.expect,route.expect) || plan.actions.length!==route.actions.length) return false;
  return plan.actions.every((a,i)=>{
    const old=route.actions[i];
    if(i!==hint.actionIndex) return equal(a,old);
    return position(a.p) && !equal(a.p,old.p) && a.p[1]===old.p[1] &&
      distance(a.p,hint.endpoint)<=hint.radius && equal({...a,p:old.p},old);
  });
}
