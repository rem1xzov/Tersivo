import * as C from "cannon-es";
import { Quaternion, Euler } from "three";
export class Physics {
  world = new C.World({ gravity: new C.Vec3(0, -9.81, 0), allowSleep: true });
  bodies = new Map();
  hits = [];
  constructor(rows) {
    for (const o of rows) {
      if (o.body === "Off") continue;
      const [x, y, z] = o.s.map((v) => Math.max(0.001, Math.abs(v) / 2));
      const body = new C.Body({
        mass: o.body === "Dynamic" ? o.mass : 0,
        shape:
          o.kind === "Sphere"
            ? new C.Sphere(Math.max(x, y, z))
            : new C.Box(new C.Vec3(x, y, z)),
        material: new C.Material({ friction: 0.6, restitution: o.bounce }),
      });
      body.position.set(...o.p);
      body.quaternion.setFromEuler(
        ...o.r.map((v) => (v * Math.PI) / 180),
        "YXZ",
      );
      body.editorId = o.id;
      body.addEventListener("collide", (e) => {
        if (body.id < e.body.id)
          this.hits = [...this.hits.slice(-15), [o.id, e.body.editorId]];
      });
      this.bodies.set(o.id, body);
      this.world.addBody(body);
    }
  }
  remove(id: number) {
    const body = this.bodies.get(id);
    if (body) {
      this.world.removeBody(body);
      this.bodies.delete(id);
    }
  }
  step(dt, set) {
    this.world.step(1 / 120, dt, 12);
    for (const [id, b] of this.bodies)
      if (b.mass) {
        const q = b.quaternion,
          r = new Euler().setFromQuaternion(
            new Quaternion(q.x, q.y, q.z, q.w),
            "YXZ",
          );
        set({
          id,
          p: b.position.toArray(),
          r: [r.x, r.y, r.z].map((v) => (v * 180) / Math.PI),
        });
      }
  }
}
