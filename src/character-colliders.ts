import * as C from "cannon-es";

// Authored dimensions are full local extents. Offsets scale with signed entity
// scale; dimensions do not invert. Capsule cylinders are Y-up in cannon-es.
export function attachCollider3d(body: C.Body, row: any) {
  for (const p of row.collider3d.parts) {
    const [x, y, z] = p.size.map((v: number, i: number) =>
      Math.max(0.001, v * Math.abs(row.s[i])),
    );
    const [ox, oy, oz] = (p.offset || [0, 0, 0]).map(
      (v: number, i: number) => v * row.s[i],
    );
    const attach = (shape: C.Shape, h = 0) =>
      body.addShape(shape, new C.Vec3(ox, oy + h, oz));
    if (p.shape === "box") attach(new C.Box(new C.Vec3(x / 2, y / 2, z / 2)));
    else if (p.shape === "sphere") attach(new C.Sphere(Math.max(x, y, z) / 2));
    else {
      const radius = Math.min(Math.max(x, z), y) / 2,
        halfLength = Math.max(0, y / 2 - radius);
      if (halfLength < 0.0005) attach(new C.Sphere(radius));
      else {
        attach(new C.Cylinder(radius, radius, halfLength * 2, 12));
        attach(new C.Sphere(radius), halfLength);
        attach(new C.Sphere(radius), -halfLength);
      }
    }
  }
}
