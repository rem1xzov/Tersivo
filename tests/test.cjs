require("node:fs").mkdirSync("test-artifacts", {recursive: true});
const { _electron } = require("playwright");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StdioClientTransport,
  getDefaultEnvironment,
} = require("@modelcontextprotocol/sdk/client/stdio.js");
const assert = require("node:assert/strict");
const file = require("path").join(
  require("os").tmpdir(),
  "studio-" + Date.now() + ".tersivo",
);
async function test() {
  const app = await _electron.launch({
    ...(process.env.TERSIVO_EXE
      ? { executablePath: process.env.TERSIVO_EXE, args: [] }
      : { args: ["."] }),
    ...(process.platform==="linux" && process.env.TERSIVO_SMOKE_SWIFTSHADER==="1" ? {
      args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader",...(process.env.TERSIVO_EXE?[]:["."])]
    }:{}),
    timeout: 18000,
  });
  const client = new Client({ name: "test", version: "1" });
  try {
    const page = await app.firstWindow();
    page.on("pageerror", console.error);
    await page.waitForSelector("#tree button", { timeout: 8000 });
    if (process.env.TERSIVO_EXE) {
      const updates = await page.evaluate(() => window.call("updater","status"));
      assert.equal(updates.mode, process.platform === "win32" ? "native" : "manual");
    }
    const prefs=await app.evaluate(({BrowserWindow})=>{
      const {sandbox,contextIsolation,nodeIntegration,webSecurity,webviewTag}=BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences();
      return {sandbox,contextIsolation,nodeIntegration,webSecurity,webviewTag};
    });
    assert.deepEqual(prefs,{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,webviewTag:false});
    assert.deepEqual(await page.evaluate(()=>window.call("unknownFixtureOperation")), {error:"Editor request denied."});
    await require("./native-locale-test.cjs")(app, page);
    await app.evaluate(({ dialog }, f) => {
      dialog.showSaveDialogSync = () => f;
      dialog.showOpenDialogSync = () => [f];
    }, file);
    await require("./autonomous-e2e.cjs").inEditor(page);
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        env: {
          ...getDefaultEnvironment(),
          ...(process.env.XDG_CONFIG_HOME
            ? { XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME }
            : {}),
          ...(process.env.APPDATA ? { APPDATA: process.env.APPDATA } : {}),
        },
        args: [await page.evaluate(() => call("mcp"))],
      }),
    );
    async function tool(name, args = {}) {
      const r = await client.callTool({ name, arguments: args });
      if (r.isError) throw Error(r.content[0].text);
      return JSON.parse(r.content[0].text);
    }
    await require("./external-team-native.cjs")(page,client);
    const initial = await tool("state");
    assert.equal(initial.native, true);
    assert.equal(initial.count, 4);
    await require("./mesh-route-contract.cjs")(tool);
    const sphere = await tool("create", { kind: "Sphere", p: [1, 2, 3] });
    assert.equal((await tool("state")).count, 5);
    await tool("delete", { id: sphere.id });
    await tool("undo");
    assert.equal((await tool("state")).count, 5);
    await tool("redo");
    assert.equal((await tool("state")).count, 4);
    const cube = (await tool("state")).objects.find((o) => o.kind === "Cube");
    await page.waitForTimeout(500);
    await page.screenshot({ path: "test-artifacts/before.png" });
    await tool("set", { id: cube.id, p: [0.75, 0.75, 0], spin: {axis:"y",degreesPerSecond:45} });
    await page.click("#save");
    await page.click("#new");
    assert.equal((await tool("state")).objects[1].p[0], 0);
    await page.click("#open");
    assert.equal((await tool("state")).objects[1].p[0], 0.75);
    await page.waitForTimeout(500);
    await page.screenshot({ path: "test-artifacts/editor.png" });
    await tool("play");
    await page.waitForTimeout(800);
    const state = await tool("state");
    assert(state.playing && state.frame > 1 && state.objects[1].r[1] > 0);
    await page.screenshot({ path: "test-artifacts/play.png" });
    await page.click("#stop");
    assert.equal((await tool("state")).objects[1].r[1], 0);
    assert.deepEqual(await tool("errors"), []);
    await tool("set", { id: cube.id, role: "Player" });
    await tool("play");
    await page.waitForTimeout(300);
    await tool("input", { keys: ["KeyD", "Space"] });
    await page.waitForTimeout(260);
    await tool("input", { keys: [] });
    const moved = (await tool("state")).objects[1].p;
    assert(moved[0] > 0.95 && moved[1] > 0.8, JSON.stringify(moved));
    await tool("stop");
    await tool("undo");
    await page.click("#mcp");
    await page.click("#test");
    await page.waitForFunction(
      () =>
        document
          .querySelector("#snippet")
          .textContent.includes("live state received"),
      null,
      { timeout: 10000 },
    );
    await page.keyboard.press("Escape");
    await page.click("#agentDockTab");
    await page.click("#current");
    await page.selectOption("#provider", "Qwen");
    await page.screenshot({ path: "test-artifacts/settings.png" });
    await page.keyboard.press("Escape");
    await testProtocols(page);
    await require("./generate-game-ipc.cjs")((op,a)=>page.evaluate(([op,a])=>call(op,a),[op,a]));
    await page.click("#libraryTab");
    await require("./features.cjs")(app, page, tool);
    await require("./harness-e2e.cjs")(page, tool);
    if (process.env.TERSIVO_EXE) await require("../tools/installed-samples.cjs")(app,page,tool);
    console.log("PASS", state.frame);
  } finally {
    await client.close();
    await app.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exit(1);
});
async function testProtocols(page) {
  const http = require("node:http");
  const requests = [];
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const data of req) body += data;
    const text = JSON.stringify({
      message: "test",
      actions: [
        {
          op: "create",
          kind: "Sphere",
          color: "#aa3355",
          body: "Dynamic",
          mass: 3,
          roughness: 0.4,
        },
        { op: "set", id: 4, light: "Point", intensity: 12 },
      ],
    });
    requests.push({
      body: JSON.parse(body),
      auth: req.headers.authorization || req.headers["x-api-key"],
    });
    res.end(
      JSON.stringify({
        choices: [{ message: { content: text } }],
        output: [{ type: "message", content: [{ type: "output_text", text }] }],
        content: [{ type: "text", text }],
      }),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url =
    "http://127.0.0.1:" +
    server.address().port +
    "/test/" +
    require("node:crypto").randomUUID();
  const ipc = (op, a) => page.evaluate(([op, a]) => call(op, a), [op, a]);
  try {
    const stored = await ipc("key", { url, key: "fixture" });
    assert(stored.saved);
    for (const format of ["Chat", "Anthropic", "Responses"]) {
      const plan = await ipc("ask", {
        url,
        format,
        model: "fixture",
        prompt: "Add a sphere",
      });
      assert(!plan.error, `${format}: ${plan.error}`);
      assert.equal(plan.actions[0].kind, "Sphere");
      assert.equal(
        requests.at(-1).auth,
        format === "Anthropic" ? "fixture" : "Bearer fixture",
      );
      assert.equal((await ipc("state")).count, 4);
      assert((await ipc("apply")).ok);
      const changed = await ipc("state");
      assert.equal(changed.count, 5);
      assert.equal(changed.objects.at(-1).mass, 3);
      assert.equal(changed.objects.at(-1).color, "#aa3355");
      assert.equal(changed.objects.find((o) => o.id === 4).light, "Point");
      await ipc("undo");
    }
  } finally {
    server.close();
    const removed=await ipc("key",{url,key:null});
    assert.equal(removed.saved,false,removed.error);
    assert.equal((await ipc("key",{url})).saved,false);
    console.log("PASS synthetic credential deletion and independent readback");
  }
}
