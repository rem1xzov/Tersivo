import {isDeepStrictEqual} from "node:util";
import {contactRadius} from './gameplay-rules';
import {checkCollection} from './plan-gameplay';
import {finalSuites,framesOf,scenarioTests} from './autonomous-plan';
import {LIMITS} from './agent-limits';
import {mentionsFlag,mentionsHealth,observableRequirements,type OutcomeProbe} from './requirement-evidence';

const hpNote='The draft checked HP, but neither scene has RPG health. Review its removal; reject if health is required.';
const flagNote='The draft checked a flag without a producer in either scene. Review its removal; reject if that flag is required.';
const terminalNote='Moved the frozen terminal result from an unreachable idle checkpoint to the final assertion. Input and duration are unchanged.';
const suiteNote='Added independent acceptance paths for explicitly requested outcomes; each starts at spawn.';
const ambiguousScene=(rows:any[])=>rows.some(o=>o.script||o.rpg||o.trigger||o.door||o.timeline||o.character3d||o.camera2d||o.tilemap2d);
const points=(test:any)=>[...test.steps.map((s,i)=>({owner:s,prefix:`step${i+1}.`,idx:i})),{owner:test,prefix:'',idx:-1}];
const pass=(r:any)=>r?.complete===true&&r?.passed===true;
const terminal=(v:any)=>v==='win'||v==='lose';
const ending=(test:any)=>test.expect?.result??test.steps.at(-1)?.expect?.result;
const keysFor=(test:any)=>[...new Set(test.steps.flatMap(s=>s.moveTo?['moveTo']:s.keys))];
function agrees(t:any,p:OutcomeProbe){
  const keys=keysFor(t), budget=t.steps.filter(s=>p.key?s.keys?.includes(p.key):s.keys?.length===0).reduce((n,s)=>n+s.frames,0);
  return ending(t)===p.result && (p.key?keys.length===1&&keys[0]===p.key:keys.length===0) &&
    // A longer movement test might only pass *after* the requested deadline.
    (p.key?framesOf(t)<=p.frames:budget>=p.frames);
}
function onRightTarget(rows:any[],r:any,probe:OutcomeProbe){
  if(!pass(r)||r.result!==probe.result) return false;
  if(!probe.role)return true;
  const player=rows.find(o=>o.role==='Player'), actors=rows.filter(o=>o.role===probe.role);
  // Geometric evidence is conservative for irregular or hierarchical actors.
  if(actors.length!==1||!player?.s||player.parent||r.player?.id!==player.id||!Array.isArray(r.player.p))return false;
  return actors.some(o=>!o.parent && o.s && Math.hypot(...o.p.map((v,i)=>v-r.player.p[i])) <=contactRadius(o,player)+.01);
}

