import { World, Transform } from "esengine";
import { Euler, Quaternion } from "three";
import { z } from "zod";
const kind = z.enum(["Floor", "Cube", "Sphere", "Camera", "Light"]);
const number = z.number().min(-1e6).max(1e6);
const vec = z.tuple([number, number, number]);
const schema = z.object({ kind, p: vec, r: vec, s: vec });
const base = { kind: "Cube", p: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] };
const xyz = ([x, y, z]) => ({ x, y, z });
const array = ({ x, y, z }) => [x, y, z];
export class Scene {
  world = new World();
  registry;
  items = new Map();
  next = 1;
  backup = null;
  frame = 0;
  past = [];
  future = [];
  constructor(
    module,
    rows = [
      { ...base, kind: "Floor", p: [0, -0.1, 0], s: [9, 0.2, 9] },
      { ...base, p: [0, 0.75, 0], s: [1.5, 1.5, 1.5] },
      { ...base, kind: "Camera", p: [6, 5, 8], r: [-24, 37, 0] },
      { ...base, kind: "Light", p: [4, 8, 3] },
    ],
  ) {
    const data = schema.array().max(2000).parse(rows);
    this.registry = new module.Registry();
    this.world.connectCpp(this.registry, module, { strict: true });
    for (const row of data) this.add(row);
  }
  close() {
    this.world.disconnectCpp();
    this.registry.delete();
  }
  add(row, id = this.next++) {
    if (this.items.size >= 2000) throw Error("Scene full");
    const data = schema.parse(row);
    const entity = this.world.spawn(data.kind);
    this.world.insert(entity, Transform);
    this.items.set(id, { entity, kind: data.kind });
    this.set({ id, ...data });
    return id;
  }
  rows() {
    return Array.from(this.items, ([id, { entity, kind, r }]) => {
      const t = this.world.get(entity, Transform);
      return { id, kind, r: [...r], p: array(t.position), s: array(t.scale) };
    });
  }
  set({ id, p, r, s }) {
    const meta = this.items.get(id);
    if (!meta) throw Error("Unknown entity");
    const t = this.world.get(meta.entity, Transform);
    const row = schema.parse({
      kind: meta.kind,
      p: p ?? array(t.position),
      r: r ?? meta.r,
      s: s ?? array(t.scale),
    });
    const { x, y, z, w } = new Quaternion().setFromEuler(
      new Euler(...row.r.map((n) => (n * Math.PI) / 180), "YXZ"),
    );
    this.world.set(meta.entity, Transform, {
      ...t,
      position: xyz(row.p),
      rotation: { x, y, z, w },
      scale: xyz(row.s),
    });
    meta.r = row.r;
  }
  restore(rows) {
    for (const { entity } of this.items.values()) this.world.despawn(entity);
    this.items.clear();
    for (const row of rows) this.add(row, row.id);
  }
  tick(dt) {
    if (!this.backup) return;
    this.frame++;
    for (const { id, kind, r } of this.rows())
      if (kind === "Cube")
        this.set({ id, r: [r[0], (r[1] + dt * 45) % 360, r[2]] });
  }
  run(op, a = {}) {
    if (op === "stop") {
      if (this.backup) for (const row of this.backup) this.set(row);
      this.backup = null;
      return;
    }
    if (this.backup) throw Error("Stop playback first");
    const before = this.rows();
    if (op === "play") {
      this.frame = 0;
      this.backup = before;
      return;
    }
    if (op === "undo" || op === "redo") {
      const [from, to] =
        op === "undo" ? [this.past, this.future] : [this.future, this.past];
      if (!from.length) throw Error("No changes to " + op);
      to.push(before);
      this.restore(from.pop());
      return;
    }
    let id;
    if (op === "create") id = this.add({ ...base, p: [0, 0.5, 0], ...a });
    else if (op === "set") this.set(a);
    else if (op === "delete") {
      if (!this.items.has(a.id)) throw Error("Unknown entity");
      this.world.despawn(this.items.get(a.id).entity);
      this.items.delete(a.id);
    } else throw Error("Unknown operation");
    this.past.push(before);
    if (this.past.length > 40) this.past.shift();
    this.future = [];
    return id;
  }
}
