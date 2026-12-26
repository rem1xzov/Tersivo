// Fixed, synthetic acceptance cases. Reference edits and oracles are never sent to the model.
// IDs are intentionally different across cases: the agent must inspect its actual scene.
const row = (id, kind, name, p, s = [1, 1, 1], extra = {}) => ({
  id,
  kind,
  name,
  p,
  s,
  r: [0, 0, 0],
  ...extra,
});
const basics = () => [
  row(1, "Floor", "Ground", [0, -0.1, 0], [12, 0.2, 12]),
  row(3, "Camera", "Camera", [6, 5, 8]),
  row(4, "Light", "Sun", [4, 8, 3]),
];
const idle = { keys: [], frames: 1 };
const holds = (name, steps, expect) => ({ name, steps, expect });
const noEditExcept = (before, after, ids) =>
  before
    .filter((r) => !ids.includes(r.id))
    .every((r) => {
      const x = after.find((a) => a.id === r.id);
      return x && require("node:util").isDeepStrictEqual(x, r);
    });
const cases = [
  {
    id: "focused-edit",
    prompt:
      "Move only the existing cube named North Marker to world coordinates [2,0.5,-1]. Keep its size, colour, name and every other object unchanged. No new objects. Verify its position.",
    initial: () => [
      ...basics(),
      row(27, "Cube", "North Marker", [0, 0.5, 1], [1, 1, 1], {
        color: "#52aa88",
      }),
      row(30, "Cube", "South Marker", [0, 0.5, -2]),
    ],
    reference: [{ op: "set", id: 27, p: [2, 0.5, -1] }],
    scene: (a, b) => {
      const actual = b.find((x) => x.id === 27);
      return {
        onlyPosition:
          b.length === a.length &&
          noEditExcept(a, b, [27]) &&
          !!actual &&
          require("node:util").isDeepStrictEqual(
            { ...actual, p: a.find((x) => x.id === 27).p },
            a.find((x) => x.id === 27),
          ),
      };
    },
    play: [
      holds("named marker at target", [idle], {
        objectAt: { id: 27, p: [2, 0.5, -1], tolerance: 0.01 },
      }),
    ],
  },
  {
    id: "two-outcomes",
    prompt:
      "Make a tiny fork game using the existing cube Courier as the player at the origin. Put one collectible to the LEFT and one hazard to the RIGHT, both reachable by walking straight from spawn within one second. Idle should be safe. Collecting the item wins; walking into the hazard loses. Keep the floor, camera and sun unchanged. No scripts.",
    initial: () => [...basics(), row(17, "Cube", "Courier", [0, 0.5, 0])],
    reference: [
      { op: "set", id: 17, role: "Player" },
      {
        op: "create",
        kind: "Sphere",
        name: "Amber",
        p: [-2, 0.5, 0],
        s: [0.45, 0.45, 0.45],
        role: "Pickup",
      },
      {
        op: "create",
        kind: "Cube",
        name: "Red",
        p: [2, 0.5, 0],
        s: [0.45, 0.45, 0.45],
        role: "Hazard",
      },
    ],
    scene: (a, b) => ({
      player: b.find((x) => x.id === 17)?.role === "Player",
      onePickup: b.filter((x) => x.role === "Pickup").length === 1,
      oneHazard: b.filter((x) => x.role === "Hazard").length === 1,
      environmentPreserved: noEditExcept(a, b, [17]),
    }),
    play: [
      holds("idle is safe", [{ keys: [], frames: 60 }], { result: "running" }),
      holds("left wins", [{ keys: ["KeyA"], frames: 60 }], {
        result: "win",
        minScore: 1,
      }),
      holds("right loses", [{ keys: ["KeyD"], frames: 60 }], {
        result: "lose",
      }),
    ],
  },
  {
    id: "ordered-checkpoints",
    prompt:
      "Make the existing Courier cube the player. Build a no-script two-checkpoint level. Walking right for 1 second crosses a zone that sets flag 'stamp' (the game must still be running). Then walking forward (W, negative Z) for 1 second must win by entering a different zone that requires 'stamp'. Going forward first must not win. Keep the floor, camera and sun unchanged. Use movement speed 4.",
    initial: () => [...basics(), row(23, "Cube", "Courier", [0, 0.5, 0])],
    reference: [
      { op: "set", id: 23, role: "Player", speed: 4 },
      {
        op: "create",
        kind: "Sphere",
        name: "Checkpoint",
        p: [2, 0.5, 0],
        trigger: { when: "enter", radius: 0.8, set: "stamp" },
      },
      {
        op: "create",
        kind: "Cube",
        name: "Finish",
        p: [3.8, 0.5, -2],
        trigger: {
          when: "enter",
          radius: 0.9,
          require: "stamp",
          finish: "win",
        },
      },
    ],
    scene: (a, b) => ({
      player: b.find((x) => x.id === 23)?.role === "Player",
      twoDistinctZones: b.some(
        (x) =>
          x.trigger?.set === "stamp" &&
          b.some(
            (y) =>
              y.id !== x.id &&
              y.trigger?.require === "stamp" &&
              y.trigger?.finish === "win",
          ),
      ),
      environmentPreserved: noEditExcept(a, b, [23]),
    }),
    play: [
      holds("wrong order does not win", [{ keys: ["KeyW"], frames: 60 }], {
        result: "running",
      }),
      holds("right reaches checkpoint only", [{ keys: ["KeyD"], frames: 60 }], {
        result: "running",
        flag: "stamp",
      }),
      holds(
        "right then forward wins",
        [
          { keys: ["KeyD"], frames: 60 },
          { keys: ["KeyW"], frames: 60 },
        ],
        { result: "win", flag: "stamp" },
      ),
    ],
  },
];
module.exports = { cases };
