const test = require("node:test"),
  assert = require("node:assert/strict");
const ts = require("typescript"),
  fs = require("node:fs");
const api = {};
new Function(
  "exports",
  ts.transpileModule(fs.readFileSync("src/editor-ipc.ts", "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
)(api);
test("IPC is limited to the current main editor frame and declared operations", () => {
  const url = "file:///fixture/index.html",
    mainFrame = { url },
    contents = { mainFrame, isDestroyed: () => false };
  const event = { sender: contents, senderFrame: mainFrame };
  const allow = (e, op = "state") => api.allowsEditorCall(e, contents, url, op);
  assert(allow(event));
  assert(!allow(event, "unknownFixtureOperation"));
  assert(!allow(event, "external_project_edit"));
  assert(!allow({ ...event, sender: { ...contents } }));
  assert(!allow({ ...event, senderFrame: { url } }));
  assert(!allow({ ...event, senderFrame: null }));
  mainFrame.url = "file:///fixture/other.html";
  assert(!allow(event));
  mainFrame.url = url;
  contents.isDestroyed = () => true;
  assert(!allow(event));
});
