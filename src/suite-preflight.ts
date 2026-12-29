import {checkCollection} from "./plan-gameplay";
import {finalSuites} from "./autonomous-plan";

// Each test starts with its own Game. Stage tests are checked when introduced
// and again on the final candidate, just like execution after approval.
export function previewSuite(plan:any, rows:any[], stages:any[], simulate:(rows:any[],spec:any)=>any) {
  const cases=[
    ...stages.map(s=>({...s,phase:"checkpoint"})),
    ...stages.map(s=>({...s,rows,phase:"regression"})),
    ...finalSuites(plan).map(s=>({...s,rows,stage:plan.stages?.length??1,phase:"scenario"}))
  ];
  return cases.map(({rows,...s})=>({...s,report:checkCollection(rows,simulate(rows,s.test))}));
}

export function previewSummary(results:any[]) {
  return results.map(({stage,scenario,phase,label,report:r})=>({
    stage,phase,...(scenario?{scenario}:{}),...(label?{label}:{}),
    passed:r.passed===true,complete:r.complete===true,result:r.result??null,
    failures:Object.keys(r.checks??{}).filter(k=>r.checks[k]===false),
    ...(r.diagnostic?.code?{code:r.diagnostic.code}:{}),
    trace:(r.trace??[]).map(t=>({step:t.step,...(t.skipped?{skipped:true}:{}),
      ...(Array.isArray(t.player)?{player:t.player}:{}),...(t.route?{status:t.route.status, distance:t.route.distance}:{}),
      ...(t.flags?.length?{flags:t.flags.slice(0,16)}:{})})),
  }));
}
