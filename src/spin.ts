import { z } from "zod";

export const spinConfig = z.object({
  axis: z.enum(["x","y","z"]),
  degreesPerSecond: z.number().finite().min(-720).max(720),
}).strict();
const axisIndex = {x:0,y:1,z:2} as const;
export const defaultSpin = () => ({axis:"y" as const,degreesPerSecond:45});
const isSpinMesh = (kind:string) => kind === "Cube" || kind === "Sphere" || kind === "Model";
export function validateSpin(o:any) {
  if (o.spin && !isSpinMesh(o.kind)) throw Error("Spin requires a cube, sphere or model");
}
export const canSpin = (o:any, planar:boolean) =>
  !planar && !o.script && !o.rpg && o.role !== "Player" && (o.body ?? "Off") === "Off" &&
  isSpinMesh(o.kind);

export function stepSpin(o:any, dt:number, planar:boolean) {
  // A later edit can temporarily disable a component (e.g. assigning a body).
  if (!o.spin || !canSpin(o,planar)) return;
  const i = axisIndex[o.spin.axis as keyof typeof axisIndex];
  o.r[i] = (o.r[i] + dt * o.spin.degreesPerSecond) % 360;
}

/** Pure load-boundary migration; never called when adding objects to a new scene. */
export function migrateLegacySpin(rows:any[]) {
  const planar = rows.some(o=>o?.kind === "Camera" && !!o.camera2d);
  return rows.map(o => o?.kind === "Cube" && o.spin === undefined && canSpin(o,planar)
    ? {...o,spin:defaultSpin()} : o);
}
