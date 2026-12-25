import { z } from "zod";

// Play input is replayable on the isolated simulator, renderer and live MCP.
export const playInputKeys = [
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "Space",
  "ShiftLeft",
  "ShiftRight",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "KeyV",
  "KeyE",
] as const;
const finite = (lo: number, hi: number) => z.number().min(lo).max(hi);
const axis = finite(-100, 100),
  dim = finite(0.01, 100);
const clip = z.number().int().min(0).max(255).optional();
export const motionNames = ["idle", "walk", "run", "jump"] as const;
export type Motion = (typeof motionNames)[number];
export const props3d = {
  character3d: z
    .object({
      view: z.enum(["first", "third"]),
      runMultiplier: finite(1, 4).optional(),
      jumpSpeed: finite(1, 15).optional(),
      eyeHeight: finite(0.05, 8).optional(),
      distance: finite(0.5, 24).optional(),
      clips: z
        .object({ idle: clip, walk: clip, run: clip, jump: clip })
        .strict()
        .optional(),
    })
    .strict()
    .nullable()
    .optional(),
  collider3d: z
    .object({
      parts: z
        .array(
          z
            .object({
              shape: z.enum(["box", "sphere", "capsule"]),
              size: z.tuple([dim, dim, dim]),
              offset: z.tuple([axis, axis, axis]).optional(),
            })
            .strict(),
        )
        .min(1)
        .max(8),
    })
    .strict()
    .nullable()
    .optional(),
};
export function validateCharacter3D(o: any) {
  if (
    o.character3d &&
    (o.parent ||
      o.role !== "Player" ||
      !["Cube", "Sphere", "Model"].includes(o.kind) ||
      o.sprite2d ||
      o.tilemap2d)
  )
    throw Error("A 3D controller needs a root Player mesh.");
  if (
    o.collider3d &&
    (o.parent ||
      !["Floor", "Cube", "Sphere", "Model"].includes(o.kind) ||
      o.tilemap2d ||
      (o.role !== "Player" && !["Static", "Dynamic"].includes(o.body)))
  )
    throw Error("A 3D collider needs a root physical mesh.");
}
export class CharacterMotor {
  yaw: number;
  pitch: number;
  view: "first" | "third";
  motion: Motion = "idle";
  grounded = false;
  private toggled = false;
  constructor(readonly row: any) {
    this.yaw = ((row.r?.[1] || 0) * Math.PI) / 180;
    this.view = row.character3d.view;
    this.pitch = this.view === "third" ? -0.16 : 0;
  }
  look(dx: number, dy: number) {
    this.yaw = (this.yaw + dx) % (2 * Math.PI);
    this.pitch = Math.max(-1.22, Math.min(1.22, this.pitch + dy));
  }
  move(body: any, keys: Set<string>, dt: number, ground: boolean) {
    const k = (c: string) => Number(keys.has(c));
    if (k("KeyV") && !this.toggled)
      this.view = this.view === "third" ? "first" : "third";
    this.toggled = !!k("KeyV");
    this.look(
      (k("ArrowLeft") - k("ArrowRight")) * 2.15 * dt,
      (k("ArrowUp") - k("ArrowDown")) * 1.6 * dt,
    );
    const x = k("KeyD") - k("KeyA"),
      z = k("KeyS") - k("KeyW"),
      moving = x !== 0 || z !== 0;
    const run = moving && !!(k("ShiftLeft") || k("ShiftRight"));
    const speed =
      ((this.row.speed || 4) *
        (run ? (this.row.character3d.runMultiplier ?? 1.7) : 1)) /
      Math.max(1, Math.hypot(x, z));
    const s = Math.sin(this.yaw),
      c = Math.cos(this.yaw);
    body.velocity.x = (x * c + z * s) * speed;
    body.velocity.z = (z * c - x * s) * speed;
    body.quaternion.setFromEuler(0, this.yaw, 0, "YXZ");
    let jumped = false;
    if (ground && k("Space")) {
      body.velocity.y = this.row.character3d.jumpSpeed ?? 5;
      keys.delete("Space");
      jumped = true;
    }
    this.grounded = ground && !jumped;
    this.motion = !this.grounded
      ? "jump"
      : run
        ? "run"
        : moving
          ? "walk"
          : "idle";
  }
  status() {
    return {
      id: this.row.id,
      view: this.view,
      yaw: this.yaw,
      pitch: this.pitch,
      motion: this.motion,
      grounded: this.grounded,
    };
  }
}
// First person is anchored at the authored eye offset (world units), third person follows it.
// Dedicated render camera: the authored camera transform and the editor orbit never change.
export function positionCharacterCamera(camera: any, row: any, state: any) {
  const pos = row.p,
    cfg = row.character3d,
    { yaw, pitch, view } = state;
  const dx = -Math.sin(yaw) * Math.cos(pitch),
    dy = Math.sin(pitch),
    dz = -Math.cos(yaw) * Math.cos(pitch);
  const x = pos[0],
    y = pos[1] + (cfg.eyeHeight ?? 0.65),
    z = pos[2];
  const d = view === "first" ? 0 : (cfg.distance ?? 4);
  camera.position.set(x - d * dx, y - d * dy, z - d * dz);
  camera.rotation.set(pitch, yaw, 0, "YXZ");
  camera.updateMatrixWorld();
}
