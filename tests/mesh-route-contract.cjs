// One scenario through the stdio peer in native preflight and installed-editor CI.
// Changing the same object's aperture must affect physics, not just its label or AABB.
const assert = require("node:assert/strict");
module.exports = async function meshRouteContract(tool, reopen) {
  const before = await tool("state");
  const section = (offset, size) => ({ shape: "box", offset, size });
  const frame = [
    section([0, 1, -1.2], [0.4, 2, 0.4]),
    section([0, 1, 1.2], [0.4, 2, 0.4]),
    section([0, 2.2, 0], [0.4, 0.4, 2.8]),
  ];
  const geometry = (parts) => ({
    mesh: {
      parts: parts.map(({ shape, offset, size }) => ({
        shape,
        p: offset,
        s: size,
      })),
    },
    collider3d: { parts },
  });
  const solid = geometry([...frame, section([0, 1, 0], [0.4, 2, 2])]),
    open = geometry(frame);
  const target = [43, 0.5, 40],
    start = [40, 0.5, 40];
  const player = before.objects.find((o) => o.role === "Player");
  const actions = [
    { op: "create", kind: "Floor", p: [41.5, -0.1, 40], s: [10, 0.2, 10] },
    {
      ...(player
        ? { op: "set", id: player.id }
        : { op: "create", kind: "Cube", name: "Route runner", role: "Player" }),
      p: start,
      s: [1, 1, 1],
      speed: 4,
      bounce: 0,
    },
    {
      op: "create",
      kind: "Model",
      name: "Passage",
      p: [41.5, 0, 40],
      body: "Static",
      ...solid,
    },
  ];
  const path = {
    steps: [{ moveTo: { p: target, tolerance: 0.15 }, frames: 80 }],
    expect: { playerAt: { p: target, tolerance: 0.15 } },
  };
  const query = (id, revision) =>
    tool("scene_query", {
      revision,
      ids: [id],
      detail: "spatial",
      diagnostics: {
        subjects: [id],
        corridor: {
          from: [40, 0.025, 40],
          to: [43, 0.025, 40],
          radius: 0.32,
          height: 1,
        },
      },
    });
  const unchanged = async (s) => {
    const now = await tool("state");
    for (const k of ["revision", "objects", "assets", "undo", "redo"])
      assert.deepEqual(now[k], s[k], k + " changed by preview");
  };
  const failed = await tool("playtest", {
    preview: { revision: before.revision, actions },
    ...path,
  });
  assert.equal(failed.passed, false, JSON.stringify(failed));
  assert.equal(failed.trace[0].route.status, "frame_limit");
  assert(failed.trace[0].route.contactIds.includes(failed.edits.at(-1).id));
  await unchanged(before);

  const created = await tool("apply_batch", {
    revision: before.revision,
    actions,
  });
  const id = created.results.at(-1).id,
    closedState = await tool("state");
  const blocked = await query(id, closedState.revision);
  assert.equal(blocked.objects[0].mesh.parts, 4);
  assert.equal(
    blocked.diagnostics.corridor.status,
    "blocked",
    JSON.stringify(blocked.diagnostics.corridor),
  );
  assert(blocked.diagnostics.corridor.blockingIds.includes(id));
  const patch = {
    revision: closedState.revision,
    actions: [{ op: "set", id, ...open }],
  };
  const preview = await tool("playtest", { preview: patch, ...path });
  assert.equal(preview.passed, true, JSON.stringify(preview));
  await unchanged(closedState);
  await tool("apply_batch", patch);
  const repaired = await tool("state");
  const clear = await query(id, repaired.revision);
  assert.deepEqual(
    clear.objects[0].bounds,
    blocked.objects[0].bounds,
    "outer visual bounds should not change",
  );
  assert.equal(clear.objects[0].mesh.parts, 3);
  assert.equal(
    clear.diagnostics.corridor.status,
    "clear",
    JSON.stringify(clear.diagnostics.corridor),
  );
  assert.equal((await tool("playtest", path)).passed, true);
  if (reopen) await reopen(repaired.objects);
  await tool("undo");
  assert.deepEqual(
    (await tool("state")).objects,
    closedState.objects,
    "undo restores collider and mesh together",
  );
  await tool("undo");
  assert.deepEqual((await tool("state")).objects, before.objects);
  console.log(
    "PASS: stdio MCP procedural aperture + spatial clearance + fixed-input route + revision isolation + atomic undo.",
  );
};
