const assert = require("node:assert/strict");
module.exports = async function (tool) {
  const state = await tool("state"),
    c = {
      op: "world",
      seed: 42,
      size: 24,
      biome: "temperate",
      relief: 1.5,
      water: true,
      roads: true,
      trees: 6,
      buildings: 2,
      p: [30, 0, 30],
    };
  const preview = await tool("playtest", {
    preview: { revision: state.revision, actions: [c] },
    steps: [{ keys: [], frames: 1 }],
  });
  assert(preview.preview && preview.complete);
  assert.deepEqual((await tool("state")).objects, state.objects);
  assert.deepEqual((await tool("state")).assets, state.assets);
  const applied = await tool("apply_batch", {
      revision: state.revision,
      actions: [c],
    }),
    id = applied.results[0].id;
  const seen = await tool("scene_query", {
    detail: "spatial",
    ids: [id],
    heights: [
      [30, 30],
      [99, 99],
    ],
  });
  assert.equal(seen.objects[0].terrain.seed, 42);
  assert.equal(seen.heights[0].y, 0);
  assert.equal(seen.heights[1].y, null);
  assert.equal((await tool("state")).count, state.count + 9);
  await assert.rejects(
    () => tool("apply_batch", { revision: state.revision, actions: [c] }),
    /changed/,
  );
  await tool("undo");
  assert.deepEqual((await tool("state")).objects, state.objects);
  console.log(
    "PASS native MCP world generation, isolated preview + height evidence + undo.",
  );
};
