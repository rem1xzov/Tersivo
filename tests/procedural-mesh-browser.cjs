// Exercise actual editor and offline HTML entry points with public apply_batch
// and native Scene/Project. Only desktop IPC transport is replaced in Chromium.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { pathToFileURL } = require("node:url"),
  es = require("esbuild"),
  { chromium } = require("playwright");
const { recipe, create } = require("./procedural-mesh.test.cjs");
const root = path.resolve(__dirname, "..");
async function sample(page, locator) {
  const shot = await page.locator(locator).screenshot();
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(
      await (await fetch("data:image/png;base64," + data)).blob(),
    );
    const c = document.createElement("canvas");
    c.width = bitmap.width;
    c.height = bitmap.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const p = ctx.getImageData(0, 0, c.width, c.height).data;
    let magenta = 0,
      green = 0;
    for (let i = 0; i < p.length; i += 4) {
      const r = p[i],
        g = p[i + 1],
        b = p[i + 2];
      if (r > 90 && r > g * 1.35 && b > g * 1.3) magenta++;
      if (g > 85 && g > r * 1.35 && g > b * 1.1) green++;
    }
    return { magenta, green };
  }, shot.toString("base64"));
}
async function painted(page, locator) {
  let s;
  for (let i = 0; i < 8; i++) {
    s = await sample(page, locator);
    if (s.magenta > 200 && s.green > 25) return s;
  }
  assert.fail(
    "Procedural part colors not visible in " +
      locator +
      ": " +
      JSON.stringify(s),
  );
}
(async () => {
  const { Project, campaignController, core, tmp, out, exportGame, saveProjectDocument } =
    await require("./project-test.cjs").setup();
  let project, browser;
  try {
    project = new Project(core);
    let s = project.scene,
      rev = 1;
    const bundle = path.join(tmp, "harness.cjs");
    es.buildSync({
      stdin: {
        contents:
          'export {batch} from "./harness";export {selectedAgent} from "./selection-agent";',
        resolveDir: path.join(root, "src"),
      },
      outfile: bundle,
      platform: "node",
      bundle: true,
    });
    const { batch, selectedAgent } = require(bundle);
    const apply = (actions) => {
      const r = batch(s, rev, { revision: rev, actions });
      rev++;
      return r;
    };
    const original = s.rows();
    assert.throws(
      () => apply([create, { ...create, body: "Static" }]),
      /collider3d/,
    );
    assert.deepEqual(s.rows(), original);
    const [{ id }] = apply([
      { op: "delete", id: 2 },
      { ...create, p: [0, 1.35, 0], s: [2, 2, 2] },
    ]).results.slice(-1);
    const before = s.rows();
    s.run("undo");
    assert.deepEqual(s.rows(), original);
    s.run("redo");
    assert.deepEqual(s.rows(), before);
    apply([
      {
        op: "set",
        id,
        body: "Static",
        collider3d: { parts: [{ shape: "box", size: [1, 1, 1] }] },
      },
    ]);
    s.run("play");
    assert(s.physics.bodies.get(id));
    s.run("stop");
    const prefab = project.edit({
      op: "prefabSave",
      entityId: id,
      name: "Beacon prefab",
    });
    const save = path.join(tmp, "Model.tersivo");
    saveProjectDocument(save, project.serialize());
    project.close();
    project = new Project(core, JSON.parse(fs.readFileSync(save, "utf8")));
    s = project.scene;
    assert.deepEqual(s.items.get(id).mesh, recipe);
    assert.deepEqual(
      project.serialize().prefabs.find((x) => x.id === prefab.id).objects[0]
        .mesh,
      recipe,
    );
    const errors = [],
      net = [];
    const track = (page) => {
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("request", (r) => {
        if (/^https?:/.test(r.url())) net.push(r.url());
      });
    };
    browser = await chromium.launch({
      executablePath: process.env.CHROME_EXECUTABLE || undefined,
      args: [
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
      ],
    });
    const ed = await browser.newPage({
      viewport: { width: 1360, height: 840 },
      locale: "ru-RU",
    });
    track(ed);
    const focus = selectedAgent({
      current: () => ({
        scene: s,
        projectId: project.info().id,
        sceneId: project.info().current,
        revision: rev,
      }),
      set: (a) => {
        s.run("set", a);
        rev++;
        return { ok: true };
      },
    });
    const ctrl=campaignController({get:()=>({p:project,revision:rev}),swap(next){
      project=next;s=next.scene;return ++rev;
    }});
    await ed.exposeFunction("call", async (op, a) => {
      if(op==="project_graph")return ctrl.op(op,a);
      if(op==="projectLocal")return ctrl.local(a,focus.identity().selectedId);
      if(op==="projectRollback"||op==="projectRedo")return ctrl.revert(op==="projectRedo");
      if (op === "viewState") {
        const token = String(rev);
        if (a === token) return { token, unchanged: true };
        return {
          token,
          revision: rev,
          snapshot: {
            revision: rev,
            campaign: project.info(), projectReview:ctrl.info(),
            objects: s.rows(),
            assets: [],
            game: null,
            errors: [],
            collisions: [],
            platform: "linux",
            native: true,
            count: s.items.size,
            playing: false,
            frame: 0,
            undo: !!s.past.length,
            redo: !!s.future.length,
            project: "Procedural",
          },
        };
      }
      if (op === "apply_batch") {
        const result = batch(s, rev, a);
        rev++;
        return result;
      }
      if (op === "undo" || op === "redo") {
        s.run(op);
        rev++;
        return {ok:true};
      }
      if (op === "selectionUpdate") return focus.update(a);
      if (op === "selectionSet") return focus.set(a);
      if (op === "create") {
        const id = s.run(op, a);
        rev++;
        return { id };
      }
      if (op === "report") errors.push(String(a));
      if (op === "mcpEvidence") return { external: [] };
      if (op === "profilesInit" || op === "profilesState")
        return { profiles: [] };
      return {};
    });
    await ed.goto(pathToFileURL(path.join(root, "index.html")).href);
    await ed
      .locator("#tree button")
      .filter({ hasText: "Signal beacon" })
      .click();
    await ed.click("#entity-tags summary");
    await ed.fill("#entity-tags input","Маяк, blue");
    await ed.click("#entity-tags form > button");
    await ed.waitForFunction(()=>document.querySelector("#entity-tags div").textContent.includes("Маяк"));
    assert.deepEqual(s.items.get(id).tags,["Маяк","blue"]);
    await ed.click("#entity-tags summary");
    const inspector = ed.locator("#proceduralGeometry");
    await inspector.locator("summary").click();
    assert.equal(
      await inspector.locator("summary").innerText(),
      "Процедурная модель",
    );
    assert.deepEqual(
      JSON.parse(await inspector.locator("textarea").inputValue()),
      recipe,
    );
    await inspector.locator("textarea").fill('{"parts":[]}');
    await inspector.locator("button").click();
    assert.match(await inspector.locator("output").innerText(), /Некорректное/);
    const amended = structuredClone(recipe);
    amended.parts[1].depth = 0.45;
    await inspector.locator("textarea").fill(JSON.stringify(amended));
    await inspector.locator("button").click();
    await ed.waitForFunction(
      () =>
        JSON.parse(document.querySelector("#proceduralGeometry textarea").value)
          .parts[1].depth === 0.45,
    );
    for (let i = 0; i < 30 && s.items.get(id).mesh.parts[1].depth !== 0.45; i++)
      await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(s.items.get(id).mesh, amended);
    const editorPixels = await painted(ed, "#port canvas");
    const markers = apply([[-3,1,-1],[-2,1.5,-1],[3,2,-1]].map((p,i) => ({
      op:"create", kind:"Sphere", name:"Marker " + i, p, s:[0.5,0.5,0.5],
    }))).results.map(r => r.id);
    const positions = () => s.rows().filter(r => markers.includes(r.id)).map(r => r.p);
    const initial = positions();
    const clickEdit = async selector => {
      const current = rev;
      await ed.locator(selector).click();
      await ed.waitForFunction(old => Number(document.querySelector("#arrange").dataset.revision) > old, current);
      await ed.waitForFunction(() => !document.querySelector("#spaceOrigins").disabled);
    };
    await ed.locator("#arrange summary").click();
    for (let i=0; i<3; i++)
      await ed.locator("#tree button").filter({hasText:"Marker " + i}).click();
    assert.equal(await ed.locator("#tree [aria-pressed=true]").count(), 3);
    await ed.locator("#arrange select").selectOption("Y");
    await clickEdit("#alignOrigins");
    assert.deepEqual(positions(), [[-3,1,-1],[-2,1,-1],[3,1,-1]]);
    await clickEdit("#undo");
    assert.deepEqual(positions(), initial);
    await clickEdit("#redo");
    await ed.locator("#arrange select").selectOption("X");
    await clickEdit("#spaceOrigins");
    assert.deepEqual(positions(), [[-3,1,-1],[0,1,-1],[3,1,-1]]);
    await ed.locator("#layoutAmount").fill("2");
    await clickEdit("#stepOrigins");
    assert.deepEqual(positions(), [[-3,1,-1],[-1,1,-1],[1,1,-1]]);
    await ed.locator("#layoutAmount").fill("1");
    await clickEdit("#shiftOrigins");
    assert.deepEqual(positions(), [[-2,1,-1],[0,1,-1],[2,1,-1]]);
    const beforeGroup = s.rows();
    await ed.locator("#layoutName").fill("Маяки");
    await clickEdit("#groupOrigins");
    const group = s.rows().find(row => row.name === "Маяки");
    assert.equal(group.kind, "Group");
    assert.deepEqual(group.p, [-2,1,-1]);
    assert.deepEqual(positions(), [[0,0,0],[2,0,0],[4,0,0]]);
    await clickEdit("#undo");
    assert.deepEqual(s.rows(), beforeGroup);
    await clickEdit("#redo");
    for (const marker of markers) assert.equal(s.items.get(marker).parent, group.id);
    const savedGroup = project.edit({op:"prefabSave",entityId:group.id,name:"Marker row"});
    const cloned = project.edit({op:"prefabPlace",id:savedGroup.id,at:[-2,1,-3]});
    assert.equal(s.rows().filter(row => row.parent === cloned.id).length, 3);
    s.run("undo");
    const reopened = new Project(core,project.serialize());
    try {
      for (const marker of markers) assert.equal(reopened.scene.items.get(marker).parent,group.id);
    } finally { reopened.close(); }
    if (process.env.TERSIVO_RECIPE_SHOTS) {
      fs.mkdirSync(process.env.TERSIVO_RECIPE_SHOTS, { recursive: true });
      await ed.screenshot({
        path: path.join(process.env.TERSIVO_RECIPE_SHOTS, "editor.png"),
      });
    }
    for (const n of [
      "player.js",
      "LICENSE",
      "NOTICE",
      "THREE-LICENSE",
      "Dependencies.txt",
    ])
      fs.copyFileSync(path.join(root, "out", n), path.join(out, n));
    fs.copyFileSync(path.join(root, "LICENSE"), path.join(tmp, "LICENSE"));
    const { entry } = await exportGame(tmp, "web", s),
      game = await browser.newPage({ viewport: { width: 800, height: 500 } });
    track(game);
    await game.goto(pathToFileURL(entry).href);
    await game.locator("canvas").waitFor();
    assert.deepEqual(
      await game.evaluate(
        () =>
          JSON.parse(
            document.querySelector("#data").textContent,
          ).levels[0].rows.find((r) => r.mesh).mesh,
      ),
      amended,
    );
    assert.deepEqual(await game.evaluate(ids =>
      JSON.parse(document.querySelector("#data").textContent).levels[0].rows
        .filter(row => ids.includes(row.id)).map(row => row.p), markers), positions());
    const exported = await game.evaluate(() => JSON.parse(document.querySelector("#data").textContent).levels[0].rows);
    for (const marker of markers) assert.equal(exported.find(r => r.id === marker).parent,group.id);
    assert.deepEqual(exported.find(r => r.id === group.id).p,group.p);
    assert.deepEqual(exported.find(o=>o.id===id).tags,["Маяк","blue"]);
    const exportPixels = await painted(game, "canvas");
    if (process.env.TERSIVO_RECIPE_SHOTS)
      await game.screenshot({
        path: path.join(process.env.TERSIVO_RECIPE_SHOTS, "player.png"),
      });
    const count=s.items.size;
    await clickEdit("#copyTrees");
    assert.equal(s.items.size,count+3);
    await clickEdit("#undo");
    assert.equal(s.items.size,count);
    await clickEdit("#redo");
    assert.equal(s.items.size,count+3);
    await ed.locator("#arrange summary").click();
    await ed.locator("#tree button").filter({hasText:"Маяки"}).first().click();
    await ed.locator("#project-levels summary").click();
    await ed.click("#pj-usage");
    await ed.waitForFunction(()=>document.querySelector("#pj-report").textContent.includes("Библиотека"));
    await ed.locator("#pj-name").fill("Группа");
    await ed.locator("#pj-link-save").click();
    await ed.locator("#pj-prefab option").filter({hasText:"Группа"}).waitFor({state:"attached"});
    assert.equal(await ed.locator("#pj-report").textContent(),"");
    await ed.selectOption("#pj-prefab",{label:"Группа"});
    await ed.click("#pj-link-place");
    await ed.waitForFunction(()=>document.querySelector("#pj-links").textContent.includes(","));
    apply([{op:"set",id:markers[0],name:"Published marker"}]);
    await ed.waitForFunction(old=>Number(document.querySelector("#arrange").dataset.revision)===old,rev);
    await ed.click("#pj-publish");
    await ed.waitForFunction(()=>Array.from(document.querySelectorAll("#tree button")).filter(b=>b.textContent.includes("Published marker")).length===2);
    assert.equal(s.rows().filter(o=>o.name==="Published marker").length,2);
    console.log("PASS editor tree copy, Undo/Redo, linked save/place/publish");
    const relay=new Project(core);
    try {
      const receiver='if(game.messages.some(m=>m.key==="pulse"))game.finish("win");';
      relay.scene.run("create",{kind:"Group",tags:["alarm"],script:receiver});
      relay.scene.run("create",{kind:"Group",script:'if(game.tagged("alarm").length===1)game.sendTag("alarm","pulse");'});
      relay.scene.run("create",{kind:"Group",script:'if(game.messages.length)throw Error("Wrong recipient");'});
      const reload=new Project(core,JSON.parse(JSON.stringify(relay.serialize())));
      try{
        reload.play();reload.tick(1/60);assert(!reload.active.game.result);reload.tick(1/60);
        assert.equal(reload.active.game.result,"You win");reload.stop();
        const web=await exportGame(tmp,"web",reload.scene,reload.serialize());
        await game.goto(pathToFileURL(web.entry).href);
        await game.waitForFunction(()=>document.querySelector("#hud").textContent.includes("You win"));
        console.log("PASS tags in RU inspector, reopen, QuickJS and offline signal delivery");
      }finally{reload.close()}
    }finally{relay.close()}
    assert.deepEqual(errors, []);
    assert.deepEqual(net, []);
    console.log(
      "PASS native apply_batch rollback/undo, collider and save/reopen/prefab, Russian inspector edit, colored WebGL editor + offline export (no external requests):",
      editorPixels,
      exportPixels,
    );
  } finally {
    await browser?.close();
    project?.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
