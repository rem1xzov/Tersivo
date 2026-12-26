// Canonical authored -> initial runtime collider mapping. No world, scripts, time
// stepping, or rendering is required to inspect a body's shape geometry.
import * as C from "cannon-es";
import { mergedCells } from "./tilemap";
import { tileRects } from "./plane2d";
import { attachTerrain } from "./terrain-physics";
import { attachCollider3d } from "./character-colliders";

export function gameBodyMode(o: any): "Static" | "Dynamic" | "Off" {
  if (o.role === "Player") return "Dynamic";
  if (o.role === "Pickup" || o.role === "Hazard") return "Off";
  return o.body ?? (o.kind === "Floor" ? "Static" : "Off");
}

export function makeColliderBody(o: any, planar = false) {
  const mode = gameBodyMode(o);
  if (mode === "Off") return null;
  const half = o.s.map((v: number) => Math.max(0.001, Math.abs(v) / 2));
  const body = new C.Body({
    mass: mode === "Dynamic" ? o.mass : 0,
    material: new C.Material({ friction: 0.6, restitution: o.bounce }),
  });
  if (o.terrain) attachTerrain(body, o);
  else if (o.tilemap2d) {
    const size = o.tilemap2d.size;
    for (const a of tileRects(mergedCells(o.tilemap2d, true)))
      body.addShape(
        new C.Box(new C.Vec3((a.w * size) / 2, (a.h * size) / 2, 0.5)),
        new C.Vec3((a.x + a.w / 2) * size, (a.y + a.h / 2) * size, 0),
      );
  } else if (o.collider3d) attachCollider3d(body, o);
  else
    body.addShape(
      o.kind === "Sphere"
        ? new C.Sphere(Math.max(...half))
        : new C.Box(new C.Vec3(...half)),
    );
  if (!body.shapes.length) return null;
  body.position.set(o.p[0], o.p[1], planar ? 0 : o.p[2]);
  if (planar) {
    body.linearFactor.set(1, 1, 0);
    body.angularFactor.set(0, 0, 1);
  }
  body.quaternion.setFromEuler(
    (o.r[0] * Math.PI) / 180,
    (o.r[1] * Math.PI) / 180,
    (o.r[2] * Math.PI) / 180,
    "YXZ",
  );
  return Object.assign(body, { editorId: o.id });
}

export function* colliderBoxes(body: C.Body) {
  for (let i = 0; i < body.shapes.length; ++i) {
    const shape = body.shapes[i];
    const center = body.quaternion.vmult(body.shapeOffsets[i]);
    center.vadd(body.position, center);
    const orientation = body.quaternion.mult(body.shapeOrientations[i]);
    const lo = new C.Vec3(),
      hi = new C.Vec3();
    shape.calculateWorldAABB(center, orientation, lo, hi);
    yield {
      shape,
      lo,
      hi,
      exactBox:
        shape instanceof C.Box &&
        orientation.x === 0 &&
        orientation.y === 0 &&
        orientation.z === 0,
    };
  }
}

/** Slab intersection with a closed segment, in any matching dimension. */
export function segmentEntry(
  a: readonly number[],
  b: readonly number[],
  min: readonly number[],
  max: readonly number[],
): number | null {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < a.length; i++) {
    const d = b[i] - a[i];
    if (d === 0) {
      if (a[i] < min[i] || a[i] > max[i]) return null;
      continue;
    }
    const u = (min[i] - a[i]) / d,
      v = (max[i] - a[i]) / d;
    lo = Math.max(lo, Math.min(u, v));
    hi = Math.min(hi, Math.max(u, v));
    if (lo > hi) return null;
  }
  return lo;
}
