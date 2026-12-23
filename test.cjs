const { _electron } = require("playwright");
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StdioClientTransport,
} = require("@modelcontextprotocol/sdk/client/stdio.js");
const assert = require("node:assert/strict");
const file = require("path").join(
  require("os").tmpdir(),
  "studio-" + Date.now() + ".tersivo",
);
async function test() {
  const app = await _electron.launch({ args: ["."], timeout: 18000 });
  const client = new Client({ name: "test", version: "1" });
  try {
    const page = await app.firstWindow();
    page.on("pageerror", console.error);
    await page.waitForSelector("#tree button", { timeout: 8000 });
    await app.evaluate(({ dialog }, f) => {
      dialog.showSaveDialogSync = () => f;
      dialog.showOpenDialogSync = () => [f];
    }, file);
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["out/mcp.js"],
      }),
    );
    async function tool(name, args = {}) {
      const r = await client.callTool({ name, arguments: args });
      if (r.isError) throw Error(r.content[0].text);
      return JSON.parse(r.content[0].text);
    }
    const cube = (await tool("state")).objects.find((o) => o.kind === "Cube");
    await page.waitForTimeout(500);
    await page.screenshot({ path: "before.png" });
    await tool("set", { id: cube.id, p: [0.75, 0.75, 0] });
    await page.click("#save");
    await page.click("#new");
    assert.equal((await tool("state")).objects[1].p[0], 0);
    await page.click("#open");
    assert.equal((await tool("state")).objects[1].p[0], 0.75);
    await page.waitForTimeout(500);
    await page.screenshot({ path: "editor.png" });
    await tool("play");
    await page.waitForTimeout(800);
    const state = await tool("state");
    assert(state.playing && state.frame > 1 && state.objects[1].r[1] > 0);
    await page.screenshot({ path: "play.png" });
    await page.click("#stop");
    assert.equal((await tool("state")).objects[1].r[1], 0);
    assert.deepEqual(await tool("errors"), []);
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
