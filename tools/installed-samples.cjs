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
  // Native UI refresh and MCP routing are asynchronous: always await each
  // observation and poll a bounded number of times instead of testing a Promise.
  async function observe(check, description, timeout=30000) {
    const deadline=Date.now()+timeout;
    let state;
    do {
      state=await tool("state");
      if(check(state)) return state;
      if(!state.playing) throw new Error(description+": play stopped: "+JSON.stringify(state.errors));
      await new Promise(resolve=>setTimeout(resolve,150));
    } while(Date.now()<deadline);
    throw new Error(description+": not observed; game="+JSON.stringify(state.game));
  }
  // The preceding tests can leave a dirty disposable scene after Undo.
  // Never dismiss any unexpected confirmation and never save the test scene.
  await app.evaluate(({dialog}) => {
    dialog.showMessageBoxSync = (_win, options) => {
      if (["Discard unsaved changes?", "Сбросить несохранённые изменения?", "Отменить несохранённые изменения?"].includes(options?.message) ||
          ["Discard", "Отбросить"].includes(options?.buttons?.[1])) return 1;
      throw new Error("Unexpected confirmation while opening a shipped sample");
    };
  });
  for (const name of ["Keygate","BatteryVault","WindwardStation","WillowCrossing","TwinBeacons","MosslightPost","Bramblehaven","RailRunner"]) {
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
    const started = await call("play");
    assert.equal(started.ok, true, "Cannot play " + file + ": " + JSON.stringify(started));
    await observe(s=>s.frame>1, "Playback did not advance", 15000);
    if (name === "Keygate") await require("../tests/profiler-installed.cjs")(page,tool);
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
    if (name === "Bramblehaven") {
      // Actual native keyboard input, game state over the real packaged MCP,
      // and the on-screen dialog. The sample starts within welcome NPC range.
      assert(state.objects.some(o=>o.id===1&&o.role==="Player"));
      assert(state.objects.some(o=>o.id===2&&o.rpg?.type==="npc"));
      // Wait until renderer has consumed Play state, then focus a normal
      // control rather than clicking through potentially overlapping HUD.
      await page.waitForFunction(()=>document.querySelector("#stop")?.disabled===false,null,{timeout:15000});
      await page.locator("#stop").focus();
      await page.keyboard.down("e");
      try {
        const first=await observe(s=>s.game?.rpg?.dialogue?.id===2,"Opening Gatekeeper Rowan dialogue");
        const line=first.game.rpg.dialogue;
        assert.equal(line.speaker,"Gatekeeper Rowan");
        assert.match(line.text,/^Welcome to Bramblehaven/);
        assert(line.total>1);
        const speaker=page.locator(".gw-dialogue-speaker");
        const dialogText=page.locator(".gw-dialogue-text");
        await speaker.waitFor({state:"visible",timeout:15000});
        await page.waitForFunction(({speaker,text})=>document.querySelector(".gw-dialogue-speaker")?.textContent===speaker&&document.querySelector(".gw-dialogue-text")?.textContent===text,{speaker:line.speaker,text:line.text},{timeout:15000});
        assert.equal(await dialogText.textContent(),line.text);
        await page.keyboard.up("e");
        const released=await tool("state");
        await observe(s=>s.frame>=released.frame+2,"Releasing interaction key",15000);
        // Use the rendered Continue button to exercise actual frontend command
        // routing. Await observed index advance before inspecting the new line.
        await page.locator(".gw-dialogue-next").click({timeout:15000});
        const next=await observe(s=>s.game?.rpg?.dialogue?.id===2&&s.game.rpg.dialogue.index===line.index+1,"Advancing Gatekeeper Rowan dialogue");
        await page.waitForFunction(text=>document.querySelector(".gw-dialogue-text")?.textContent===text,next.game.rpg.dialogue.text,{timeout:15000});
        console.log("PASS native Bramblehaven: actual input, NPC dialogue state, and rendered Continue control.");
      } finally { await page.keyboard.up("e"); }
    }
    assert.equal((await call("stop")).ok, true);
    assert.equal((await call("state")).playing, false);
    if (name === "Bramblehaven") {
      assert.deepEqual((await call("state")).objects,state.objects,"Stop leaked village preview into the project");
      await page.locator(".gw-dialogue").waitFor({state:"hidden",timeout:15000});
    }
    if (name === "Bramblehaven") {
      // Type-check in the actual installed worker_threads entry. Bundled worker
      // creation is a separate platform gate (ASAR unpack, path, compiler and VM).
      const target=state.objects.find(o=>o.id===10&&o.script);
      assert(target,"Missing authored signal script for the packaged checker");
      const before=await tool("state");
      const good=await call("validateScript",{id:target.id,script:'const speed: number = 1; self.r[1] += speed * dt;'});
      assert.equal(good.ok,true,JSON.stringify(good));assert.equal(good.checkedFrames,1);assert.deepEqual(good.diagnostics,[]);
      const warning=await call("validateScript",{id:target.id,script:'const speed: string = 1; self.r[1] += Number(speed) * dt;'});
      assert.equal(warning.ok,true,JSON.stringify(warning));assert.equal(warning.checkedFrames,1);
      assert(warning.diagnostics.some(d=>d.stage==="type"&&d.code===2322&&d.line===1),JSON.stringify(warning));
      const after=await tool("state");assert.equal(after.revision,before.revision);assert.deepEqual(after.objects,before.objects);
      console.log("PASS installed TypeScript worker: valid and semantic-warning script checks, no live mutation.");
    }
    if (name === "Keygate") await require("../tests/profiler-installed.cjs")(page,tool);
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
  // Wait for the acknowledged reviewed transaction itself, not an async
  // renderer predicate which could resolve before IPC applies the edit.
  const approvalDeadline=Date.now()+15000;
  let approval;
  do {
    approval=await tool("project_propose",{statusId:level.id});
    if(approval.status!=="awaiting_user")break;
    await new Promise(resolve=>setTimeout(resolve,150));
  }while(Date.now()<approvalDeadline);
  assert.equal(approval.status,"committed");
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
