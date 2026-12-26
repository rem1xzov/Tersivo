const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
(async () => {
  const {
    Project,
    core,
    tmp,
    out,
    exportGame,
    campaignController,
    editContext,
    repairContext,
    saveProjectDocument,
  } = await require("./project-test.cjs").setup();
  let p = new Project(core),
    revision = 1;
  const level = p.doc.current;
  const ctrl = campaignController({
    model: async (_, input, instructions) => {
      assert(
        instructions.includes("copyObjects") &&
          !JSON.stringify(input).includes("game.object("),
      );
      return {
        actions: [
          {
            op: "copyObjects",
            level,
            ids: [input.graph.prefabs[0].roots[0]],
            offset: [2, 0, 0],
          },
        ],
      };
    },
    get: () => ({ p, revision }),
    swap(next) {
      p = next;
      return ++revision;
    },
  });
  function commit(...actions) {
    const q = ctrl.op("project_propose", {
      revision,
      actions: actions.map((a) => (a.op === "addLevel" ? a : { level, ...a })),
    });
    const changes = ctrl.review().changes;
    assert.equal(ctrl.decision(q.id, true).status, "committed");
    return changes;
  }
  try {
    const root = p.scene.run("create", { kind: "Group", name: "Kit" });
    const child = p.scene.run("create", {
      kind: "Cube",
      parent: root,
      p: [1, 2, 3],
      name: "Lamp",
    });
    const other = p.scene.run("create", { kind: "Sphere", name: "Target" });
    const script =
      "const x=game.object(" +
      child +
      "); if(x) self.r[1]+=dt; // game.object(" +
      child +
      ")\ngame.distance(1);";
    p.scene.run("set", { id: other, script });
    const copy = {
      op: "copyObjects",
      ids: [root, child, other],
      offset: [4, 0, 0],
    };
    const before = JSON.stringify(p.serialize());
    assert.throws(() => commit(copy, { ...copy, ids: [99999] }));
    assert.equal(JSON.stringify(p.serialize()), before);
    const [{ copies }] = commit(copy);
    assert.equal(Object.keys(copies).length, 3);
    const item = (id) => p.scene.rows().find((o) => o.id === id);
    assert.equal(item(copies[child]).parent, copies[root]);
    assert.deepEqual(item(copies[child]).p, [1, 2, 3]);
    assert.equal(
      item(copies[other]).script,
      script.replace("(" + child + ")", "(" + copies[child] + ")"),
    );
    ctrl.revert();
    assert.equal(JSON.stringify(p.serialize()), before);
    ctrl.revert(true);
    assert(item(copies[other]));
    const [saved, placed, , remote] = commit(
      {
        op: "savePrefab",
        name: "Kit",
        entityId: root,
        linked: true,
        as: "$kit",
      },
      { op: "placePrefab", prefab: "$kit", linked: true, at: [8, 2, 0] },
      { op: "addLevel", mode: "3d", name: "Second", as: "$second" },
      {
        op: "placePrefab",
        level: "$second",
        prefab: "$kit",
        linked: true,
        at: [5, 0, 0],
      },
    );
    const local = p.scene.rows().find((o) => o.parent === placed.generated).id;
    const set = (id, p) => ({ op: "editObject", edit: { op: "set", id, p } });
    const publish = {
      op: "updatePrefab",
      prefab: saved.generated,
      entityId: root,
    };
    commit(set(local, [7, 2, 3]), set(child, [2, 4, 6]), publish);
    assert.deepEqual(item(local).p, [7, 4, 6]);
    assert.deepEqual(item(placed.generated).p, [8, 2, 0]);
    assert.deepEqual(
      p.serialize().levels[1].objects.find((o) => o.parent === remote.generated)
        .p,
      [2, 4, 6],
    );
    const plan = await ctrl.plan({
      format: "Chat",
      url: "http://localhost:11434/v1/chat/completions",
      model: "fixture",
      prompt: "Duplicate the linked kit",
    });
    assert.equal(plan.status, "awaiting_user");
    assert.equal(p.info().prefabs[0].linked, 3);
    assert.equal(ctrl.decision(plan.id, true).status, "committed");
    assert.equal(p.info().prefabs[0].linked, 4);
    assert.throws(
      () => ctrl.local({ revision, action: { ...publish, level } }, other),
      /Selection/,
    );
    assert.throws(
      () =>
        ctrl.local(
          { revision: revision - 1, action: { ...publish, level } },
          root,
        ),
      /revision/,
    );
    const file = path.join(tmp, "linked.tersivo");
    saveProjectDocument(file, p.serialize());
    p.close();
    p = new Project(core, JSON.parse(fs.readFileSync(file, "utf8")));
    revision++;
    commit(set(child, [3, 5, 6]), publish);
    assert.deepEqual(item(local).p, [7, 5, 6]);
    assert.deepEqual(item(copies[child]).p, [1, 2, 3]);
    assert.throws(() => commit({ ...publish, entityId: child }));
    for (const f of [
      "player.js",
      "LICENSE",
      "NOTICE",
      "THREE-LICENSE",
      "Dependencies.txt",
    ])
      fs.copyFileSync(path.join("out", f), path.join(out, f));
    fs.copyFileSync("LICENSE", path.join(tmp, "LICENSE"));
    const { entry } = await exportGame(tmp, "web", p.scene, p.serialize());
    const html = fs.readFileSync(entry, "utf8");
    assert(html.includes("[7,5,6]") && html.includes("[3,5,6]"));
    const rows = Array.from({ length: 100 }, (_, i) => ({
      ...item(child),
      parent: null,
      id: i + 1,
      name: "Block " + (i + 1),
    }));
    const after = structuredClone(rows);
    after[71].p = [5, 4, 3];
    const page = editContext(
      after,
      "Move #72",
      [],
      [],
      false,
      { revision },
      { compact: true, ids: [72] },
    );
    const compact = repairContext(page, rows, after, [72], revision);
    assert.equal(repairContext(page, rows, after, [72], revision - 1), page);
    assert.deepEqual(compact.changes.changed, [{ id: 72, fields: ["p"] }]);
    assert.deepEqual(compact.objects.find((o) => o.id === 72).p, [5, 4, 3]);
    console.log(
      "PASS trees, rollback, overrides, reopen, export. Repair JSON bytes",
      ...[page, compact].map((x) => Buffer.byteLength(JSON.stringify(x))),
    );
  } finally {
    p.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
