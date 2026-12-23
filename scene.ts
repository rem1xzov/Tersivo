import { World, defineComponent } from "esengine";
import { z } from "zod";
export const kind = z.enum(["Floor", "Cube", "Sphere", "Camera", "Light"]);
export const vec = z.tuple([z.number(), z.number(), z.number()]);
const schema = z.object({ kind, p: vec, r: vec, s: vec });
const base = { kind: "Cube", p: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] };
const item = defineComponent("TersivoItem", base);
export class Scene {
  world = new World();
  ids = [];
  backup = null;
  frame = 0;
  constructor(
    rows = [
      { ...base, kind: "Floor", p: [0, -0.1, 0], s: [9, 0.2, 9] },
      { ...base, p: [0, 0.75, 0], s: [1.5, 1.5, 1.5] },
      { ...base, kind: "Camera", p: [6, 5, 8], r: [-24, 37, 0] },
      { ...base, kind: "Light", p: [4, 8, 3] },
    ],
  ) {
    for (const row of schema.array().max(2000).parse(rows)) this.add(row);
  }
  add(row) {
    if (this.ids.length >= 2000) throw Error("Scene full");
    const id = this.world.spawn(row.kind);
    this.world.insert(id, item, schema.parse(row));
    this.ids.push(id);
    return id;
  }
  rows() {
    return this.ids.map((id) => ({
      id,
      ...schema.parse(this.world.get(id, item)),
    }));
  }
  set({ id, ...patch }) {
    if (!this.ids.includes(id)) throw Error("Unknown entity");
    this.world.set(
      id,
      item,
      schema.parse({ ...this.world.get(id, item), ...patch }),
    );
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
    if (op === "play") {
      this.frame = 0;
      this.backup = this.rows();
    } else if (op === "create")
      return this.add({ ...base, p: [0, 0.5, 0], ...a });
    else if (op === "set") this.set(a);
    else throw Error("Unknown operation");
  }
}
