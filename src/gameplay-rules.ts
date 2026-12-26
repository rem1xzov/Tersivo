// Run-local rule interpreter. Only trusted, typed adapters construct rules;
// scripts still submit bounded packets and never receive this object.
import { Resources, type Clock, type Meter } from "./components";

type Outcome = "win" | "lose";
type RunEvent = "contact" | "enter" | "leave" | "quest" | "hit" | "command" | "end";
type Effect =
  | { op: "finish"; value: Outcome }
  | { op: "hide" | "collect" }
  | { op: "flag" | "objective"; value: string }
  | { op: "clock"; value: Clock }
  | { op: "damage" | "heal"; value: number }
  | { op: "record"; type: string; detail?: string };
type RunState = { result: string; hidden: Set<number>; score?: number };
export type Rule = {
  on: RunEvent;
  require?: string;
  meter?: Meter;
  exchange?: {key: string; delta: number}[];
  effects: Effect[];
};
export type Receipt = { ok: boolean; blockedKey?: string; outcome?: Outcome };
export const outcomeOf = (a: Outcome | undefined, b: Outcome | undefined) =>
  a === "lose" || b === "lose" ? "lose" : a ?? b;
export class GameplayRules {
  readonly flags = new Set<string>();
  private readonly pendingFlags = new Set<string>();
  readonly inventory = new Map<string, number>();
  readonly events: {seq:number;type:string;id:number;detail?:string}[] = [];
  private sequence = 0;
  objective = "";
  readonly resources: Resources;
  readonly maxHp: number;
  hp: number;
  constructor(rows: any[], private state: RunState, private readonly observeEvent?: (type:string) => void) {
    this.resources = new Resources(rows);
    this.maxHp = rows.find(o => o.role === "Player")?.rpg?.maxHp ?? 100;
    this.hp = this.maxHp;
  }
  record(type: string, id: number, detail?: string) {
    this.observeEvent?.(type);
    this.events.push({seq: ++this.sequence, type, id, ...(detail ? {detail} : {})});
    if (this.events.length > 32) this.events.shift();
  }
  beginZones(dt: number) {
    this.pendingFlags.clear();
    return this.resources.begin(dt);
  }
  commitZones() {
    this.resources.finish();
    for (const flag of this.pendingFlags) this.flags.add(flag);
    this.pendingFlags.clear();
  }
  dispatch(event: RunEvent, source: number, rule: Rule): Receipt {
    if (rule.on !== event || (rule.require && !this.flags.has(rule.require))) return {ok:false};
    // Validate the entire exchange before committing *any* effect, including
    // a trigger meter reservation: a full reward slot cannot consume a key.
    let next: Map<string,number> | undefined;
    if (rule.exchange?.length) {
      next = new Map(this.inventory);
      for (const {key,delta} of rule.exchange) {
        const n = (next.get(key) ?? 0) + delta;
        if (n < 0 || n > 9999 || (n > 0 && !next.has(key) && next.size >= 32))
          return {ok:false, blockedKey:key};
        if (n) next.set(key,n); else next.delete(key);
      }
    }
    if (!this.resources.use(rule.meter)) return {ok:false};
    if (next) {
      this.inventory.clear();
      for (const [k,v] of next) this.inventory.set(k,v);
    }
    let outcome: Outcome | undefined;
    const finish = (value: Outcome) => {
      outcome = outcomeOf(outcome,value);
      if (value === "lose") this.state.result = "Game over";
      else if (!this.state.result) this.state.result = "You win";
    };
    for (const e of rule.effects) switch (e.op) {
      case "finish": finish(e.value); break;
      case "hide": this.state.hidden.add(source); break;
      case "collect":
        if (!this.state.hidden.has(source)) {
          this.state.hidden.add(source);
          this.state.score = (this.state.score ?? 0) + 1;
        }
        break;
      case "clock": this.resources.start(e.value); break;
      case "flag": this.pendingFlags.add(e.value); break;
      case "objective": this.objective = e.value; break;
      case "record": this.record(e.type,source,e.detail); break;
      case "damage":
        this.hp = Math.max(0,this.hp-e.value);
        this.record("damage",source,String(e.value));
        if (!this.hp) finish("lose");
        break;
      case "heal":
        if (this.hp > 0) {
          this.hp = Math.min(this.maxHp,this.hp+e.value);
          this.record("heal",source,String(e.value));
        }
        break;
    }
    return {ok:true,outcome};
  }
}
export const contactRules = {
  Pickup: {on:"contact", effects:[{op:"collect"}]},
  Hazard: {on:"contact", effects:[{op:"finish",value:"lose"}]},
} as const satisfies Record<string,Rule>;
export const finishRule = (value: Outcome): Rule => ({on:"end",effects:[{op:"finish",value}]});

// The simulation and authoring checks must agree on first contact.
export function contactRadius(a,b) {
  return (Math.max(...a.s.map(Math.abs)) + Math.max(...b.s.map(Math.abs))) * 0.5;
}
