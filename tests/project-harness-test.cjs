const assert = require("node:assert/strict"),
  fs = require("fs"),
  path = require("path"),
  es = require("esbuild");
const { setup, sample } = require("./project-test.cjs");
(async () => {
  const { core, tmp } = await setup(),
    target = path.join(tmp, "harness.cjs");
  es.buildSync({
    stdin: {
      contents:
        'export * from "./campaign-harness";export {campaignController} from "./campaign-api";export { initialize } from "./simulation";export {Project} from "./project";export {platformerTemplate} from "./platformer2d";',
      resolveDir: require("node:path").resolve(__dirname, "../src"),
    },
    alias: {
      esengine: path.resolve(
        process.env.TERSIVO_CORE || "engine",
        "sdk/dist/index.js",
      ),
    },
    platform: "node",
    bundle: true,
    external: ["electron", "koffi"],
    outfile: target,
    logLevel: "error",
  });
  const {
    Project,
    campaignController,
    projectTransactions,
    campaignGraph,
    campaignPlaytest,
    platformerTemplate,
    initialize,
  } = require(target);
  await initialize();
  let p = new Project(core, sample(), platformerTemplate),
    rev = 4,
    dirty = false,
    now = 100;
  const io = {
    get: () => ({ p, revision: rev, dirty }),
    swap: (next, d = true) => {
      p = next;
      dirty = d;
      return ++rev;
    },
  };
  const tx = projectTransactions(io, () => now),
    snapshot = () => JSON.stringify(p.serialize()),
    initial = snapshot(),
    initialScene = p.scene;
  try {
    const g = campaignGraph(p, rev, { level: "west", limit: 1 });
    assert.deepEqual(g.path, ["east", "west"]);
    assert.equal(g.page.objects.length, 1);
    assert.equal(g.page.nextOffset, 1);
    assert(!JSON.stringify(g).includes("base64"));
    assert(!JSON.stringify(g).includes('"script"'));
    const route = {
      steps: [
        { keys: ["KeyD"], frames: 110, level: "east" },
        { keys: ["KeyA"], frames: 110, level: "west" },
      ],
      expect: { result: "win", visited: ["east", "west"] },
    };
    const played = campaignPlaytest(p, route);
    assert(played.passed);
    // A terminal result and correct visited list are insufficient if the
    // requested route contains an interaction that was never delivered.
    const addTail=(part)=>({...route,steps:[...route.steps,part]});
    for(const tail of [{keys:["KeyE"],frames:1},{keys:[],frames:1,level:"west"}]){
      const skipped=campaignPlaytest(p,addTail(tail));
      assert.equal(skipped.result,"win");
      assert.deepEqual(skipped.visited,route.expect.visited);
      assert.equal(skipped.passed,false,"campaign cannot drop an input/level requirement");
      assert.match(skipped.reason,/step 3/i);
      assert.deepEqual(skipped.checks.find(c=>c.name==="step3.executed"),{name:"step3.executed",expected:true,actual:false,pass:false});
    }
    assert.equal(campaignPlaytest(p,addTail({keys:[],frames:1})).passed,true);
    const wrongLevel=campaignPlaytest(p,{steps:[{keys:[],frames:1,level:"west"}],
      expect:{result:"running",visited:["east"]}});
    assert.equal(wrongLevel.passed,false);
    assert.deepEqual(wrongLevel.checks.find(c=>c.name==="step1.executed"),{name:"step1.executed",expected:true,actual:false,pass:false});
    assert.equal(snapshot(), initial);
    assert.equal(p.scene, initialScene);
    const scope = {
      revision: rev,
      actions: [
        { op: "addLevel", name: "Rail route", as: "$rail", mode: "2d" },
        { op: "linkWin", level: "east", to: "$rail" },
        {
          op: "savePrefab",
          level: "west",
          entityId: 5,
          name: "Beacon variant",
          as: "$beacon",
        },
        { op: "placePrefab", level: "west", prefab: "$beacon", at: [1, 1, 1] },
        {
          op: "editObject",
          level: "west",
          edit: { op: "set", id: 2, color: "#abcd32" },
        },
      ],
      test: {
        steps: [
          { level: "east", keys: ["KeyD"], frames: 110 },
          { level: "$rail", keys: ["KeyD"], frames: 300 },
        ],
        expect: { result: "win", visited: ["east", "$rail"] },
      },
    };
    assert.throws(
      () => tx.propose({ ...scope, revision: 1 }, "test"),
      /revision/,
    );
    const broken = structuredClone(scope);
    broken.actions.push({
      op: "editObject",
      level: "east",
      edit: { op: "set", id: 2000, name: "No" },
    });
    assert.throws(() => tx.propose(broken, "test"), /Unknown entity/);
    assert.equal(snapshot(), initial);
    const disallowed = structuredClone(scope);
    disallowed.actions[4].edit.script = "return";
    assert.throws(() => tx.propose(disallowed, "test"));
    assert.equal(snapshot(), initial);
    const declined = tx.propose(scope, "test");
    assert.equal(tx.review().changes.length, 5);
    assert.equal(tx.decision(declined.id, false).status, "declined");
    assert.equal(snapshot(), initial);
    assert.equal(rev, 4);
    const stale = tx.propose(scope, "test");
    rev++;
    assert.equal(tx.status(stale.id).status, "stale");
    assert.throws(() => tx.decision(stale.id, true));
    assert.equal(snapshot(), initial);
    scope.revision = rev;
    const timed = tx.propose(scope, "test");
    now += 600001;
    assert.equal(tx.status(timed.id).status, "expired");
    assert.equal(snapshot(), initial);
    const wrong = structuredClone(scope);
    wrong.test.expect.result = "lose";
    const failed = tx.propose(wrong, "test");
    assert.equal(tx.decision(failed.id, true).status, "test_failed");
    assert.equal(snapshot(), initial);
    assert.equal(rev, scope.revision);
    const yes = tx.propose(scope, "test");
    assert.equal(snapshot(), initial);
    const accepted = tx.decision(yes.id, true);
    assert.equal(accepted.status, "committed", JSON.stringify(accepted));
    assert(accepted.report.passed);
    assert.equal(
      accepted.report.events.filter((e) => e.event === "win").length,
      2,
    );
    assert.equal(p.doc.current, "east");
    assert.equal(rev, scope.revision + 1);
    assert(dirty);
    assert(tx.info().canUndo);
    assert.deepEqual(
      p.doc.levels[0].objects,
      JSON.parse(initial).levels[0].objects,
    );
    assert.equal(p.doc.levels[0].next, accepted.aliases.$rail);
    assert.equal(
      p.doc.levels[1].objects.find((o) => o.id === 2).color,
      "#abcd32",
    );
    tx.revert();
    assert.equal(snapshot(), initial);
    assert.equal(p.scene, initialScene);
    assert.equal(dirty, false);
    assert(!tx.info().canUndo);
    // A stale local approval cannot revert unrelated work after the accepted batch.
    const second = tx.propose({ ...scope, revision: rev }, "test");
    assert.equal(tx.decision(second.id, true).status, "committed");
    rev++;
    assert(!tx.info().canUndo);
    assert.throws(() => tx.revert());
    assert.throws(() =>
      campaignPlaytest(p, {
        steps: [
          { keys: [], frames: 360 },
          { keys: [], frames: 360 },
          { keys: [], frames: 2 },
        ],
        expect: { result: "running" },
      }),
    );
    const graphAfter = campaignGraph(p, rev);
    assert(graphAfter.levels.find((l) => l.id === "west").reachable === false);
    let asked = false;
    const controller = campaignController({
      ...io,
      model: async (cfg, input, instructions) => {
        asked = true;
        assert.equal(cfg.model, "fixture");
        assert(!JSON.stringify(input).includes("base64"));
        assert(instructions.includes("addLevel"));
        return { actions: [{ op: "menu", enabled: true, title: "Reviewed" }] };
      },
    });
    const r = await controller.plan({
      format: "Chat",
      url: "http://localhost:11434/v1/chat/completions",
      model: "fixture",
      prompt: "Change the campaign title",
    });
    assert(asked);
    assert.equal(r.status, "awaiting_user");
    assert.notEqual(p.doc.title, "Reviewed");
    assert.equal(controller.decision(r.id, true).status, "committed");
    assert.equal(p.doc.title, "Reviewed");
    const persisted = JSON.parse(JSON.stringify(p.serialize()));
    const reread = new Project(core, persisted, platformerTemplate);
    assert.equal(campaignGraph(reread, rev).path[1], p.doc.levels.at(-1).id);
    reread.close();
    assert.throws(() =>
      controller.op("project_propose", { statusId: r.id, revision: rev }),
    );
    assert.throws(() =>
      controller.op("campaign_playtest", { revision: 0, ...route }),
    );
    controller.revert();
    console.log(
      "PASS: real isolated 3D→2D campaign, path/goal pagination, prefab aliases and object edits across levels, rejection/stale/expiry/failed tests leave scene and history untouched, atomic host swap, local undo restores dirty state and preserves unrelated edits; v3 reopen, provider fixture plan/approve.",
    );
  } finally {
    p.close();
    fs.rmSync(tmp, { force: true, recursive: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
