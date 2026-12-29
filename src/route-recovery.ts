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
      rows.some(o=>o.script || o.rpg || o.timeline || o.character3d || o.camera2d) || constrainsPlacement(request) ||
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

// For an automatic proposal, distinguish explicitly timed inputs from an
// instruction to preserve an authored coordinate/distance. Unknown numbers
// are intentionally restrictive: a missed opportunity is better than moving
// a user's anchor, including when its position was written without brackets.
export function constrainsPlacement(raw:string) {
  const request=raw.normalize("NFKC").toLowerCase();
  if (/coordinat|position|waypoint|exact|centr|center|origin|tolerance|radius|distance|met(?:er|re)s?\b|\bunits?\b|координат|позици|точк|центр|начал[ое] координат|радиус|расстоян|метр|единиц|do not move|не (?:двиг|перемещ)/iu.test(request)) return true;
  return /\d/u.test(request
    .replace(/\b(?:speed|скорость|скорост[ьи])\s*(?:[:=]|of|равна)?\s*\d+(?:[.,]\d+)?/giu,"")
    .replace(/(?<![\d.,-])\d+(?:[.,]\d+)?\s*(?:seconds?\b|frames?\b|секунд[а-я]*|кадр[а-я]*)/giu,""));
}

const cardinal=(key:string)=>/^Key[WASD]$/.test(key);
const atEnd=(test:any)=>test.expect?.result??test.steps.at(-1)?.expect?.result;
export type PositionAmendment={actionIndex:number;from:number[];to:number[]};

