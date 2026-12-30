// Additional native acceptance tasks. Only the prompt and scene go to the planner.
const cases = new Map(),
  same = require("node:util").isDeepStrictEqual;
const gate = require("./agent-eval-cases.cjs").cases.find((c) => c.id === "ordered-checkpoints");
function fresh(name, num) {
  return () => [...gate.initial().slice(0, 3), { ...gate.initial()[3], id: num, name, p: [0, 0.5, 0] }];
}
function actor(a, b, id, speed) {
  return (
    a
      .filter((x) => x.id !== id)
      .every((o) =>
        same(
          o,
          b.find((x) => x.id === o.id),
        ),
      ) &&
    b.every((o) => !o.script) &&
    b.filter((o) => o.role === "Player").length === 1 &&
    b.some(
      (o) =>
        o.id === id && o.role === "Player" && same(o.p, [0, 0.5, 0]) && (!speed || o.speed === speed),
    )
  );
}
const step = (k, frames = 60) => ({ keys: k ? [k] : [], frames }),
  run = (name, steps, result, extra) => ({ name, steps, expect: { result, ...extra } });
for (const [id, name, num, key, next, flag, speed, frames, prompt] of [
  [
    "west-south",
    "Piper",
    71,
    "KeyA",
    "KeyS",
    "amber",
    3,
    60,
    "Use Piper as the player at speed 3. Walking left for 1 second enters a zone setting flag amber and keeps play running. Then walking backward (+Z, S) for 1 second must win in a second zone requiring amber. Backward first must not win. No scripts. Preserve ground, sun and camera.",
  ],
  [
    "north-east",
    "Orbit",
    92,
    "KeyW",
    "KeyD",
    "pass",
    5,
    45,
    "Build a two-zone game without scripts. Make Orbit the player at speed 5. Walk forward (W) for 45 frames to set flag pass while still running, then right for 45 frames to win in another zone requiring pass. Right first must not win. Keep the rest unchanged.",
  ],
  [
    "east-south",
    "Маяк",
    63,
    "KeyD",
    "KeyS",
    "blue",
    4,
    60,
    "Сделай куб Маяк игроком со скоростью 4. За 1 секунду вправо игрок входит в зону, устанавливающую флаг blue, игра продолжается. Затем за 1 секунду назад (S, +Z) он должен победить в другой зоне с условием blue. Если сначала идти назад, победы нет. Без скриптов, сохрани пол, свет и камеру.",
  ],
  [
    "south-west",
    "Finch",
    48,
    "KeyS",
    "KeyA",
    "permit",
    3,
    60,
    "Turn Finch into a player, speed 3. Walk backward for 1 second through a sensor to set flag permit and remain running, then walk left for 1 second to win in another zone requiring permit. Left alone cannot win. Leave all other existing objects intact. No scripts.",
  ],
]) {
  cases.set(id, {
    id,
    prompt,
    initial: fresh(name, num),
    scene: (a, b) => ({
      actor: actor(a, b, num, speed),
      linked:
        b.some((o) => o.trigger?.set === flag) &&
        b.some((o) => o.trigger?.require === flag && o.trigger.finish === "win"),
    }),
    play: [
      run("wrong", [step(next, frames)], "running"),
      run("first", [step(key, frames)], "running", { flag }),
      run("both", [step(key, frames), step(next, frames)], "win", { flag }),
    ],
  });
}
for (const [id, name, num, win, lose, prompt] of [
  [
    "vertical",
    "Sprout",
    54,
    "KeyW",
    "KeyS",
    "Sprout is the player. Put one collectible forward so walking forward wins within one second. Put a hazard backward so walking backward loses within one second. Idle is safe. No scripts. Preserve all other existing objects.",
  ],
  [
    "reverse",
    "Scout",
    66,
    "KeyD",
    "KeyA",
    "Make Scout the player. A pickup on the right wins within one second. A trap on the left loses within one second. Idle should be safe. Keep ground, light and camera unchanged. No scripts.",
  ],
  [
    "rotated",
    "Pilot",
    81,
    "KeyA",
    "KeyW",
    "Set Pilot as player. Collect one gem to the left to win in one second. Walking forward into one hazard loses in one second. Standing still should be safe. No scripts. Preserve all other existing objects.",
  ],
]) {
  cases.set(id, {
    id,
    prompt,
    initial: fresh(name, num),
    scene: (a, b) => ({
      actor: actor(a, b, num),
      roles: ["Pickup", "Hazard"].every((role) => b.filter((o) => o.role === role).length === 1),
    }),
    play: [
      run("idle", [step()], "running"),
      run("pickup", [step(win)], "win", { minScore: 1 }),
      run("hazard", [step(lose)], "lose"),
    ],
  });
}
cases.set("ru-marker", {
  id: "ru-marker",
  prompt:
    "Перемести только существующий куб Лён в мировую позицию [-2,0.5,2]. Не изменяй остальные свойства или объекты. Проверь положение.",
  initial: fresh("Лён", 67),
  scene: (a, b) => ({
    onlyPosition: same(
      a.map((o) => (o.id === 67 ? { ...o, p: [-2, 0.5, 2] } : o)),
      b,
    ),
  }),
  play: [
    {
      name: "position",
      steps: [step(null, 1)],
      expect: { objectAt: { id: 67, p: [-2, 0.5, 2], tolerance: 0.01 } },
    },
  ],
});
module.exports = cases;

// Manually specified reference layouts, independent of the planner's route
// parser. A swapped target or displaced marker must fail each oracle.
function calibrate(rt, native) {
  const { verdict } = require("./local-agent-eval.cjs");
  const assert = require("node:assert/strict");
  const layouts = {
    "west-south": [3, [-3, 0], [-3, 3], "amber"],
    "north-east": [5, [0, -3.75], [3.75, -3.75], "pass"],
    "east-south": [4, [4, 0], [4, 4], "blue"],
    "south-west": [3, [0, 3], [-3, 3], "permit"],
    vertical: [4, [0, -2], [0, 2]],
    reverse: [4, [2, 0], [-2, 0]],
    rotated: [4, [-2, 0], [0, -2]],
  };
  for (const c of cases.values()) {
    const scene = new rt.Scene(native, c.initial());
    try {
      const before = scene.rows(),
        id = before.at(-1).id;
      const [speed, first, last, flag] = layouts[c.id] ?? [];
      const mesh = ([x, z], fields) => ({ op: "create", kind: "Cube", p: [x, 0.5, z], ...fields });
      const actions = speed
        ? [
            { op: "set", id, role: "Player", speed },
            mesh(
              first,
              flag ? { trigger: { when: "enter", radius: 0.7, set: flag } } : { role: "Pickup" },
            ),
            mesh(
              last,
              flag
                ? { trigger: { when: "enter", radius: 0.7, require: flag, finish: "win" } }
                : { role: "Hazard" },
            ),
          ]
        : [{ op: "set", id, p: [-2, 0.5, 2] }];
      assert.equal(verdict(rt, c, before, before).passed, false, c.id);
      scene.batch(actions);
      assert.equal(verdict(rt, c, before, scene.rows()).passed, true, c.id);
      scene.run("undo");
      assert.deepEqual(scene.rows(), before);
      if (speed) [actions[1].p, actions[2].p] = [actions[2].p, actions[1].p];
      else actions[0].p = [2, 0.5, -2];
      scene.batch(actions);
      assert.equal(verdict(rt, c, before, scene.rows()).passed, false, c.id);
    } finally {
      scene.close();
    }
  }
}
module.exports.calibrate = calibrate;
