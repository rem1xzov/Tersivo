// Real Project and QuickJS (no provider); same bounded API used for preview and exports.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),es=require("esbuild");
(async()=>{
  const {Project,core,tmp}=await require("./project-test.cjs").setup();
  const p=new Project(core);
  try{
    const checkFile=path.join(tmp,"checker.cjs");
    es.buildSync({stdin:{resolveDir:path.resolve("src"),contents:'export {initialize,Game} from "./simulation";export {compile} from "./compile";export {validateScriptDraft,typeScriptDiagnostics} from "./script-check";export {checkScriptDraft} from "./script-check-client";'},bundle:true,platform:"node",loader:{".d.ts":"text"},outfile:checkFile,logLevel:"error"});
    const checker=require(checkFile);await checker.initialize();
    const create=(kind,patch)=>p.scene.run("create",{kind,...patch});
    const ctl=create("Group",{name:"Controller",p:[1,0,0],r:[0,90,0],s:[2,2,2]});
    const probe=create("Cube",{name:"Child probe",parent:ctl,p:[1,0,0]});
    const target=create("Sphere",{name:"Receiver",p:[2,1,1],script:'for(const event of game.messages){if(event.key==="raise"&&typeof event.value==="number"){game.state.total=Number(game.state.total??0)+event.value;self.p[1]=Number(game.state.total);}}'});
    p.scene.run("set",{id:ctl,script:`
      const point=game.object(${probe});if(!point||Math.abs(point.world[0]-1)>0.001||Math.abs(point.world[2]+2)>0.001||Math.abs((game.distance(${probe})??0)-2)>0.001)throw Error("World transform regression");
      if(game.object(99999)!==null||game.distance(99999)!==null)throw Error("Unknown ID must be null");
      if(game.pressed("KeyE")){game.state.sent=Number(game.state.sent??0)+1;game.send(${target},"raise",Number(game.state.sent));game.setRotation(${target},[0,90,0]);}
      if(game.pressed("KeyQ"))game.broadcast("raise",5);
    `});
    const original=p.scene.rows(),source=original.find(o=>o.id===ctl).script;
    // Simulate descheduling during the fixed engine prelude, before any
    // authored source. Keep the real QuickJS interrupt hook for user scripts.
    const evaluate = checker.Game.prototype.evaluate;
    checker.Game.prototype.evaluate = function(src,id) {
      if (id !== undefined) return evaluate.call(this,src,id);
      const clock = Date.now;
      let reads = 0;
      Date.now = () => clock() + (reads++ ? 100 : 0);
      try { return evaluate.call(this,src,id); }
      finally { Date.now = clock; }
    };
    try { new checker.Game(structuredClone(original),checker.compile(original)).close(); }
    finally { checker.Game.prototype.evaluate = evaluate; }
    assert.deepEqual(checker.typeScriptDiagnostics(source),[]);
    const type=checker.validateScriptDraft(original,ctl,'const count: number="oops";');
    assert.equal(type.ok,true);assert.equal(type.diagnostics[0].code,2322);assert.equal(type.diagnostics[0].line,1);
    const syntax=checker.validateScriptDraft(original,ctl,'const wrong: number = ;');assert.equal(syntax.ok,false);assert.equal(syntax.diagnostics[0].stage,"compile");
    const runtime=checker.validateScriptDraft(original,ctl,'game.setPosition(3,[0,0,0]);');assert.equal(runtime.ok,false);assert(runtime.diagnostics.some(x=>x.stage==="runtime"));
    const infinite=checker.validateScriptDraft(original,ctl,'while(true){}');assert.equal(infinite.ok,false);
    const importCheck=checker.typeScriptDiagnostics('import x from "../../../etc/passwd";');assert(importCheck.length>0);
    const missingHost=checker.typeScriptDiagnostics('fetch("https://example.test");require("node:fs");process.exit(0);');assert(missingHost.length>=3);
    // Sending to another scripted object's ID validates even when that script is
    // deliberately not executed during Check.
    assert.equal(checker.validateScriptDraft(original,ctl,`game.send(${target},"ok");`).ok,true);
    const workerResult=await checker.checkScriptDraft(original,ctl,source,path.resolve(process.env.TERSIVO_OUT||"out","script-check-worker.js"));assert.equal(workerResult.ok,true);assert.deepEqual(workerResult.diagnostics,[]);
    const valid=checker.validateScriptDraft(original,ctl,source);assert.equal(valid.ok,true);assert.deepEqual(valid.diagnostics,[]);assert.equal(valid.checkedFrames,1);
    assert.deepEqual(p.scene.rows(),original,"draft checker mutated real scene");
    const tick=(keys=[])=>{p.active.game.keys=new Set(keys);p.tick(1/60);return p.active.game.rows.find(o=>o.id===target);};
    p.play();assert.equal(tick().p[1],1);assert.equal(tick(["KeyE"]).p[1],1);assert.deepEqual(tick(["KeyE"]).r,[0,90,0]);
    assert.equal(tick(["KeyE"]).p[1],1,"holding key repeated message");tick();tick(["KeyE"]);assert.equal(tick().p[1],3);tick(["KeyQ"]);assert.equal(tick().p[1],8);
    p.stop();assert.deepEqual(p.scene.rows(),original);p.play();tick(["KeyE"]);assert.equal(tick().p[1],1);p.stop();
    for(const [body,expected] of [[`game.send(999,"raise",1);`,/Message target/],[`game.send(${target},"raise",{bad:1});`,/Invalid script message/],[`game.setPosition(3,[0,0,0]);`,/non-physical root leaf mesh/],[`game.state.large="z".repeat(2050);`,/Script state/],[`for(let i=0;i<9;i++)game.broadcast("test");`,/Game command budget/],[`while(true){}`,/Script #/]]){
      p.scene.run("set",{id:ctl,script:body});p.play();assert.throws(()=>tick(),expected);p.stop();
    }
    // 2,000 authored rows (the existing editor limit) must not interrupt a tiny
    // legacy script merely because large context objects are present.
    const many=Array.from({length:2000},(_,i)=>({id:i+1,name:"object"+i,kind:"Cube",role:"None",body:"Off",p:[i/2,0,0],r:[0,0,0],s:[1,1,1],script:i===0?'self.r[1]+=dt;const far=game.object(2000);if(!far||far.p[0]!==999.5)throw Error("Snapshot omitted an object");':''}));
    const large=new checker.Game(many,checker.compile(many));
    try{for(let i=0;i<4;i++)large.step(1/60);assert(many[0].r[1]>0);}finally{large.close();}
    console.log("PASS script API: real TypeScript semantic diagnostics, bounded QuickJS state, world-space query, next-frame targeted/broadcast messages, key edges, cross-object transforms, unsafe targets rejected, run resets, no host API.");
  }finally{p.close();fs.rmSync(tmp,{force:true,recursive:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