// Only invoke on the first *unapproved* draft, never from repair/execution.
// Refuse any unknown dependency, scene script or requested HP/flag. No change
// to the candidate scene, ID, control, time allowance or authored outcome.
export function proposeEvidenceCorrection(plan:any, baseRows:any[], rows:any[], request:string, preview:(rows:any[],test:any)=>any){
  if(plan.stages||ambiguousScene(baseRows)||ambiguousScene(rows)||rows.filter(o=>o.role==='Player').length!==1)return;
  const suites=finalSuites(plan);
  // Cheap negative path. Never simulate merely because a proposal arrived.
  if(!suites.some(({test})=>points(test).some(({owner})=>owner.expect?.hp||owner.expect?.flag)))return;
  const wanted=observableRequirements(request);
  if(!wanted.length)return;
  const details=new Set<string>(), changed:any[]=[], original=structuredClone(plan.tests??plan.test);
  let frames=0;
  const run=(test:any)=>{frames+=framesOf(test);return checkCollection(rows,preview(rows,test));};
  for(const suite of suites){
    const test=structuredClone(suite.test);
    const weak=points(test).flatMap(({owner,prefix,idx})=>['hp','flag'].filter(k=>owner.expect?.[k]!==undefined).map(k=>({owner,prefix,idx,k})));
    if(weak.length){
      if(weak.some(({owner,k})=>k==='hp'?mentionsHealth(request):mentionsFlag(request,owner.expect.flag)))return;
      const report=run(suite.test);
      if(!report?.complete || report.passed!==false || !report.checks || report.rpg || report.flagsTotal!==0)return;
      const failed=new Set(Object.entries(report.checks).filter(([,v])=>v===false).map(([k])=>k));
      // Only remove an observation when we measured exactly *that* failure.
      // An unrelated mismatch or a missing measurement cannot be dismissed.
      for(const {owner,prefix,k} of weak){
        if(!failed.delete(prefix+k))return;
        delete owner.expect[k];if(!Object.keys(owner.expect).length)delete owner.expect;
        details.add(k==='hp'?hpNote:flagNote);
      }
      if(failed.size){
        // Terminal state is immutable. A last wait which could not execute
        // may carry that same final result, but never a position, event,
        // waypoint, timer, interaction or additional independent obligation.
        const last=test.steps.at(-1), index=test.steps.length-1;
        if(failed.size!==1||!failed.has(`step${index+1}.executed`)||!terminal(report.result)||
          report.trace?.at(-1)?.step!==index+1||report.trace.at(-1).skipped!==true||last.keys?.length!==0||
          Object.keys(last.expect??{}).length!==1||last.expect.result!==report.result||
          (test.expect?.result&&test.expect.result!==report.result)||!weak.some(w=>w.idx===index-1))return;
        test.expect={...test.expect,result:report.result}; delete last.expect; details.add(terminalNote);
      }
    }
    changed.push({label:suite.label??'Original route',test});
  }
  if(!details.size)return;
  for(const p of wanted){
    if(changed.some(s=>agrees(s.test,p)))continue;
    if(changed.length===3)return;
    const {label,...test}=scenarioFor(p);
    changed.push({label,test});details.add(suiteNote);
  }
  if(changed.reduce((total,x)=>total+framesOf(x.test),0)>LIMITS.frames)return;
  // Preserve any original standalone acceptance obligations. Even the lone
  // original route cannot become a test with no meaningful remaining goal.
  if(changed.some(({test})=>!points(test).some(({owner})=>Object.keys(owner.expect??{}).length>0)&&!test.steps.some(s=>s.moveTo)))return;
  const tests=changed.map(({label,test})=>({label,...test}));
  if(tests.length>1&&!scenarioTests.safeParse(tests).success)return;
  if(tests.length===1&&!terminal(ending(changed[0].test)))return;
  const reruns=changed.map(({test})=>run(test)); // fresh initial candidate per path
  if(!reruns.every(pass)||!wanted.every(p=>changed.some(({test},i)=>agrees(test,p)&&onRightTarget(rows,reruns[i],p))))return;
  const {test:_single,tests:_suite,...rest}=plan;
  return {plan:{...rest,...(tests.length>1?{tests}:{test:changed[0].test})},original,details:[...details],frames};
}

function scenarioFor(p:OutcomeProbe) {
  const label=({win:'Victory from spawn',lose:'Loss from spawn',running:'Safe idle from spawn'})[p.result];
  return {label,steps:[{keys:p.key?[p.key]:[],frames:p.frames}],
    expect:{result:p.result,...(p.role==='Pickup'?{minScore:1}:{})}};
}

// Advisory only. Never replace a draft, a user-approved test or a repair.
export function suggestedScenarios(request:string) {
  const probes=observableRequirements(request);
  if(probes.length<2 || probes.reduce((n,p)=>n+p.frames,0)>LIMITS.frames) return;
  const parsed=scenarioTests.safeParse(probes.map(scenarioFor));
  return parsed.success ? parsed.data : undefined;
}

// Keep a standalone safety observation verbatim. Add only the other
// independent paths explicitly evidenced by the request, before first Review.
export function extendSafetyDraft(raw:any, request:string, rows:any[]) {
  if(!raw?.test || !Array.isArray(raw.actions) || Object.keys(raw).length!==3 ||
    !Object.hasOwn(raw,"message") || ambiguousScene(rows) ||
    raw.actions.some(a=>a?.script||a?.trigger||a?.rpg||a?.timeline||a?.character3d||a?.camera2d||a?.tilemap2d))return;
  const tests=suggestedScenarios(request);
  if(!tests?.some(({label,...spec})=>spec.expect?.result==="running" && isDeepStrictEqual(raw.test,spec)))return;
  const {test,...rest}=raw;
  return {plan:{...rest,tests},original:structuredClone(test),details:[suiteNote]};
}
