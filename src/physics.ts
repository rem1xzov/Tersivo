import { makeColliderBody } from "./collider-geometry";
import * as C from "cannon-es";
import { Quaternion, Euler } from "three";
export class Physics {
  world = new C.World({ gravity: new C.Vec3(0, -9.81, 0), allowSleep: true });
  bodies = new Map();
  hits = [];
  constructor(rows, planar = false, private deterministic = false) {
    for (const o of rows) {
      const body = makeColliderBody(o, planar);
      if (!body) continue;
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
    // The accumulator overload can discard a substep on slow hosts based on
    // performance.now(). Fixed-step playtests must not depend on host load.
    if (this.deterministic) {
      if (dt !== 1 / 60) throw Error("Fixed playtest requires 60 Hz ticks");
      this.world.step(1 / 120);
      this.world.step(1 / 120);
    } else this.world.step(1 / 120, dt, 12);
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
