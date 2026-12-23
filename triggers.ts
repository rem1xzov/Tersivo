import { Resources, type Meter, type Clock } from "./components";
// States belong to one Game instance, not to the editable scene or project file.
type Rule = {
  when: "enter" | "leave";
  radius: number;
  require?: string;
  set?: string;
  message?: string;
  finish?: "win" | "lose";
  once?: boolean;
  meter?: Meter;
  clock?: Clock;
};
type Zone = {
  id: number;
  p: number[];
  trigger: Rule;
  parent?: number;
  role?: string;
  kind: string;
};
export class Triggers {
  flags = new Set<string>();
  objective = "";
  private inside = new Set<number>();
  private spent = new Set<number>();
  resources: Resources;
  private zones: Zone[];
  constructor(rows: any[]) {
    this.resources = new Resources(rows);
    this.zones = rows.filter((o) => o.trigger).sort((a, b) => a.id - b.id);
    for (const z of this.zones)
      if (
        z.parent ||
        z.role === "Player" ||
        !["Cube", "Sphere", "Floor", "Model"].includes(z.kind)
      )
        throw Error("A gameplay trigger needs a non-player root mesh");
  }
  step(player?: { p: number[] }, dt = 0) {
    if (this.resources.begin(dt)) return "lose";
    if (!player || !this.zones.length) return;
    let outcome: Rule["finish"];
    // Read flags from the start of the tick. Coincident triggers therefore
    // cannot satisfy each other's requirements depending on scene/file order.
    const add: string[] = [];
    for (const z of this.zones) {
      if (this.spent.has(z.id)) continue;
      const t = z.trigger;
      const before = this.inside.has(z.id);
      const dx = z.p[0] - player.p[0],
        dy = z.p[1] - player.p[1],
        dz = z.p[2] - player.p[2];
      const now = dx * dx + dy * dy + dz * dz <= t.radius * t.radius;
      if (now === before) continue;
      if (now) this.inside.add(z.id);
      else this.inside.delete(z.id);
      if (
        t.when !== (now ? "enter" : "leave") ||
        (t.require && !this.flags.has(t.require)) ||
        !this.resources.use(t.meter)
      )
        continue;
      this.resources.start(t.clock);
      if (t.once !== false) this.spent.add(z.id);
      if (t.set) add.push(t.set);
      if (t.message) this.objective = t.message;
      if (t.finish && outcome !== "lose") outcome = t.finish;
    }
    this.resources.finish();
    for (const flag of add) this.flags.add(flag);
    return outcome;
  }
}
