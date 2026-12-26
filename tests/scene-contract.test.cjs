// End to end through the shipped manual planner and MCP stdio bridge, and the
// native Scene methods behind the editor. Providers are deterministic local test
// fixtures. No UI, API credentials, paid models or user configs are involved.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const es = require("esbuild");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StdioClientTransport,
} = require("@modelcontextprotocol/sdk/client/stdio.js");

async function exercise(Project, core, tmp) {
  const dir = fs.mkdtempSync(path.join(tmp, "contract-"));
  const src = path.resolve(__dirname, "../src");
  const api = path.join(dir, "api.cjs"),
    mcp = path.join(dir, "bridge.cjs");
  const build = {
    bundle: true,
    platform: "node",
    external: ["koffi"],
    logLevel: "error",
  };
  es.buildSync({
    ...build,
    entryPoints: [path.join(src, "mcp.ts")],
    outfile: mcp,
  });
  es.buildSync({
    ...build,
    stdin: {
      resolveDir: src,
      contents:
        'export {applyRows} from "./scene-delta";export {campaignController} from "./campaign-api";export {worldTransforms} from "./world-transform";export {agent} from "./agent";export {projectPlanSchema} from "./campaign-schema";export {batch,previewPlaytest,queryScene} from "./harness";export {initialize} from "./simulation";export {saveProjectDocument} from "./project-io";',
    },
    outfile: api,
  });
  const {
    agent,
    projectPlanSchema,
    batch,
    previewPlaytest,
    queryScene,applyRows,campaignController,
    initialize,
    saveProjectDocument,
  } = require(api);
  await initialize();
  let revision = 0;
  const project = new Project(core);
  const scene = project.scene;
  const ctrl=campaignController({get:()=>({p:project,revision})});
  const calls = [];
  let reply;
  const server = http.createServer((req, res) => {
    let text = "";
    req.on("data", (chunk) => {
      text += chunk;
    });
    req.on("end", () => {
      if (req.url === "/model") {
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    message: "fixture",
                    actions: [reply],
                  }),
                },
              },
            ],
          }),
        );
        return;
      }
      const { op, a } = JSON.parse(text);
      if (op === "mcp_handshake") return res.end("{}");
      calls.push(op);
      try {
        let answer;
        if (op === "state")
          answer = {
            objects: scene.rows(),
            revision,
            assets: scene.assets,
            undo: !!scene.past.length,
            redo: !!scene.future.length,
          };
        else if(op==="project_propose"||op==="project_graph")answer=ctrl.op(op,a);
        else if (op === "scene_query")
          answer = queryScene(scene.rows(), revision, a);
        else if (op === "playtest")
          answer = previewPlaytest(scene, revision, a, () => {
            const copy = new scene.constructor(
              core,
              scene.rows(),
              scene.assets,
            );
            copy.next = scene.next;
            return copy;
          });
        else if (op === "apply_batch") {
          answer = batch(scene, revision, a);
          revision++;
        } else {
          answer = { id: scene.run(op, a) };
          revision++;
        }
        res.end(JSON.stringify(answer));
      } catch (e) {
        res.end(JSON.stringify({ error: e.message }));
      }
    });
  });
  const client = new Client({ name: "scene-contract-fixture", version: "1" });
  try {
    await new Promise((ok, no) =>
      server.once("error", no).listen(0, "127.0.0.1", ok),
    );
    const port = server.address().port;
    fs.mkdirSync(path.join(dir, "Tersivo"));
    fs.writeFileSync(
      path.join(dir, "Tersivo", "session.json"),
      JSON.stringify({ port, token: "fixture" }),
    );
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [mcp],
        env: { APPDATA: dir, XDG_CONFIG_HOME: dir },
      }),
    );
    const list = (await client.listTools()).tools;
    for (const op of ["create", "set", "delete"]) {
      const t = list.find((t) => t.name === op);
      assert(t, op);
      assert.equal(t.inputSchema.additionalProperties, false);
    }
    for (const [name, key] of [
      ["scene_query", "diagnostics"],
      ["playtest", "preview"],
      ["create", "mesh"],
    ])
      assert(
        list.find((t) => t.name === name)?.inputSchema.properties[key],
        name + " must advertise " + key,
      );
    await require("./mesh-route-contract.cjs")(
      async (name, args = {}) => {
        const response = await client.callTool({ name, arguments: args });
        assert(!response.isError, response.content[0].text);
        return JSON.parse(response.content[0].text);
      },
      async (expected) => {
        const saved = path.join(dir, "Passage.tersivo");
        saveProjectDocument(saved, project.serialize());
        const reopened = new Project(
          core,
          JSON.parse(fs.readFileSync(saved, "utf8")),
        );
        try {
          assert.deepEqual(reopened.scene.rows(), expected);
        } finally {
          reopened.close();
        }
      },
    );
    const model = async (edit) => {
      reply = edit;
      return agent(
        {
          url: "http://127.0.0.1:" + port + "/model",
          model: "fixture",
          format: "Chat",
          prompt: "Change the scene",
        },
        {},
        undefined,
        [],
        undefined,
        () => "",
      );
    };
    const proposal = (edit) =>
      projectPlanSchema.parse({
        revision: 0,
        actions: [{ op: "editObject", level: "test", edit }],
      });
    const direct = ({ op, ...a }) => scene.run(op, a);
    const bridge = ({ op, ...a }) =>
      client.callTool({ name: op, arguments: a });
    const id = direct({
      op: "create",
      kind: "Group",
      name: "Contract fixture",
    });
    const good = { op: "set", id, s: [-0.5, 0, 2] },
      before = scene.rows();
    const timeline = require("./timeline.test.cjs").graph();
    const animationEdit = {op:"set", id, timeline};
    assert.deepEqual((await model(animationEdit)).actions,[animationEdit]);
    assert.deepEqual(proposal(animationEdit).actions[0].edit, animationEdit);
    assert.equal(!!(await bridge(animationEdit)).isError,false);
    const readTimeline = async (q, pin=revision) => {
      const r=await bridge({op:"scene_query",ids:[id],timeline:{id,...q},revision:pin});
      assert(!r.isError,r.content[0].text);return JSON.parse(r.content[0].text).timeline;
    };
    const outline=await readTimeline({});
    assert.deepEqual(outline.transitions,timeline.transitions);
    const reconstructed={initial:outline.initial,states:[],transitions:outline.transitions};
    for (const name of outline.states) {
      const head=await readTimeline({state:name}),tracks=[];
      for(const property of head.tracks)tracks.push((await readTimeline({state:name,property})).track);
      reconstructed.states.push({name,duration:head.duration,loop:head.loop,tracks});
    }
    assert.deepEqual(reconstructed,timeline);
    assert((await bridge({op:"scene_query",timeline:{id,state:"Missing"}})).isError);
    assert((await bridge({op:"scene_query",timeline:{id},revision:revision-1})).isError);
    const measured = await bridge({op:"playtest",steps:[{keys:["KeyE"],frames:16}],
      expect:{timeline:{id,state:"Open",property:"r.y",value:90,tolerance:.001}}});
    assert(!measured.isError, measured.content[0].text);
    const measuredReport = JSON.parse(measured.content[0].text);
    assert.equal(measuredReport.passed,true, JSON.stringify(measuredReport));
    assert.equal(measuredReport.observed.timeline.value,90);
    scene.run("undo");assert.deepEqual(scene.rows(),before);
    console.log("PASS timeline via real stdio MCP and planner fixture: write graph, input transition and verify actual pose.");
    assert.deepEqual((await model(good)).actions, [good]);
    assert.deepEqual(proposal(good).actions[0].edit, good);
    assert.equal(!!(await bridge(good)).isError, false);
    assert.deepEqual(scene.rows().find((o) => o.id === id).s, good.s);
    scene.run("undo");
    assert.deepEqual(scene.rows(), before);
    batch(scene, 0, { revision: 0, actions: [good] });
    scene.run("undo");
    assert.deepEqual(scene.rows(), before);

    for (const bad of [
      { op: "set", id, s: [1, 1, 1_000_001] },
      { op: "create", kind: "Group", s: [1, 2] },
      { op: "set", id, s: [1, "1", 1] },
      { op: "set", id, scale: [2, 2, 2] }, // A misspelling must not look successful.
      { op: "set", id, parent: 100_000_001 },
      { op: "delete", id, extra: true },
      { op: "delete", id: 100_000_001 },
      { op: "set", id: 0, name: "ignored" },
    ]) {
      const callCount = calls.length,
        next = scene.next,
        undos = scene.past.length;
      await assert.rejects(model(bad));
      assert.throws(() => proposal(bad));
      assert.throws(() => direct(bad));
      assert.throws(() =>
        batch(scene, 0, { revision: 0, actions: [good, bad] }),
      );
      assert.equal((await bridge(bad)).isError, true);
      assert.equal(
        calls.length,
        callCount,
        "MCP rejects before the editor call",
      );
      assert.deepEqual(scene.rows(), before);
      assert.equal(scene.past.length, undos);
      assert.equal(scene.next, next);
    }
    assert.throws(() => direct({ op: "set", id, r: [0, Infinity, 0] }));
    const withScript = { op: "set", id, script: "self.r[1] += dt" };
    assert.deepEqual((await model(withScript)).actions, [withScript]);
    assert.throws(() => proposal(withScript), "campaign remains scriptless");
    const large = { op: "set", id, p: [100_001, 0, 0] };
    await assert.rejects(model(large)); // narrower single-turn budget, not the file format's physical limit
    proposal(large);
    direct(large);
    scene.run("undo");
    assert.deepEqual(scene.rows(), before);

    // Exercise actual MCP tool schemas, scratch allocation and atomic rollback.
    const ids = [5,3,-1].map(x => direct({op:"create",kind:"Cube",p:[x,1,1]}));
    const rigid = direct({op:"create",kind:"Cube",body:"Static"});
    const action = {op:"layout",mode:"group",ids,name:"Assembly"};
    const args = {revision,actions:[action]};
    const snap = scene.rows(), nextId = scene.next, history = scene.past.length;
    const invalidGroup = await bridge({op:"apply_batch",revision,actions:[{...action,ids:[ids[0],rigid]}]});
    assert(invalidGroup.isError);
    assert.deepEqual(scene.rows(),snap);
    assert.equal(scene.next,nextId);
    assert.equal(scene.past.length,history);
    const preview = await bridge({op:"playtest",steps:[{keys:[],frames:1}],preview:args});
    assert(!preview.isError,preview.content[0].text);
    assert.deepEqual(scene.rows(),snap);
    const response = await bridge({op:"apply_batch",...args});
    assert(!response.isError,response.content[0].text);
    assert.equal(JSON.parse(response.content[0].text).results[0].id,nextId);
    assert.equal(scene.rows().find(r=>r.id===ids[2]).p[0],-6);
    assert((await bridge({op:"apply_batch",...args})).isError);
    scene.run("undo");
    assert.deepEqual(scene.rows(),snap);
    const outer = direct({op:"create",kind:"Group",p:[2,3,1],r:[15,45,0],s:[-2,1,3]});
    for (const child of ids) direct({op:"set",id:child,parent:outer});
    const leaf = direct({op:"create",kind:"Sphere",parent:ids[2],p:[1,2,3]});
    const matrices = () => {
      const get = require(api).worldTransforms(new Map(scene.rows().map(r => [r.id,r])));
      return [...ids,leaf].map(id => get(id).elements);
    };
    const originalWorld = matrices();
    batch(scene,revision,{revision,actions:[action]});
    assert.equal(scene.items.get(leaf).parent,ids[2]);
    matrices().forEach((m,i) => m.forEach((v,k) => assert(Math.abs(v-originalWorld[i][k]) < 1e-8)));
    console.log("PASS MCP group preview, rollback, stale guard, Undo and nested world transforms");
    const pickup = direct({op:"create",kind:"Sphere",role:"Pickup",p:[0,1,0]});
    const hidden = direct({op:"create",kind:"Cube",parent:pickup,tags:["secret"],p:[0,2,0]});
    const beforePlay = scene.rows();
    const observed = await bridge({op:"playtest",steps:[{keys:[],frames:1}],
      preview:{revision,actions:[{op:"create",kind:"Cube",role:"Player",p:[0,1,0]}]},
      expect:{tagCount:{tag:"secret",count:0},result:"win",objectAt:{id:hidden,p:[0,2,0],tolerance:0.01}}});
    assert(!observed.isError,observed.content[0].text);
    const report = JSON.parse(observed.content[0].text);
    assert.equal(report.checks.result,true);
    assert.equal(report.checks.tagCount,true);
    assert.equal(report.checks.objectAt,false);
    assert.equal(report.passed,false);
    assert.deepEqual(scene.rows(),beforePlay);
    console.log("PASS MCP preview rejects objectAt under collected parent");
    const target=direct({op:"create",kind:"Cube",name:"Delta target"});
    for(let i=0;i<31;i++)direct({op:"create",kind:"Cube",name:"Delta "+i});
    async function read(sync){
      const result=await bridge({op:"scene_query",sync,limit:32,detail:"spatial",name:"Delta"});
      assert(!result.isError,result.content[0].text);
      return JSON.parse(result.content[0].text);
    }
    const first=await read(true);
    assert.equal(first.objects.length,32);
    assert(!(await bridge({op:"set",id:target,p:[5,4,3]})).isError);
    const patch=await read({cursor:first.cursor,revision:first.revision});
    const full=await read(true);
    assert.deepEqual(applyRows(first.objects,patch.delta),full.objects);
    assert.deepEqual((await read({cursor:patch.cursor,revision:revision-1})).objects,full.objects);
    assert.deepEqual((await read({cursor:first.cursor,revision:first.revision})).objects,full.objects);
    console.log("PASS stdio MCP sync + fallback, JSON bytes",...[full,patch].map(x=>Buffer.byteLength(JSON.stringify(x))));
    {
      const tags=["Маяк","team"];
      const bad=await bridge({op:"apply_batch",revision,actions:[{op:"set",id:target,tags},{op:"set",id:hidden,tags:["a","a"]}]});
      assert(bad.isError);assert.equal(scene.items.get(target).tags,undefined);
      const ok=await bridge({op:"set",id:target,tags});assert(!ok.isError,ok.content[0].text);
      const query=await bridge({op:"scene_query",tag:"Маяк"});
      const hits=JSON.parse(query.content[0].text).objects;
      assert.deepEqual(hits.map(o=>o.id),[target]);assert.deepEqual(hits[0].tags,tags);
      for(const count of [0,1]){
        const r=await bridge({op:"playtest",steps:[{keys:[],frames:1}],expect:{tagCount:{tag:"team",count}}});
        assert.equal(JSON.parse(r.content[0].text).passed,count===1);
      }
      console.log("PASS stdio exact tags, rollback and visible counts");
    }
    const usage=await bridge({op:"project_graph",revision,dependencies:{limit:1}});
    assert(!usage.isError,usage.content[0].text);
    assert(JSON.parse(usage.content[0].text).dependencies.references.length<=1);
    assert((await bridge({op:"project_graph",revision:revision-1,dependencies:{}})).isError);
    console.log("PASS dependency page and stale guard via MCP stdio");
    const pending=await bridge({op:"project_propose",revision,actions:[
      {op:"savePrefab",level:project.doc.current,name:"Test",entityId:target,linked:true,as:"$src"},
      {op:"copyObjects",level:project.doc.current,ids:[target],offset:[1,0,0]},
      {op:"updatePrefab",level:project.doc.current,prefab:"$src",entityId:target}]});
    assert(!pending.isError,pending.content[0].text);
    assert.equal(ctrl.review().changes[2].propagated.length,0);
    ctrl.decision(ctrl.review().id,false);
    assert.equal(project.doc.prefabs.length,0);
    const row = scene.rows()[0],
      invalid = project.serialize();
    invalid.levels[0].objects = [{ ...row, s: [1, 1, 1_000_001] }];
    assert.throws(() => new Project(core, invalid));
    const cap = project.serialize();
    cap.levels[0].objects = [{ ...row, id: 100_000_000 }];
    const maxProject = new Project(core, cap);
    try {
      assert.throws(() => maxProject.scene.run("create", { kind: "Cube" }));
      assert.equal(maxProject.scene.rows().length, 1);
      assert.equal(maxProject.scene.past.length, 0);
    } finally {
      maxProject.close();
    }
  } finally {
    await client.close().catch(() => {});
    server.closeAllConnections();
    if (server.listening) await new Promise((r) => server.close(r));
    project.close();
  }
}
module.exports = { exercise };
if (require.main === module)
  (async () => {
    const { Project, core, tmp } = await require("./project-test.cjs").setup();
    try {
      await exercise(Project, core, tmp);
      console.log(
        "PASS: native scene + stdio MCP + planner + campaign + batch contract parity",
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  })().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
