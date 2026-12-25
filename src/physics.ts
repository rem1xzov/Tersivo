import {attachTerrain} from "./terrain-physics";
import {attachCollider3d} from "./character-colliders";
import { tileRects } from "./plane2d";
import * as C from "cannon-es";
import { Quaternion, Euler } from "three";
export class Physics {
  world = new C.World({ gravity: new C.Vec3(0, -9.81, 0), allowSleep: true });
  bodies = new Map();
  hits = [];
  constructor(rows, planar = false, private deterministic = false) {
    for (const o of rows) {
      if (o.body === "Off") continue;
      const [x, y, z] = o.s.map((v) => Math.max(0.001, Math.abs(v) / 2));
      const body = new C.Body({
        mass: o.body === "Dynamic" ? o.mass : 0,
        shape: o.tilemap2d || o.collider3d || o.terrain
          ? undefined
          : o.kind === "Sphere"
            ? new C.Sphere(Math.max(x, y, z))
            : new C.Box(new C.Vec3(x, y, z)),
        material: new C.Material({ friction: 0.6, restitution: o.bounce }),
      });
      if(o.terrain)attachTerrain(body,o);
      if (o.tilemap2d) {
        const size = o.tilemap2d.size;
        for (const a of tileRects(o.tilemap2d.cells))
          body.addShape(
            new C.Box(new C.Vec3((a.w * size) / 2, (a.h * size) / 2, 0.5)),
            new C.Vec3((a.x + a.w / 2) * size, (a.y + a.h / 2) * size, 0),
          );
        if (!body.shapes.length) continue;
      }
      if(o.collider3d && !o.tilemap2d)attachCollider3d(body,o);
      body.position.set(o.p[0], o.p[1], planar ? 0 : o.p[2]);
      if (planar) {
        body.linearFactor.set(1, 1, 0);
        body.angularFactor.set(0, 0, 1);
      }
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
