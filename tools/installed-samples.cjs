// Exercise shipped sample files through the installed editor's native Open path.
// Picker interaction is stubbed only to select files without user input. Do not
// save over samples: the tests open read-only copies inside the application.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

module.exports = async function checkInstalledSamples(app, page, tool) {
  const resources = await app.evaluate(() => process.resourcesPath);
  const call = (op, value) => page.evaluate(([op, value]) => window.call(op, value), [op, value]);
  // The preceding tests can leave a dirty disposable scene after Undo.
  // Never dismiss any unexpected confirmation and never save the test scene.
  await app.evaluate(({dialog}) => {
    dialog.showMessageBoxSync = (_win, options) => {
      if (["Discard unsaved changes?", "Сбросить несохранённые изменения?", "Отменить несохранённые изменения?"].includes(options?.message) ||
          ["Discard", "Отбросить"].includes(options?.buttons?.[1])) return 1;
      throw new Error("Unexpected confirmation while opening a shipped sample");
    };
  });
  for (const name of ["Keygate","BatteryVault","WindwardStation","WillowCrossing","TwinBeacons","MosslightPost","RailRunner"]) {
    const file = name + ".tersivo";
    const source = path.resolve(__dirname, "..", "samples", file);
    const shipped = path.join(resources, "samples", file);
    assert.deepEqual(fs.readFileSync(shipped), fs.readFileSync(source), "Wrong packaged sample: " + file);
    await app.evaluate(({dialog}, selection) => {dialog.showOpenDialogSync = () => [selection];}, shipped);
    const opened = await call("open");
    assert.equal(opened, true, "Cannot open " + file + ": " + JSON.stringify(await call("errors")));
    const state = await call("state");
    assert.equal(state.project, file);
    assert.equal(state.native, true);
    assert(state.count > 0);
    if(name==="WindwardStation")assert(state.objects.some(o=>o.kind==="Model" && state.assets.some(a=>a.id===o.asset && a.type==="Model")),"Missing embedded station model");
    if(name==='WillowCrossing'){for(const n of ['01','03','04']){const id='0cf9a946-e29c-4c6e-9161-83f650459a'+n;assert(state.objects.some(o=>o.kind==='Model'&&o.asset===id)&&state.assets.some(a=>a.type==='Model'&&a.id===id),'Missing cottage/tree '+id);}}
    if (name === "TwinBeacons"){
      assert(state.campaign.levels.length > 1, "Missing linked levels");
      const graph=await tool("project_graph",{});assert.deepEqual(graph.path,["east","west"]);
      const test=await tool("campaign_playtest",{revision:graph.revision,steps:[{keys:["KeyD"],frames:120,level:"east"},{keys:["KeyA"],frames:120,level:"west"}],expect:{result:"win",visited:["east","west"]}});
      assert(test.passed,JSON.stringify(test));assert.equal((await call("state")).revision,graph.revision);
    }
    if (name === "RailRunner") assert(state.objects.some(o => o.sprite2d), "Missing packaged sprites");
    assert.equal((await call("play")).ok, true);
    await page.waitForFunction(async () => (await window.call("state")).frame > 1, null, {timeout: 10000});
    if (name === "MosslightPost") {
      // Play a shipped, authored RPG through the actual editor; no model fixture,
      // direct simulation clock, or mutations to the project/session.
      // Await each real stdio MCP reply explicitly: the renderer's async wait
      // returned before the live enemy had reached the player on native CI.
      const deadline = Date.now() + 45000;
      let observed;
      do {
        observed = await tool("state");
        if (observed.game?.rpg?.maxHp === 5 && observed.game.rpg.hp < 5) break;
        assert(observed.playing, "RPG unexpectedly stopped: " + JSON.stringify(observed.errors));
        await new Promise(resolve => setTimeout(resolve, 150));
      } while (Date.now() < deadline);
      assert.equal(observed.game?.rpg?.maxHp, 5);
      assert(observed.game.rpg.hp < 5, "Enemy never damaged the player during live Play: " + JSON.stringify(observed.game.rpg));
      const vitals = page.locator('.game-widgets [data-id="vitals"] progress');
      await vitals.waitFor({state:"visible", timeout:10000});
      await page.waitForFunction(() => {
        const el = document.querySelector('.game-widgets [data-id="vitals"] progress');
        return el && el.max === 5 && el.value < 5;
      }, null, {timeout:10000});
    }
    assert.equal((await call("stop")).ok, true);
    assert.equal((await call("state")).playing, false);
    if (name === "MosslightPost") {
      assert.deepEqual((await call("state")).objects, state.objects, "Stop leaked preview transforms into the project");
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-installed-rpg-"));
      try {
        await app.evaluate(({dialog}, dir) => {dialog.showOpenDialogSync = () => [dir];}, dir);
        const result = await call("export", "web");
        assert(result.entry && fs.existsSync(result.entry), result.error || "HTML export missing");
        assert.equal(path.dirname(path.dirname(result.entry)), dir, "Export escaped the chosen folder");
        const html = fs.readFileSync(result.entry, "utf8");
        const data = JSON.parse(html.match(/<script type="application\/json" id="data">([^<]+)<\/script>/)?.[1] || "null");
        assert.equal(data?.title, "Mosslight Post");
        assert(data.ui?.some(widget => widget.id === "vitals" && widget.kind === "health"), "HUD missing from export");
        assert(data.levels.some(level => level.rows.some(o => o.rpg?.type === "quest")), "Quest missing from export");
      } finally {
        fs.rmSync(dir, {recursive:true, force:true});
      }
    }
    if(name==='WillowCrossing')assert.deepEqual((await call('state')).objects.filter(o=>o.kind==='Model').map(o=>o.asset), state.objects.filter(o=>o.kind==='Model').map(o=>o.asset));
  }
  // The externally connected stdio client acts on the exact packaged editor scene.
  // Never save over a shipped project or dismiss a real file-picker here.
  const before = await tool("project_state");
  const level = await tool("project_edit", {op:"addScene", mode:"2d", name:"Plugin test level"});
  assert.equal(level.status,"awaiting_user");
  assert.deepEqual((await call("state")).campaign.levels,before.levels);
  await page.locator("#campaign-approve").click({timeout:15000});
  await page.waitForFunction(async n=>(await window.call("state")).campaign.levels.length===n,before.levels.length+1,{timeout:10000});
  const approval=await tool("project_propose",{statusId:level.id});assert.equal(approval.status,"committed");
  const visible = await call("state");
  assert.deepEqual(visible.campaign.levels.slice(0,-1),before.levels);

  assert.equal(visible.campaign.levels.length, before.levels.length + 1);
  assert.equal(visible.campaign.current, approval.aliases.$level);
  assert(visible.objects.some(o => o.role === "Player" && o.sprite2d));
  await app.evaluate(({dialog}) => {dialog.showMessageBox = async () => ({response:0});});
  const request = await tool("project_file", {action:"new"});
  assert.equal(request.status, "awaiting_user");
  let status = request;
  for (let i=0; i<20 && status.status==="awaiting_user"; i++) {
    await new Promise(resolve => setTimeout(resolve, 25));
    status = await tool("project_file", {action:"status", requestId:request.requestId});
  }
  assert.equal(status.status, "cancelled");
  assert.equal((await call("state")).campaign.current, approval.aliases.$level);
  console.log("PASS external project tools: authored playable 2D level is visible in the packaged editor; declined file request made no changes.");
  console.log("PASS installed samples: old and new projects match the source, open into C++/WASM, Play/Stop.");
};
