// Real packaged editor IPC + external MCP listing, deterministic offline fixture provider.
module.exports = async function focusedEditor(page, ipc, tool) {
  const assert = require("node:assert/strict"),
    http = require("node:http");
  const server = http.createServer(async (req, res) => {
    let b = "";
    for await (const d of req) b += d;
    const { scene, request } = JSON.parse(
      JSON.parse(b).messages.at(-1).content,
    );
    const a = request === "Selected trigger QA" ? {op:"set",id:scene.focus.id,trigger:{when:"enter",radius:2,message:"Welcome",once:true}} : {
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
    // Select through the actual editor, not by injecting selectionUpdate into
    // main. The renderer owns selection and republishes it after new snapshots,
    // so a synthetic IPC selection races its normal polling after scene edits.
    async function select(t) {
      await page.fill("#hierarchyFilter", "");
      await page.locator("#tree button").filter({has:page.locator(".tree-id").filter({hasText:new RegExp("^#"+t.objectId+"$")})}).click();
      await page.waitForFunction(({id,rev})=>{
        const current=document.querySelector("#tree button.active .tree-id");
        const meta=document.querySelector("#selectionMeta")?.textContent||"";
        return current?.textContent==="#"+id && Number(meta.match(/\d+\s*$/)?.[0])===rev;
      },{id:t.objectId,rev:t.revision});
      // UI renders selection immediately, so check that main actually acknowledged
      // the same identity/revision before making a scoped request.
      const deadline=Date.now()+10000;
      let observed;
      do {
        observed=await tool("scene_query",{projectId:t.projectId,sceneId:t.sceneId,revision:t.revision,ids:[t.objectId],limit:1});
        if(observed.selectedId===t.objectId && observed.revision===t.revision)return;
        await new Promise(resolve=>setTimeout(resolve,75));
      } while(Date.now()<deadline);
      assert.fail("Renderer selection not acknowledged by main: "+JSON.stringify(observed));
    }
    await select(target);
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
    const rejected=await ipc("apply", { reviewId: "wrong-review" });
    assert.match(rejected.error,/review is no longer current/);
    assert.deepEqual((await tool("state")).objects,before.objects);
    const committed=await ipc("apply", { reviewId: p.reviewId });
    assert(committed.ok, committed.error);
    const after = await tool("state");
    assert.equal(after.objects.at(-1).name, "Curtain QA");
    assert.equal(after.objects.at(-1).parent, id);
    await tool("undo");
    assert.deepEqual((await tool("state")).objects, before.objects);
    // A real user moving away and back invalidates even the exact review token.
    const revisited={...target,revision:(await tool("state")).revision};
    await select(revisited);
    const stalePlan=await ipc("ask",{...args,target:revisited});
    assert(!stalePlan.error,stalePlan.error);
    const other=before.objects.find(o=>o.id!==id);
    assert(other);
    await select({...revisited,objectId:other.id});
    await select(revisited);
    const stale=await ipc("apply",{reviewId:stalePlan.reviewId});
    assert.match(stale.error,/Selection changed since the request/);
    assert.deepEqual((await tool("state")).objects,before.objects);
    const triggerObject=(await tool("create",{kind:"Cube",name:"Selected trigger fixture"})).id;
    const baseline=(await tool("state"));
    const triggerTarget={...target,objectId:triggerObject,revision:baseline.revision};
    await select(triggerTarget);
    const trigger=await ipc("ask",{...args,target:triggerTarget,prompt:"Selected trigger QA",autoApply:true});
    assert(!trigger.error,trigger.error);
    assert.equal(trigger.applied,false);assert.equal(trigger.requiresReview,true);
    assert.deepEqual((await tool("state")).objects,baseline.objects);
    const approved=await ipc("apply",{reviewId:trigger.reviewId});
    assert(approved.ok,approved.error);
    const authored=(await tool("state")).objects;
    assert.equal(authored.find(o=>o.id===triggerObject).trigger.message,"Welcome");
    assert.deepEqual(authored.filter(o=>o.id!==triggerObject),before.objects);
    await tool("undo");
    assert.deepEqual((await tool("state")).objects,baseline.objects);
    await tool("undo");
    assert.deepEqual((await tool("state")).objects,before.objects);
    console.log(
      "PASS editor IPC + MCP: selected stable identity, scoped prompt, bounded child preview, exact review token, approved apply and undo.",
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
};
