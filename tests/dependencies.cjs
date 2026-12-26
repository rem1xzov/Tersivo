const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { setup, sample } = require("./project-test.cjs");
(async () => {
  const { Project, core, tmp, out, campaignController, exportGame } =
    await setup();
  const p = new Project(core, sample());
  try {
    const doc = structuredClone(p.serialize()),
      level = doc.levels[0],
      row = level.objects[0];
    const uuid = "123e4567-e89b-42d3-a456-426614174000";
    row.texture = uuid;
    const matches = (e) =>
      [level.id, "#" + row.id, "texture", uuid].every((x) =>
        e.message.includes(x),
      );
    for (const f of [
      "player.js",
      "LICENSE",
      "NOTICE",
      "THREE-LICENSE",
      "Dependencies.txt",
    ])
      fs.copyFileSync(path.join("out", f), path.join(out, f));
    fs.copyFileSync("LICENSE", path.join(tmp, "LICENSE"));
    const results = await Promise.allSettled([
      Promise.resolve().then(() =>
        assert.throws(() => new Project(core, doc), matches),
      ),
      assert.rejects(exportGame(tmp, "web", p.scene, doc), matches),
      Promise.resolve().then(() =>
        assert.throws(
          () =>
            campaignController({ get: () => ({ p, revision: 7 }) }).op(
              "project_graph",
              { revision: 6 },
            ),
          /revision changed/i,
        ),
      ),
    ]);
    for (const result of results)
      if (result.status === "rejected")
        console.log(result.reason.message.slice(0, 180));
    assert(results.every((r) => r.status === "fulfilled"));
    delete row.texture;
    const music = doc.levels.find((l) => l.music);
    const broken=structuredClone(doc),prefab=broken.prefabs[0];
    prefab.objects[0].texture=music.music;
    assert.throws(()=>new Project(core,broken),e=>[prefab.id,"texture",music.music,"Texture / Audio"].every(x=>e.message.includes(x)));
    const bad = structuredClone(doc);
    bad.assets = {};
    assert.throws(
      () => new Project(core, bad),
      (e) =>
        [music.id, "music", music.music].every((x) => e.message.includes(x)),
    );
    const graph = campaignController({ get: () => ({ p, revision: 7 }) }).op(
      "project_graph",
      { revision: 7, dependencies: { id: music.music, limit: 1 } },
    );
    assert.equal(graph.dependencies.references[0].field, "music");
    assert(!JSON.stringify(graph).includes("base64"));
    row.asset = music.music;
    delete music.music;
    const { entry } = await exportGame(tmp, "web", p.scene, doc);
    assert(!fs.readFileSync(entry, "utf8").includes("data:audio/wav;base64,"));
    console.log(
      "PASS dependency diagnostics, revision fence and export filtering",
    );
  } finally {
    p.close();
    fs.rmSync(tmp, { force: true, recursive: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
