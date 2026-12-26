// Run from the repository root with dependencies installed: node harness-test.cjs.
// Bundles the production functions; no model/server, editor or WASM scene registry mock.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-harness-"));
  try {
    const out = path.join(dir, "harness.cjs");
    require("esbuild").buildSync({
      stdin: {
        contents:
          'export * from "./harness"; export { initialize } from "./simulation";',
        resolveDir: require("node:path").resolve(__dirname, "../src"),
        loader: "ts",
      },
      bundle: true,
      platform: "node",
      outfile: out,
      logLevel: "warning",
    });
    const { queryScene, playtest, editContext, initialize, batch } = require(
      out,
    );
    await initialize();
    const row = (id, data) => ({
      id,
      kind: "Cube",
      name: "Box " + id,
      role: "None",
      body: "Off",
      mass: 1,
      bounce: 0,
      p: [0, 0.5, 0],
      r: [0, 0, 0],
      s: [1, 1, 1],
      ...data,
    });
    require("./playtest-route.cjs")(playtest, row);
    const rows = [
      row(1, {
        kind: "Floor",
        p: [0, -0.1, 0],
        s: [10, 0.2, 10],
        body: "Static",
      }),
      row(2, { role: "Player", speed: 4 }),
      row(3, { kind: "Sphere", p: [1.6, 0.5, 0], role: "Pickup" }),
    ];
    const request = {
      steps: [{ keys: ["KeyD"], frames: 60 }],
      expect: { minScore: 1, result: "win" },
    };
    const hiddenChild = playtest([...rows,row(4,{parent:3,p:[0,2,0]})],{
      steps:request.steps,expect:{result:"win",objectAt:{id:4,p:[0,2,0],tolerance:0.1}},
    });
    assert.equal(hiddenChild.checks.result,true);
    console.log("Hidden pickup child accepted:",hiddenChild.passed);
    assert.equal(hiddenChild.checks.objectAt,false);
    assert.equal(hiddenChild.passed,false);
    const hiddenScript = playtest([
      ...rows, row(4,{role:"Pickup",p:[12,1,0]}),
      row(5,{parent:3}),row(6,{parent:5,script:'if(time > 0.6) game.finish("lose");'}),
    ],{steps:request.steps,expect:{result:"running",minScore:1}});
    console.log("Hidden descendant script outcome:",hiddenScript.result);
    assert.equal(hiddenScript.checks.minScore,true);
    assert.equal(hiddenScript.result,"running");
    const before = JSON.stringify(rows);
    const a = playtest(rows, request),
      b = playtest(rows, request);
    assert.deepEqual(a, b);
    assert.equal(a.passed, true);
    assert.equal(a.result, "win");
    assert.equal(JSON.stringify(rows), before);
    assert.equal(
      playtest(rows, {
        steps: [{ keys: [], frames: 1 }],
        expect: { result: "win" },
      }).passed,
      false,
    );
    assert.equal(
      playtest(rows, { steps: [{ keys: [], frames: 1 }] }).passed,
      null,
    );
    assert.throws(
      () =>
        playtest(rows, {
          steps: [
            { keys: [], frames: 200 },
            { keys: [], frames: 50 },
          ],
        }),
      /240/,
    );
    const tree = [
      row(1, { kind: "Group", p: [10, 0, 0], r: [0, 90, 0], s: [2, 2, 2] }),
      row(2, { parent: 1, p: [1, 0, 0] }),
      row(3, { p: [10, 0, -1] }),
    ];
    const q = queryScene(tree, 9, { near: 3, radius: 1.1 });
    assert.equal(q.revision, 9);
    assert.equal(q.total, 2);
    assert.deepEqual(
      q.objects.map((x) => x.id),
      [1, 2],
    );
    assert.deepEqual(q.objects[1].world, [10, 0, -2]);
    assert.equal(q.objects[1].distance, 1);
    assert.throws(() => queryScene(tree, 2, { near: 8 }), /Unknown entity/);
    assert.throws(() => queryScene(tree, 2, { radius: 1 }), /requires near/);
    assert.equal(queryScene(tree, 1, { limit: 1 }).nextOffset, 1);
    assert.deepEqual(
      queryScene(tree, 1, { name: "box 2" }).objects.map((o) => o.id),
      [2],
    );
    assert.throws(
      () => batch({}, 1, { revision: 0, actions: [{ op: "delete", id: 2 }] }),
      /Scene changed/,
    );
    const siblings = [
      row(1, {p:[8,1,1]}), row(2, {p:[2,2,2]}), row(3, {p:[0,3,3]}),
      row(4, {parent:1}),
    ];
    const layout = {op:"layout", ids:[1,3,2], mode:"distribute", axis:"x"};
    const layoutRequest = (...actions) => batch({
      rows: () => siblings, batch: edits => edits,
    }, 7, {revision:7, actions});
    assert.deepEqual(layoutRequest(layout).results, [{op:"set", id:2, p:[4,2,2]}]);
    assert.deepEqual(layoutRequest({...layout, mode:"align", axis:"y"}).results, [
      {op:"set", id:3, p:[0,1,3]}, {op:"set", id:2, p:[2,1,2]},
    ]);
    for (const ids of [[1,2,2], [1,2,9], [1,2,4], [1,2], [1], Array(26).fill(1)])
      assert.throws(() => layoutRequest({...layout, ids}));
    assert.throws(() => layoutRequest(layout, layout), /alone/);
    assert.throws(() => layoutRequest({...layout, script:"bad"}));
    assert.deepEqual(layoutRequest({...layout,mode:"step",amount:-2}).results, [
      {op:"set",id:3,p:[6,3,3]}, {op:"set",id:2,p:[4,2,2]},
    ]);
    assert.deepEqual(layoutRequest({...layout,mode:"shift",amount:-2}).results.map(a=>a.p[0]),[6,-2,0]);
    for (const amount of [0,Infinity,NaN,1e6])
      assert.throws(()=>layoutRequest({...layout,mode:"shift",amount}));
    assert.throws(()=>layoutRequest({...layout,mode:"group"}));
    assert.throws(()=>layoutRequest({op:"layout",mode:"group",ids:Array.from({length:25},(_,i)=>i+1)}));
    assert.deepEqual(siblings[1].p, [2,2,2]);
    const large = Array.from({ length: 2000 }, (_, i) =>
      row(i + 1, { script: "x".repeat(2000) }),
    );
    const ctx = editContext(large, "Move #1999", [], [], false);
    assert.equal(ctx.objects[0].id, 1999);
    assert.equal(ctx.objects[0].script, undefined);
    assert.equal(ctx.objects[0].scriptOmittedChars, 2000);
    assert(ctx.omittedObjects > 1900);
    assert(JSON.stringify(ctx).length < 20000);
    const compact=editContext(large,"Move #1999",[],[],false,{}, {compact:true,ids:[1750,1760]});
    assert.equal(compact.objects[0].id,1750);assert.equal(compact.objects[1].id,1760);assert(compact.objects.every(o=>!o.script));
    assert(Buffer.byteLength(JSON.stringify(compact))<Buffer.byteLength(JSON.stringify(ctx))*.85);
    console.log("Compact repair context bytes:",Buffer.byteLength(JSON.stringify(ctx)),"→",Buffer.byteLength(JSON.stringify(compact)));
    console.log(
      "PASS: fixed-step win, failed/unset expectations, isolation, bounds, world transforms, paging, revision guard, compact provider context",
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
