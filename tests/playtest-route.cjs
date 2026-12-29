// Exercise production playtest against the real Game and Cannon solver.
const assert = require("node:assert/strict");
module.exports = function routes(playtest, row) {
  const floor = row(1, {
    kind: "Floor",
    body: "Static",
    p: [0, -0.1, 0],
    s: [20, 0.2, 20],
  });
  const player = row(2, { role: "Player", speed: 4 });
  const base = [floor, player];
  const move = (p, frames = 80, extra = {}) => ({
    moveTo: { p, tolerance: 0.15, ...extra },
    frames,
  });
  const wait = (frames = 1, expect) => ({
    keys: [],
    frames,
    ...(expect ? { expect } : {}),
  });
  const drive = (rs, steps, expect) =>
    playtest(rs, { steps, ...(expect ? { expect } : {}) });
  // A real player can go around this wall, but the specified straight-line route cannot.
  const wall = row(3, {
    name: "Partition",
    body: "Static",
    p: [1.6, 1, 0],
    s: [0.4, 2, 1.3],
  });
  const level = [...base, wall];
  const before = JSON.stringify(level);
  const target = [3, 0.5, 0];
  const rejected = drive(level, [move(target), move([4, 0.5, 0])], {
    result: "running",
  });
  assert.equal(rejected.complete, true);
  assert.equal(rejected.passed, false);
  assert.equal(rejected.trace[0].route.status, "frame_limit");
  assert(rejected.trace[0].route.distance > 1);
  assert(rejected.trace[0].route.contactIds.includes(3));
  assert.equal(rejected.checks["step2.executed"], false);
  assert.equal(rejected.trace[1].skipped, true);
  assert.equal(rejected.checks.result, true); // true final check cannot hide rejected route
  assert.deepEqual(
    rejected,
    drive(level, [move(target), move([4, 0.5, 0])], { result: "running" }),
  );
  const waypoints = [move([0, 0.5, -2]), move([3, 0.5, -2]), move(target)];
  const accepted = drive(level, waypoints, {
    playerAt: { p: target, tolerance: 0.15 },
  });
  assert.equal(accepted.passed, true, JSON.stringify(accepted));
  assert.equal(accepted.trace.length, 3);
  assert(accepted.trace.every((s) => s.route.status === "reached"));
  assert.deepEqual(
    accepted,
    drive(level, waypoints, { playerAt: { p: target, tolerance: 0.15 } }),
  );
  assert.equal(JSON.stringify(level), before);

  const already = drive(base, [move([0, 0.5, 0])]);
  assert.equal(already.frames, 1);
  assert.equal(already.passed, true);
  const broken = drive(
    [...base, row(4, { script: 'throw Error("bug")' })],
    [move([0, 0.5, 0])],
  );
  assert.equal(broken.complete, false);
  assert.equal(broken.passed, false);
  // The target uses world coordinates even with a rotated 3D controller.
  const rotated = [
    floor,
    { ...player, r: [0, 90, 0], character3d: { view: "first" } },
  ];
  const motor = drive(rotated, [move([0, 0.5, -3], 60, { run: true })]);
  assert.equal(motor.passed, true, JSON.stringify(motor));
  // 2D only moves in X, no false success above or behind the actual player.
  const flat = [...base, row(4, { kind: "Camera", camera2d: {} })];
  assert.equal(drive(flat, [move(target)]).passed, true);
  assert.equal(drive(flat, [move([0, 2.5, 0], 10)]).passed, false);
  assert.equal(drive(flat, [move([0, 0.5, 2], 10)]).passed, false);
  const absent = drive([floor], [move(target)]);
  assert.equal(absent.passed, false);
  assert.equal(absent.trace[0].route.status, "no_player");
  assert.equal(absent.frames, 0);
  assert.equal(absent.trace[0].route.distance, null);

  // The generic observer works without a move command; use RPG interaction as
  // a different genre. A step may not inherit a stale dialogue event.
  const npc = row(3, {
    p: [0.6, 0.5, 0],
    rpg: { type: "npc", dialogue: ["Hello", "Bye"] },
  });
  const inter = {
    keys: ["KeyE"],
    frames: 1,
    expect: { event: "dialogue", dialogue: { id: 3, index: 0 } },
  };
  const stale = drive([...base, npc], [inter, wait(1, { event: "dialogue" })], {
    event: "dialogue",
  });
  assert.equal(stale.checks["step1.dialogue"], true);
  assert.equal(stale.checks["step1.event"], true);
  assert.equal(stale.checks["step2.event"], false);
  assert.equal(stale.checks.event, true);
  assert.equal(stale.passed, false);
  const hazard = row(3, { role: "Hazard", p: [1.2, 0.5, 0] });
  const loss = drive(
    [...base, hazard],
    [{ keys: ["KeyD"], frames: 50 }, wait(1, { result: "lose" })],
    { result: "lose" },
  );
  assert.equal(loss.checks.result, true);
  assert.equal(loss.checks["step2.executed"], false);
  assert.equal(loss.passed, false);
  // A positive final outcome must not hide an unexecuted interaction/movement.
  // An unasserted, empty wait has no input to deliver and remains optional.
  const path = [{ keys: ["KeyD"], frames: 50 }];
  for (const key of ["KeyE", "KeyW"]) {
    const skipped = drive(
      [...base, hazard],
      [...path, { keys: [key], frames: 1 }],
      { result: "lose" },
    );
    assert.equal(skipped.checks.result, true);
    assert.equal(
      skipped.passed,
      false,
      "an unexecuted " + key + " cannot pass",
    );
    assert.equal(skipped.checks["step2.executed"], false);
    assert.equal(skipped.trace.at(-1).skipped, true);
  }
  assert.equal(
    drive([...base, hazard], [...path, wait(2)], { result: "lose" }).passed,
    true,
  );
  const hierarchy = [
    row(40, { kind: "Group", p: [10, 0, 0], r: [0, 90, 0], s: [2, 3, 4] }),
    row(41, { kind: "Group", parent: 40, p: [1, 1, 0] }),
    row(42, { name: "Lamp", parent: 41, p: [1, 0, 1] }),
  ];
  const position = (obj, rs = hierarchy) =>
    drive(rs, [wait()], { objectAt: obj });
  const local = { name: "Lamp", p: [1, 0, 1], tolerance: 0.001 };
  const world = { id: 42, p: [14, 3, -4], tolerance: 0.001, space: "world" };
  assert.equal(position(local).passed, true);
  assert.equal(position({ ...local, space: "local" }).passed, true);
  const measured = position(world);
  assert.equal(measured.passed, true);
  assert.deepEqual(measured.observed.objectAt.p, world.p);
  assert.equal(measured.observed.objectAt.space, "world");
  assert.equal(position({ ...local, space: "world" }).passed, false);
  assert.equal(position({ ...world, space: "local" }).passed, false);
  assert.throws(() => position({ ...world, space: "screen" }));
  assert.equal(
    position({ ...world, id: undefined, name: "Lamp" }, [
      ...hierarchy,
      row(43, { name: "Lamp" }),
    ]).passed,
    false,
  );
  const collected = drive(
    [
      ...base,
      row(50, { role: "Pickup", p: [0, 0.5, 0] }),
      row(51, { parent: 50, p: [0, 0, 0] }),
    ],
    [wait()],
    {
      result: "win",
      objectAt: { id: 51, p: [0, 0.5, 0], space: "world", tolerance: 0.1 },
    },
  );
  assert.equal(collected.checks.result, true);
  assert.equal(collected.checks.objectAt, false);
  const ended = drive([...base, hazard], [move(target)], { result: "lose" });
  assert.equal(ended.trace[0].route.status, "game_ended");
  assert.equal(ended.passed, false);
  // Input and output contracts remain bounded; no input may teleport a player.
  for (const bad of [
    { ...move(target), keys: ["KeyD"] },
    move(target, 241),
    move([1e7, 0, 0]),
    move(target, 2, { tolerance: 0 }),
    { ...wait(1), expect: {} },
  ])
    assert.throws(() => drive(base, [bad]));
  assert.throws(
    () => drive(base, [move(target, 140), move(target, 140)]),
    /240/,
  );
  console.log(
    "PASS isolated route runner: wall contact, detour, rotated motor, 2D, independent checkpoints, input limits, deterministic replay.",
  );
};
