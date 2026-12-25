import {Worker} from "node:worker_threads";
import path from "node:path";
let busy=false;
// Native worker_threads entry must exist as a real file in installed Electron
// builds. AppImage/NSIS both use the same explicit ASAR unpack rule.
function checkerPath(){return path.join(__dirname,"script-check-worker.js").replace(/([\\/])app\.asar([\\/])/i,"$1app.asar.unpacked$2");}
// TypeScript's type-level evaluator can recurse; keep it out of the editor main
// loop. Only one check at a time, with an absolute deadline and heap/stack limits.
export async function checkScriptDraft(rows:any[],id:number,source:unknown,workerPath=checkerPath()) {
  if(busy)return {ok:false,error:"A script check is already running."};
  if(typeof source!=="string"||source.length>8000)return {ok:false,error:"Script limit is 8000 characters"};
  busy=true;
  try {
    return await new Promise<any>(resolve=>{
      let settled=false;
      const worker=new Worker(workerPath,{workerData:{rows,id,source},resourceLimits:{maxOldGenerationSizeMb:128,maxYoungGenerationSizeMb:32,stackSizeMb:4}});
      const finish=(result:any)=>{if(settled)return;settled=true;clearTimeout(timer);worker.terminate().catch(()=>{});resolve(result);};
      const timer=setTimeout(()=>finish({ok:false,error:"Script check timed out.",diagnostics:[]}),5000);
      worker.once("message",finish);
      worker.once("error",()=>finish({ok:false,error:"Script check failed",diagnostics:[]}));
      worker.once("exit",()=>finish({ok:false,error:"Script check failed",diagnostics:[]}));
    });
  }finally{busy=false;}
}
