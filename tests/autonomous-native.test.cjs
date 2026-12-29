const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  { pathToFileURL } = require("node:url");
async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-auto-native-"));
  let scene;
  try {
    const coreRoot = path.resolve(process.env.TERSIVO_CORE || "engine");
    require("esbuild").buildSync({
      stdin: {
        resolveDir: require("node:path").resolve(__dirname, "../src"),
        loader: "ts",
        contents:
          'export * from "./autonomous-agent";export * from "./autonomous-provider";export * from "./harness";export {Scene} from "./scene";export {initialize} from "./simulation";',
      },
      external: ["koffi"],
      alias: { esengine: coreRoot + "/sdk/dist/index.js" },
      bundle: true,
      format: "cjs",
      platform: "node",
      outfile: dir + "/runtime.cjs",
      logLevel: "error",
    });
    const src = coreRoot + "/build/wasm/public/sdk/";
    fs.copyFileSync(src + "esengine.js", dir + "/esengine.mjs");
    const {
      createAutonomousAgent,
      requestPlan,
      playtest,
      previewPlaytest,
      editContext,
      Scene,
      initialize,
    } = require(dir + "/runtime.cjs");
    await initialize();
    const native = await (
      await import(pathToFileURL(dir + "/esengine.mjs").href)
    ).default({ wasmBinary: fs.readFileSync(src + "esengine.wasm") });
    scene = new Scene(native);
    assert(scene.world.hasCpp);
    let revision = 0;
    const api = createAutonomousAgent({
      capture: () => ({ revision, rows: scene.rows(), next: scene.next }),
      unchanged: (b) => revision === b.revision,
      context: (rows, p, options) => editContext(rows, p, [], [], false,{},options),
      stage: (b) => {
        const s = new Scene(native, b.rows);
        s.next = b.next;
        return s;
      },
      test: playtest,
      model: (cfg, k, input, signal, onUsage) =>
        requestPlan(cfg, k, input, signal, onUsage, () => ""),
      commit: (b, actions) => {
        assert.equal(revision, b.revision);
        scene.batch(actions);
        revision++;
      },
    });
    const call=async (op, a) => {
      if (op === "state")
        return { objects: scene.rows(), count: scene.rows().length,revision };
      if(op === "playtest")return previewPlaytest(scene,revision,a,()=>{const s=new Scene(native,scene.rows(),scene.assets);s.next=scene.next;return s;});
      if (op === "undo") {
        scene.run("undo");
        revision++;
        return;
      }
      return {
        autoPlan: api.start,
        autoApprove: api.approve,
        autoStatus: api.status,
      }[op](a);
    };
    await require("./playtest-route-preview.cjs")(call);
    await require("./autonomous-e2e.cjs").scenario(call);
    // Real native transform roundtrip and real gameplay assertion, not a shallow JS fixture.
    const cube=scene.rows().find(row=>row.kind==="Cube");
    const noChange={message:"Set the cube position.",actions:[{op:"set",id:cube.id,p:cube.p}],
      test:{steps:[{keys:[],frames:1}],expect:{objectAt:{id:cube.id,p:cube.p,tolerance:.01}}}};
    const beforeRows=scene.rows(),beforeRevision=revision;
    const noOpApi=createAutonomousAgent({
      capture:()=>({revision,rows:scene.rows(),next:scene.next}), unchanged:b=>b.revision===revision,
      stage:b=>new Scene(native,b.rows), test:playtest, context:()=>({}), model:async()=>noChange,
      commit(){assert.fail("No-op must not reach the live scene.");}
    });
    const once=noOpApi.start({url:"http://localhost/v1/chat/completions",format:"Chat",model:"fixture",prompt:"Set the cube.",autoApply:true});
    const until=Date.now()+5000;
    while(!["failed","done"].includes(noOpApi.status().phase) && Date.now()<until)
      await new Promise(resolve=>setImmediate(resolve));
    const unchanged=noOpApi.status();
    assert.equal(unchanged.id,once.id);assert.equal(unchanged.phase,"failed");
    assert.equal(unchanged.report.passed,true);assert.match(unchanged.error,/did not change/);
    assert.deepEqual(scene.rows(),beforeRows);assert.equal(revision,beforeRevision);
    console.log("PASS no-op on a real native scene: green playtest, no commit or live revision change.");
    await require("./script-run-e2e.cjs")(call);
    await require("./staged-run-e2e.cjs")(call);
    await require("./world-staged-e2e.cjs")(call);
    const snapshot=scene.rows(),rev=revision;
    const goal={steps:[{keys:[],frames:1}],expect:{objectAt:{name:"Marker A",p:[2,.5,0],tolerance:.01}}};
    const stages=[{label:"Preparation",actions:[{op:"create",kind:"Group",name:"Marker A",script:"self.p[0]=2;"}],test:goal},{label:"Next",actions:[{op:"create",kind:"Sphere",name:"Marker B",p:[3,.5,0]}]}];
    const final={steps:[{keys:[],frames:1}],expect:{objectAt:{name:"Marker B",p:[3,.5,0],tolerance:.01}}};
    const preview=(plan,spec=final)=>previewPlaytest(scene,revision,{preview:{revision,stages:plan},...spec},()=>{const s=new Scene(native,scene.rows(),scene.assets);s.next=scene.next;return s;});
    const report=preview(stages);assert.equal(report.passed,true);assert.equal(report.stages.length,2);assert.equal(report.stages[1].regression,true);
    const invalid=structuredClone(stages);invalid[0].test.expect.objectAt.p=[5,.5,0];const fail=preview(invalid);assert.equal(fail.passed,false);assert.equal(fail.edits.length,1);
    assert.throws(()=>preview(stages,{...final,steps:[{keys:[],frames:240}]}),/240/);
    assert.equal(revision,rev);assert.deepEqual(scene.rows(),snapshot);
    console.log("PASS staged MCP preview handler: real native scratch/checkpoint/regression/final and failure isolation.");
  } finally {
    scene?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
