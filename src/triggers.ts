import { type Meter, type Clock } from "./components";
import { GameplayRules, outcomeOf, type Rule as RuntimeRule } from "./gameplay-rules";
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
  get flags() { return this.rules.flags; }
  get objective() { return this.rules.objective; }
  get resources() { return this.rules.resources; }
  private inside = new Set<number>();
  private spent = new Set<number>();
  private zones: Zone[];
  private compiled = new Map<number, RuntimeRule>();
  constructor(rows: any[], readonly rules = new GameplayRules(rows,{result:"",hidden:new Set()})) {
    this.zones = rows.filter((o) => o.trigger).sort((a, b) => a.id - b.id);
    for (const z of this.zones) {
      if (
        z.parent ||
        z.role === "Player" ||
        !["Cube", "Sphere", "Floor", "Model"].includes(z.kind)
      )
        throw Error("A gameplay trigger needs a non-player root mesh");
      const t = z.trigger, effects: RuntimeRule["effects"] = [];
      if (t.clock) effects.push({op:"clock",value:t.clock});
      if (t.set) effects.push({op:"flag",value:t.set});
      if (t.message) effects.push({op:"objective",value:t.message});
      if (t.finish) effects.push({op:"finish",value:t.finish});
      this.compiled.set(z.id,{on:t.when,require:t.require,meter:t.meter,effects});
    }
  }
  step(player?: { p: number[] }, dt = 0) {
    if (this.rules.beginZones(dt)) return "lose";
    if (!player || !this.zones.length) return;
    let outcome: Rule["finish"];
    // Read flags from the start of the tick. Coincident triggers therefore
    // cannot satisfy each other's requirements depending on scene/file order.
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
      const receipt = this.rules.dispatch(now ? "enter" : "leave", z.id, this.compiled.get(z.id)!);
      if (!receipt.ok) continue;
      if (t.once !== false) this.spent.add(z.id);
      outcome = outcomeOf(outcome,receipt.outcome);
    }
    this.rules.commitZones();
    return outcome;
  }
}