// A uniquely linked, inert pair of newly *created* enter triggers is the only
// writable surface. The two measured legs must represent the stated route;
// no path rewriting, radius/speed tuning, inferred script or existing node edits.
export function measuredGateAmendments(plan:any, rows:any[], suites:any[], request:string, baseRows:any[]):PositionAmendment[] {
  if(plan.stages || constrainsPlacement(request) ||
    rows.some(o=>o.script||o.rpg||o.timeline||o.character3d||o.camera2d||o.door||o.tilemap2d||o.role==="Hazard"||o.role==="Pickup")) return [];
  const players=rows.filter(o=>o.role==="Player");
  if(players.length!==1||players[0].parent||!position(players[0].p))return [];
  const spawn=baseRows.find(o=>o.id===players[0].id);
  if(spawn&&(!position(spawn.p)||distance(spawn.p,players[0].p)>.002))return [];
  const speed=request.match(/(?:\bspeed|скорост[ьи])\s*(?:[:=]|of|равна)?\s*(\d+(?:[.,]\d+)?)/iu);
  if(speed&&Math.abs(Number(speed[1].replace(",","."))-(players[0].speed??4))>.001)return [];
  const gates=rows.filter(o=>o.trigger?.finish);
  if(gates.length!==1)return [];
  const gate=gates[0], flag=gate.trigger.require, outcome=gate.trigger.finish;
  if(!flag || (outcome!=="win"&&outcome!=="lose"))return [];
  const setters=rows.filter(o=>o.trigger?.set===flag);
  if(setters.length!==1||rows.filter(o=>o.trigger).length!==2)return [];
  const setter=setters[0];
  const actions=[setter,gate].map((row,idx)=>{
    const allowed=idx===0?["when","radius","set","message","once"]:["when","radius","require","finish","message","once"];
    if(row.parent||!position(row.p)||row.trigger.when!=="enter"||row.role&&row.role!=="None"||row.body&&row.body!=="Off"||
      !Number.isFinite(radius(row))||radius(row)<=0||Object.keys(row.trigger).some(k=>!allowed.includes(k)))return -1;
    const matches=plan.actions.flatMap((a,i)=>a.op==="create"&&!a.parent&&a.trigger?.when==="enter"&&
      (idx===0?a.trigger?.set===flag:a.trigger?.require===flag&&a.trigger?.finish===outcome)&&
      position(a.p)&&distance(a.p,row.p)<.002&&a.trigger?.radius===radius(row)?[i]:[]);
    return matches.length===1?matches[0]:-1;
  });
  if(actions.includes(-1))return [];
  const wins=suites.filter(s=>atEnd(s.test)===outcome);
  if(wins.length!==1)return [];
  const {test,report}=wins[0],steps=test.steps,trace=report.trace;
  if(report.complete!==true||report.passed!==false||report.result!=="running"||report.testIssue||
    !Array.isArray(trace)||!specifiedRoute(request,steps)||
    !steps.every(s=>s.keys?.length===1&&cardinal(s.keys[0])&&!s.moveTo) ||
    [test.expect,...steps.map(s=>s.expect)].some(e=>e&&Object.keys(e).some(k=>!["result","flag"].includes(k)||k==="flag"&&e.flag!==flag)))return [];
  const boundary=steps.findIndex(s=>s.keys[0]!==steps[0].keys[0]);
  if(boundary<1||steps.slice(boundary).some(s=>s.keys[0]!==steps[boundary].keys[0]))return [];
  // Tie the intended stage order to the user's words instead of using labels
  // chosen by a model (a reversed path could otherwise validate itself).
  const alias:Record<string,RegExp>={KeyD:/\bright(?:ward)?\b|вправо|направо/iu,KeyA:/\bleft(?:ward)?\b|влево|налево/iu,
    KeyW:/\bforward[s]?\b|впер[её]д/iu,KeyS:/\bbackward[s]?\b|назад/iu};
  const stated=request.split(/\bthen\b|затем|потом/iu);
  if(stated.length!==2||!alias[steps[0].keys[0]].test(stated[0])||!alias[steps[boundary].keys[0]].test(stated[1]))return [];
  // If the request specifies a time for either leg, never fit a trigger to a
  // shorter or longer route offered by the model. Unrecognized durations fail closed.
  for(const [i,clause] of stated.entries()){
    if(!/seconds?\b|frames?\b|секунд|кадр/iu.test(clause))continue;
    const amounts=[...clause.matchAll(/(\d+(?:[.,]\d+)?|\bone|одну|одной|одна|один)\s*(seconds?\b|frames?\b|секунд[а-я]*|кадр[а-я]*)/giu)];
    if(amounts.length!==1)return [];
    const amount=amounts[0],n=/^\d/.test(amount[1])?Number(amount[1].replace(",",".")):1;
    const expected=Math.round(n*(/seconds?|секунд/iu.test(amount[2])?60:1));
    if((i===0?steps.slice(0,boundary):steps.slice(boundary)).reduce((acc,s)=>acc+s.frames,0)!==expected)return [];
  }
  let budget=0;
  const samples=steps.map((s,i)=>{
    budget+=s.frames; const t=trace.find(t=>t.step===i+1);
    return t&&!t.skipped&&t.frame===budget&&position(t.player)?t:undefined;
  });
  const first=samples[boundary-1],last=samples.at(-1);
  if(!first)return [];
  const knownFirst=Array.isArray(first.flags)?first.flags.includes(flag):
    !!(report.flags?.includes(flag)&&distance(first.player,setter.p)<=radius(setter));
  if(!knownFirst && report.flags?.includes(flag))return []; // ambiguous timing
  const suggestions:PositionAmendment[]=[];
  for(const [idx,sample,row] of [[0,first,setter],[1,last,gate]] as const) {
    if(!sample||idx===0&&knownFirst)continue;
    const anchor=idx===0?players[0].p:first.player;
    const to=[sample.player[0],row.p[1],sample.player[2]];
    if(distance(anchor,to)<=radius(row)+.002||distance(sample.player,to)>radius(row))return [];
    if(distance(sample.player,row.p)>radius(row)+.002)
      suggestions.push({actionIndex:actions[idx],from:[...plan.actions[actions[idx]].p],to});
  }
  return suggestions;
}

export function confirmedGateSequence(rows:any[], suites:any[]) {
  const gate=rows.find(o=>o.trigger?.finish), flag=gate?.trigger.require;
  const winner=suites.find(s=>atEnd(s.test)===gate?.trigger.finish);
  if(!winner||!flag)return false;
  const turn=winner.test.steps.findIndex(s=>s.keys[0]!==winner.test.steps[0].keys[0]);
  const first=winner.report.trace?.find(t=>t.step===turn);
  return turn>0 && first?.flags?.includes(flag) && first.checks?.result!==false &&
    winner.report.result===gate.trigger.finish;
}
