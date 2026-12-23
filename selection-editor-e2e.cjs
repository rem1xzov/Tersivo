// Real packaged editor IPC + external MCP listing, deterministic offline fixture provider.
module.exports = async function focusedEditor(ipc, tool) {
  const assert = require("node:assert/strict"),
    http = require("node:http");
  const server = http.createServer(async (req, res) => {
    let b = "";
    for await (const d of req) b += d;
    const { scene, request } = JSON.parse(
      JSON.parse(b).messages.at(-1).content,
    );
    const a = {
      op: "create",
      kind: "Cube",
      name: "Curtain QA",
      parent: scene.focus.id,
      p: [-0.5, 0, 0.2],
    };
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({ message: request, actions: [a] }),
            },
          },
        ],
      }),
    );
  });
  try {
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const before = await tool("state"),
      level = before.campaign.current,
      projectId = before.campaign.id,
      id =
        before.objects.find((o) => o.kind === "Cube")?.id ??
        before.objects[0].id,
      target = {
        projectId,
        sceneId: level,
        revision: before.revision,
        objectId: id,
      },
      args = {
        target,
        prompt: "Добавь штору к выбранному объекту",
        url: "http://127.0.0.1:" + server.address().port + "/fixture",
        format: "Chat",
        model: "fixture",
      };
    assert.equal((await ipc("selectionUpdate", target)).ok, true);
    const q = await tool("scene_query", {
      detail: "spatial",
      ids: [id],
      projectId,
      sceneId: level,
      revision: target.revision,
    });
    assert.equal(q.selectedId, id);
    assert.deepEqual(
      q.objects[0].local.p,
      before.objects
        .find((o) => o.id === id)
        .p.map((v) => Number(v.toFixed(3))),
    );
    const p = await ipc("ask", args);
    assert(!p.error, p.error);
    assert(p.reviewId);
    assert.equal(p.actions[0].parent, id);
    assert.deepEqual((await tool("state")).objects, before.objects);
    assert((await ipc("apply", { reviewId: "wrong-review" })).error);
    assert((await ipc("apply", { reviewId: p.reviewId })).ok);
    const after = await tool("state");
    assert.equal(after.objects.at(-1).name, "Curtain QA");
    assert.equal(after.objects.at(-1).parent, id);
    await tool("undo");
    assert.deepEqual((await tool("state")).objects, before.objects);
    console.log(
      "PASS editor IPC + MCP: selected stable identity, scoped prompt, bounded child preview, exact review token, approved apply and undo.",
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
};
