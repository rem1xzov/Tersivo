import {parentPort,workerData} from "node:worker_threads";
import {validateScriptDraft} from "./script-check";
import {initialize} from "./simulation";
(async()=>{
  await initialize();
  const {rows,id,source}=workerData;
  parentPort!.postMessage(validateScriptDraft(rows,id,source));
})().catch(e=>{parentPort!.postMessage({ok:false,error:String(e?.message??e).slice(0,240),diagnostics:[]});});
