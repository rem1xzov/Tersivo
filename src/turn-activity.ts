// Display only real editor operations. No provider text, scripts, private reasoning,
// endpoint, project path or credentials are recorded in the timeline.
export const operations=['scene_read','project_read','restore_object','team_consult','model_request','plan_check','apply_edits','playtest','repair_request'] as const;
export type Operation=typeof operations[number];
export function createTurnActivity(){
 let last:any=null;
 function start(ref:any,id?:unknown){
   ref.runId=typeof id==='string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id)?id:ref.pair;
   ref.audit={phase:'running',events:[]}; last=ref;
 }
 function add(ref:any,op:Operation,detail?:string){if(!ref?.audit || ref.abort?.signal.aborted || ref.audit.events.length>=32)return;
   ref.audit.events.push({op,at:Date.now(),...(detail?{detail:detail.slice(0,64)}:{})});
 }
 function finish(ref:any,status:string){if(!ref?.audit)return;
   ref.audit.phase=status==='proposed'?'review':status==='failed'?'failed':['cancelled','dismissed','interrupted'].includes(status)?'cancelled':'done';
 }
 function read(id:string,current:(r:any)=>boolean){
   if(!last||last.runId!==id||!current(last))return {phase:'idle',events:[]};
   return structuredClone(last.audit);
 }
 return {start,add,finish,read};
}
