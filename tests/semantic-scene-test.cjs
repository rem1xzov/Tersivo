// Real, headless C++ registry; reference geometry is a separate Three.js graph. A loopback
// deterministic model tests the provider boundary and consent. No external API or credentials.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  http = require("node:http"),
  { pathToFileURL } = require("node:url");
async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-spatial-")),
    core = path.resolve(process.env.TERSIVO_CORE || "engine");
  let scene, server;
  try {
    require("esbuild").buildSync({
      stdin: {
        resolveDir: require("node:path").resolve(__dirname, "../src"),
        loader: "ts",
        contents: `export * from './semantic-scene';export * from './selection-agent';export { checkSelectionActions, listedSelectionAssets } from './selection-policy';export { ScriptScope } from './script-api';export { syncNodeTransform, worldTransforms } from './world-transform';export {editContext} from './harness';export {Scene} from './scene';`,
      },
      external: ["koffi"],
      alias: { esengine: core + "/sdk/dist/index.js" },
      bundle: true,
      format: "cjs",
      platform: "node",
      outfile: temp + "/runtime.cjs",
      logLevel: "error",
    });
    const src = core + "/build/wasm/public/sdk/";
    fs.copyFileSync(src + "esengine.js", temp + "/engine.mjs");
    const native = await (
      await import(pathToFileURL(temp + "/engine.mjs").href)
    ).default({ wasmBinary: fs.readFileSync(src + "esengine.wasm") });
    const {
      semanticPage,
      focusContext,
      editContext,
      selectedAgent, ScriptScope, syncNodeTransform, worldTransforms, checkSelectionActions, listedSelectionAssets,
      Scene,
    } = require(temp + "/runtime.cjs");
    const T = await import("three");
    const row = (id, data) => ({
      id,
      name: "Object " + id,
      kind: "Cube",
      p: [0, 0, 0],
      s: [1, 1, 1],
      r: [0, 0, 0],
      ...data,
    });
    const modelId = "88a67518-c427-46f8-b5ef-ee7e88b02560",
      r = [
        row(1, {
          name: "Room group",
          kind: "Group",
          p: [4, 3, -2],
          s: [2, 1, -1],
          r: [0, 90, 0],
        }),
        row(2, {
          parent: 1,
          name: "Window",
          r: [15, 0, 32],
          s: [3, 2, 0.25],
          p: [1.5, 2, -1],
        }),
        row(3, {
          kind: "Sphere",
          parent: 2,
          name: "Knob",
          p: [0.2, 0, 0],
          s: [0.03, 0.04, 0.05],
        }),
        row(4, { name: "Lamp", kind: "Light", p: [8, 9, 10] }),
        row(5, { kind: "Model", asset: modelId, name: "Imported vase" }),
        row(6, {
          name: "Floor plan",
          body: "Static",
          tilemap2d: { cells: ["..##", ".#.."], size: 1 },
        }),
        row(7, { kind: "Group", s: [0, 1, 1] }),
        row(8, {
          name: "Sprite",
          sprite2d: { columns: 1, rows: 1, frames: 1, fps: 1 },
        }),
      ];
    scene = new Scene(native, r, {
      [modelId]: { type: "Model", name: "Imported", data: "not consulted" },
    });
    assert(scene.world.hasCpp);
    let revision = 3;
    const rows = () => scene.rows(),
      id = {
        projectId: "88a67518-c427-46f8-b5ef-ee7e88b02561",
        sceneId: "room",
      };
    const query = (q) => semanticPage(rows(), revision, q, id);
    const selected = query({ detail: "spatial", ids: [2, 3, 5, 6, 7, 8] });
    const ref = new T.Group(),
      win = new T.Mesh(new T.BoxGeometry()),
      knob = new T.Object3D();
    ref.add(win);
    win.add(knob);
    [ref, win, knob].forEach((node, i) => {
      node.position.fromArray(r[i].p);
      node.scale.fromArray(r[i].s);
      node.rotation.set(...r[i].r.map((v) => T.MathUtils.degToRad(v)), "YXZ");
    });
    ref.updateMatrixWorld(true);
    const f = (v) => v.toArray().map((n) => Number(n.toFixed(3)));
    // Check render (editor/export), script frame, and semantic query against an independent Three graph.
    const tree = r.slice(0, 3).map(() => new T.Object3D());
    tree[0].add(tree[1]); tree[1].add(tree[2]);
    tree.forEach((node, i) => syncNodeTransform(node, r[i])); tree[0].updateMatrixWorld(true);
    const frame = hidden => new ScriptScope({rows: r, hidden: new Set(hidden), keys: new Set()}).begin().objects;
    const kWorld = f(knob.getWorldPosition(new T.Vector3()));
    assert.deepEqual(f(tree[2].getWorldPosition(new T.Vector3())), kWorld);
    assert.deepEqual(frame([]).find(o => o[0] === 3).slice(-3).map(x => +x.toFixed(3)), kWorld);
    assert.deepEqual(selected.objects[1].world, kWorld);
    assert.deepEqual(frame([1]).filter(x => x[0] <= 3), [], "hidden ancestors suppress descendant script queries");
    const chain = Array.from({length: 66}, (_, i) => row(i+1, { parent: i || null }));
    for (const order of [chain, [...chain].reverse()]) {
      const matrix = worldTransforms(new Map(order.map(o => [o.id,o])));
      for (const o of order) assert.equal(!!matrix(o.id), o.id<=65, "64 parent links max in either traversal order");
    }
    const cycle = [row(1, {parent:2}), row(2,{parent:1}), row(3,{parent:77})];
    const invalid = worldTransforms(new Map(cycle.map(o => [o.id,o])));
    cycle.forEach(o => assert.equal(invalid(o.id),null,"broken ancestors fail closed"));
    const bb = new T.Box3().setFromObject(win, true);
    const o = selected.objects[0];
    assert.deepEqual(o.world, f(win.getWorldPosition(new T.Vector3())));
    assert.deepEqual(o.bounds, { min: f(bb.min), max: f(bb.max) });
    assert.deepEqual(o.ancestors, [{ id: 1, name: "Room group" }]);
    assert.deepEqual(
      o.worldAxes,
      [0, 1, 2].map((n) =>
        f(new T.Vector3().setFromMatrixColumn(win.matrixWorld, n).normalize()),
      ),
    );
    assert.deepEqual(
      selected.objects[1].ancestors.map((o) => o.id),
      [1, 2],
    );
    assert.equal(selected.objects[2].boundsReason, "unknown-mesh");
    assert.deepEqual(selected.objects[3].bounds, {
      min: [1, 0, 0],
      max: [4, 2, 0],
    });
    assert.equal(selected.objects[4].worldAxes[0], null);
    assert.deepEqual(selected.objects[5].bounds, {
      min: [-0.5, -0.5, 0.03],
      max: [0.5, 0.5, 0.03],
    });
    assert.ok(
      query({ near: 2, relation: "inside" }).objects.some((o) => o.id === 3),
    );
    assert.deepEqual(
      query({ near: 2, relation: "above", ids: [4] }).objects.map((o) => o.id),
      [4],
    );
    assert.deepEqual(
      query({ near: 2, relation: "right", ids: [4] }).objects.map((o) => o.id),
      [4],
    );
    assert.deepEqual(
      query({ near: 2, relation: "left", ids: [1] }).objects.map((o) => o.id),
      [1],
    );
    assert.equal(
      query({ near: 2, relation: "near", radius: 2 }).objects[0].id,
      3,
    );
    assert.deepEqual(
      query({ under: 2 }).objects.map((o) => o.id),
      [3],
    );
    assert.throws(
      () => query({ near: 5, relation: "inside" }),
      /no known bounds/,
    );
    assert.throws(() => query({ revision: 2 }), /Scene changed/);
    assert.throws(() => query({ sceneId: "other" }), /Scene changed/);
    const big = Array.from({ length: 400 }, (_, i) =>
      row(i + 1, {
        parent: i === 0 ? null : i % 15 === 0 ? 1 : i,
        name: "Окно " + i + " набросок".repeat(4),
        script: "SECRET_OMIT".repeat(100),
      }),
    );
    let off = 0,
      all = [];
    do {
      const page = semanticPage(big, 1, {
        detail: "spatial",
        limit: 32,
        offset: off,
      });
      assert.ok(Buffer.byteLength(JSON.stringify(page)) <= 12288);
      assert(page.objects.length);
      all.push(...page.objects.map((o) => o.id));
      off = page.nextOffset;
    } while (off !== null);
    assert.deepEqual(
      all,
      big.map((o) => o.id),
    );
    const context = focusContext(big, 1, id, 350);
    const text = JSON.stringify(context);
    assert(!text.includes("SECRET"));
    assert(text.includes("Окно 349"));
    const bytes = Buffer.byteLength(text),
      raw = Buffer.byteLength(JSON.stringify(big));
    assert(bytes < 4000 && bytes < raw / 40);
    const bounded = focusContext([row(1, {}), ...Array.from({length:10}, (_,i) => row(i+2,{
      parent:1,rpg:{type:"npc",dialogue:["a".repeat(200),"b".repeat(200),"c".repeat(200)]},
    }))],revision,id,1);
    bounded.assets = {entries:[]};
    assert.equal(bounded.children.length,8);assert.equal(bounded.omittedChildren,2);
    assert.deepEqual(bounded.children[0].components.omitted,["rpg"]);
    assert(!JSON.stringify(bounded).includes("a".repeat(200)));
    assert.throws(()=>checkSelectionActions([{op:"set",id:2,rpg:null}],bounded), /outside the selected/);
    assert.throws(()=>checkSelectionActions([{op:"set",id:11,name:"guessed child"}],bounded), /outside the selected/);
    const owned = Object.fromEntries(Array.from({length:20},(_,i)=>[`asset${i}`,{type:"Model"}]));
    const names = Object.keys(owned).map(id=>({id,type:"Model",name:"C:\\name\\item.glb"}));
    const listed=listedSelectionAssets([...names,{id:"not-owned",type:"Model",name:"external"}],owned);
    assert.equal(listed.entries.length,16);assert.equal(listed.omitted,4);assert.equal(listed.entries[0].name,"item.glb");
    const plain = editContext(big, "Перекрась #350", [], [], false, id);
    if (process.env.TERSIVO_TOKEN_FIXTURE) {
      fs.mkdirSync(process.env.TERSIVO_TOKEN_FIXTURE, { recursive: true });
      for (const [k, v] of Object.entries({
        full: big,
        metadata: plain,
        focus: context,
      }))
        fs.writeFileSync(
          path.join(process.env.TERSIVO_TOKEN_FIXTURE, k + ".json"),
          JSON.stringify(v),
        );
    }
    assert.equal(plain.objects[0].id, 350);
    assert(!JSON.stringify(plain).includes("SECRET"));
    const sel = selectedAgent({
      catalog: () => [{ id:modelId, type:"Model", name:"some/local/path/Vase.glb" }],
      current: () => ({ scene, revision, ...id }),
      set: (a) => {
        scene.run("set", a);
        revision++;
        return { ok: true };
      },
    });
    const target = { ...id, revision, objectId: 2 };
    sel.update(target);
    assert.equal(sel.identity().selectedId, 2);
    const input = [];
    let reply, late;
    server = http.createServer(async (req, res) => {
      let b = "";
      for await (const chunk of req) b += chunk;
      input.push(JSON.parse(JSON.parse(b).messages.at(-1).content));
      if (late) await late;
      res.end(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(reply) } }],
        }),
      );
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const cfg = {
      target,
      url: "http://127.0.0.1:" + server.address().port + "/v1/chat/completions",
      format: "Chat",
      model: "fixture",
      prompt: "Добавь шторы к этому окну",
    };
    const ask = () => sel.ask(cfg, () => null);
    reply = {
      message: "Добавлю шторы",
      actions: [
        {
          op: "create",
          kind: "Cube",
          name: "Штора",
          parent: 2,
          p: [-0.5, 0, 0.2],
        },
      ],
    };
    const plan = await ask();
    assert.equal(input[0].scene.focus.id, 2);
    assert.equal(input[0].request, cfg.prompt);
    assert(!JSON.stringify(input[0]).includes("not consulted"));
    assert.equal(scene.items.size, r.length);
    assert.equal(plan.actions[0].parent, 2);
    assert.equal(plan.requiresReview,false);
    assert.deepEqual(input[0].scene.assets.entries,[{id:modelId,type:"Model",name:"Vase.glb"}]);
    assert(!JSON.stringify(input[0]).includes("some/local"));
    sel.fence(target, plan.stamp);
    scene.batch(plan.actions);
    assert.equal(scene.rows().at(-1).parent, 2);
    scene.run("undo");
    const good = reply;
    // Explicit, matching-scope review may edit a visible direct child and add a real project model.
    reply = {message:"Fit the handle",actions:[
      {op:"set",id:3,name:"Brass handle"},
      {op:"create",kind:"Model",parent:2,asset:modelId,p:[0,1,0]},
    ]};
    let reviewed=await ask();
    assert(reviewed.requiresReview);
    sel.fence(target,reviewed.stamp);
    scene.batch(reviewed.actions);
    assert.equal(rows().find(o=>o.id===3).name,"Brass handle");
    assert.equal(rows().at(-1).asset,modelId);assert.equal(rows().at(-1).parent,2);
    assert.equal(rows().find(o=>o.id===4).name,"Lamp");
    scene.run("undo");
    // Root mesh gameplay: validate and commit a trigger through the real Scene, without touching neighbours.
    const rootTarget={...target,objectId:5};sel.update(rootTarget);
    const unchanged=rows().filter(o=>o.id!==5);
    reply = {message:"Show a welcome message once",actions:[{op:"set",id:5,trigger:{when:"enter",radius:2,message:"Welcome",once:true}}]};
    reviewed=await sel.ask({...cfg,target:rootTarget},()=>null);
    assert(reviewed.requiresReview);assert.equal(rows().find(o=>o.id===5).trigger,undefined);
    sel.fence(rootTarget,reviewed.stamp);scene.batch(reviewed.actions);
    assert.equal(rows().find(o=>o.id===5).trigger.message,"Welcome");
    assert.deepEqual(rows().filter(o=>o.id!==5),unchanged);
    scene.run("undo");sel.update(target);
    for (const actions of [
      [{ op: "set", id: 4, name: "Wrong" }],
      [{ op: "create", kind: "Cube" }],
      [{ op: "set", id: 2, script: "x" }],
      [{ op: "delete", id: 2 }],
      [{ op:"set",id:3,parent:4 }], [{ op:"set",id:3,script:"self.p[0]++" }],
      [{ op:"create",kind:"Cube",parent:3 }], [{ op:"set",id:2,asset:modelId }],
      [{ op:"create",kind:"Model",parent:2,asset:"a8af7518-c427-46f8-b5ef-ee7e88b02560" }],
      [{ op:"set",id:2,texture:modelId }],
    ]) {
      reply = { message: "invalid", actions };
      await assert.rejects(ask, /outside the selected/);
    }
    reply = good;
    const before = input.length;
    let release;
    late = new Promise((r) => (release = r));
    const req = ask();
    while (input.length === before) await new Promise((r) => setTimeout(r, 5));
    sel.update({ ...target, objectId: 4 });
    sel.update(target);
    release();
    await assert.rejects(req, /Selection changed/);
    late = null;
    assert.throws(() => sel.fence(target, plan.stamp), /Selection changed/);
    assert.deepEqual(
      rows().map((o) => o.name),
      r.map((o) => o.name),
    );
    assert.throws(
      () => sel.set({ target, patch: { id: 4 } }),
      /Invalid object/,
    );
    assert(sel.set({ target, patch: { color: "#ee3300" } }).ok);
    assert.throws(
      () => sel.set({ target, patch: { color: "#ffffff" } }),
      /changed/,
    );
    assert.equal(rows()[1].color, "#ee3300");
    console.log(
      "PASS real native registry + independently composed renderer matrices and AABBs; axes, tile, degenerate scale, distances/containment, directions, identity, complete bounded paging; fixture focused provider, direct child, rejection, race and approved undo. UTF-8 bytes for 400 scripted entities: raw=" +
        raw +
        ", focus=" +
        bytes +
        " (not a tokenizer measurement).",
    );
  } finally {
    if (server) {
      server.closeAllConnections();
      server.close();
    }
    scene?.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
