// Run with the installed editor open to a project in Edit mode. Read-only test.
// Uses the same local stdio entry as external agents; does not change the open project.
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StdioClientTransport,
  getDefaultEnvironment,
} = require("@modelcontextprotocol/sdk/client/stdio.js");
const assert = require("node:assert/strict");
async function main() {
  const client = new Client({ name: "tersivo-harness-check", version: "1" });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [
          process.argv[2] || require("node:path").join(__dirname, "../out/mcp.js"),
        ],
        env: {
          ...getDefaultEnvironment(),
          ...(process.env.XDG_CONFIG_HOME
            ? { XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME }
            : {}),
          ...(process.env.APPDATA ? { APPDATA: process.env.APPDATA } : {}),
        },
      }),
    );
    const tools = await client.listTools();
    for (const name of ["scene_query", "apply_batch", "playtest"])
      assert(
        tools.tools.some((x) => x.name === name),
        name,
      );
    const call = async (name, args) => {
      const r = await client.callTool({ name, arguments: args });
      assert(!r.isError, r.content[0].text);
      return JSON.parse(r.content[0].text);
    };
    const q = await call("scene_query", { limit: 3 });
    assert(Number.isInteger(q.revision));
    assert(q.objects.length <= 3);
    const report = await call("playtest", { steps: [{ keys: [], frames: 2 }] });
    assert(report.frames <= 2);
    assert.equal(report.passed, null);
    assert.deepEqual(await call("scene_query", { limit: 3 }), q);
    console.log(
      "PASS: external MCP discover, live compact query and isolated playtest",
      q.total,
      report.result,
    );
  } finally {
    await client.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
