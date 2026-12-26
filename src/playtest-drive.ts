import type { Game } from "./simulation";
import type { PlayStep } from "./playtest-spec";
import { measurePlayer } from "./playtest-observe";

const rounded = (n: number | null) =>
  n === null ? null : Number(n.toFixed(3));

// Convert a desired world direction to the nearest available WASD heading in
// the player's view frame. Only sends keys: the real motor and physics own pose.
function aim(game: Game, p: number[], run = false): Set<string> {
  const keys = new Set<string>(),
    from = game.player.p;
  const dx = p[0] - from[0],
    dz = game.planar ? 0 : p[2] - from[2];
  const yaw = game.character?.yaw ?? 0,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const x = c * dx - s * dz,
    z = s * dx + c * dz;
  if (Math.hypot(x, z) > 1e-8) {
    const octant = (Math.round(Math.atan2(z, x) / (Math.PI / 4)) + 8) % 8;
    if ([0, 1, 7].includes(octant)) keys.add("KeyD");
    if ([3, 4, 5].includes(octant)) keys.add("KeyA");
    if ([1, 2, 3].includes(octant)) keys.add("KeyS");
    if ([5, 6, 7].includes(octant)) keys.add("KeyW");
    if (run && game.character) keys.add("ShiftLeft");
  }
  return keys;
}
function touching(game: Game) {
  const playerBody = game.physics.bodies.get(game.player?.id);
  if (!playerBody) return [];
  const ids = new Set<number>();
  for (const { bi, bj } of game.physics.world.contacts) {
    const other = bi === playerBody ? bj : bj === playerBody ? bi : undefined;
    if (Number.isSafeInteger(other?.editorId)) ids.add(other.editorId);
  }
  return [...ids].sort((a, b) => a - b).slice(0, 8);
}
// No wall-clock time, scene edits, guessed IDs or model-made pass flags.
// A caller owns the shared clock, global budget and diagnostic classification.
export function driveStep(game: Game, step: PlayStep, tick: () => void) {
  if ("keys" in step) {
    game.keys = new Set(step.keys);
    for (let i = 0; i < step.frames && !game.result; i++) tick();
    return null;
  }
  const to = step.moveTo;
  const initial = measurePlayer(game.player, to);
  let measure = initial;
  for (
    let i = 0;
    game.player &&
    i < step.frames &&
    (i === 0 || !measure.reached) &&
    !game.result;
    i++
  ) {
    // Even an already-reached point must run one real tick, not silently
    // bypass step-time script/physics failures.
    game.keys = measure.reached ? new Set() : aim(game, to.p, to.run);
    tick();
    measure = measurePlayer(game.player, to);
  }
  game.keys = new Set();
  return {
    status: !game.player
      ? "no_player"
      : measure.reached
        ? "reached"
        : game.result
          ? "game_ended"
          : "frame_limit",
    target: to.p,
    tolerance: to.tolerance,
    startDistance: rounded(initial.distance),
    distance: rounded(measure.distance),
    ...(!measure.reached && game.player ? { contactIds: touching(game) } : {}),
  };
}
