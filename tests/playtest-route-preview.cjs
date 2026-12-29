// Same regression runs against native preview and the packaged editor's stdio MCP.
const assert = require("node:assert/strict");
module.exports = async function routePreview(tool) {
  const before = await tool("state"),
    revision = before.revision;
  const actions = [
    { op: "create", kind: "Floor", p: [50, -0.1, 50], s: [10, 0.2, 10] },
    {
      op: "create",
      kind: "Cube",
      name: "Walker",
      role: "Player",
      p: [50, 0.5, 50],
      bounce: 0,
    },
  ];
  const existing = before.objects.find((o) => o.role === "Player");
  if (existing)
    actions[1] = {
      op: "set",
      id: existing.id,
      p: [50, 0.5, 50],
      s: [1, 1, 1],
      speed: 4,
      bounce: 0,
    };
  const fixed = {
    steps: [
      {
        moveTo: { p: [52, 0.5, 50], tolerance: 0.15 },
        frames: 75,
        expect: { playerAt: { p: [52, 0.5, 50], tolerance: 0.15 } },
      },
      { keys: [], frames: 2, expect: { result: "running" } },
    ],
  };
  const open = await tool("playtest", {
    preview: { revision, actions },
    ...fixed,
  });
  assert.equal(open.passed, true, JSON.stringify(open));
  const barrier = {
    op: "create",
    kind: "Cube",
    name: "Divider",
    p: [51.2, 1, 50],
    s: [0.3, 2, 2],
    body: "Static",
  };
  const blocked = await tool("playtest", {
    preview: { revision, actions: [...actions, barrier] },
    ...fixed,
  });
  assert.equal(blocked.passed, false, JSON.stringify(blocked));
  assert.equal(blocked.trace[0].route.status, "frame_limit");
  assert(blocked.trace[0].route.contactIds.includes(blocked.edits.at(-1).id));
  assert.equal(blocked.checks["step2.executed"], false);
  // This is the editor/MCP entry point, not just a direct Game call. The
  // hazard ends the first segment before the agent's interaction is delivered.
  const ending = {
    op: "create",
    kind: "Cube",
    name: "End zone",
    role: "Hazard",
    p: [50, 0.5, 50],
  };
  const skipped = await tool("playtest", {
    preview: { revision, actions: [...actions, ending] },
    steps: [
      { keys: [], frames: 1 },
      { keys: ["KeyE"], frames: 1 },
    ],
    expect: { result: "lose" },
  });
  assert.equal(skipped.checks.result, true);
  assert.equal(skipped.checks["step2.executed"], false);
  assert.equal(skipped.passed, false);
  assert.deepEqual((await tool("state")).objects, before.objects);
  console.log(
    "PASS route preview: the same inputs reach an open waypoint, contact a blocking wall on the candidate, and do not mutate the real scene.",
  );
};
