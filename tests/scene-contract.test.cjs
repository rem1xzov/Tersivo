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
        'export {agent} from "./agent";export {projectPlanSchema} from "./campaign-schema";export {batch,previewPlaytest,queryScene} from "./harness";export {initialize} from "./simulation";export {saveProjectDocument} from "./project-io";',
    },
    outfile: api,
  });
  const {
    agent,
    projectPlanSchema,
    batch,
    previewPlaytest,
    queryScene,
    initialize,
    saveProjectDocument,
  } = require(api);
  await initialize();
  let revision = 0;
  const project = new Project(core);
  const scene = project.scene;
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
