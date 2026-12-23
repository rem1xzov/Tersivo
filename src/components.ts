// Run-local state shared by the editor's Play mode, exports and headless tests.
export type Meter = { key: string; label?: string; add?: number; min?: number };
export type Clock = { seconds: number; label: string };
export function validateDoor(o: any) {
  if (
    o.door &&
    (o.parent ||
      (o.role && o.role !== "None") ||
      o.body !== "Static" ||
      !["Cube", "Sphere", "Model"].includes(o.kind))
  )
    throw Error("A door must be an unparented static mesh without a game role");
}
export function clockText(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
export class Resources {
  private meters = new Map<string, { label: string; value: number }>();
  private clock: { label: string; left: number } | null = null;
  private doors = new Map<string, number[]>();
  private available = new Map<string, number>();
  private pending = new Map<string, number>();
  constructor(rows: any[]) {
    for (const o of rows) {
      validateDoor(o);
      const m = o.trigger?.meter;
      if (m && !this.meters.has(m.key)) {
        if (this.meters.size >= 16)
          throw Error("At most 16 gameplay counters per scene");
        this.meters.set(m.key, { label: m.label || m.key, value: 0 });
      }
      if (o.door) {
        const ids = this.doors.get(o.door.flag) || [];
        ids.push(o.id);
        this.doors.set(o.door.flag, ids);
      }
    }
  }
  begin(dt: number) {
    // All zones see funds from before this step; accepted spends reserve funds
    // immediately, so overlapping charges can't use the same balance twice.
    this.available.clear();
    this.pending.clear();
    for (const [key, m] of this.meters) this.available.set(key, m.value);
    if (!this.clock) return false;
    this.clock.left = Math.max(0, this.clock.left - dt);
    if (this.clock.left < 1e-8) this.clock.left = 0;
    return this.clock.left === 0;
  }
  use(m?: Meter) {
    if (!m) return true;
    const available = this.available.get(m.key) ?? 0,
      delta = m.add ?? 0;
    if (available < (m.min ?? 0) || available + Math.min(0, delta) < 0)
      return false;
    if (delta < 0) this.available.set(m.key, available + delta);
    this.pending.set(m.key, (this.pending.get(m.key) || 0) + delta);
    return true;
  }
  start(c?: Clock) {
    if (c && !this.clock) this.clock = { label: c.label, left: c.seconds };
  }
  finish() {
    for (const [key, delta] of this.pending) {
      const m = this.meters.get(key)!;
      m.value = Math.min(9999, Math.max(0, m.value + delta));
    }
  }
  open(flags: Set<string>, remove: (id: number) => void) {
    // Check flag groups with still-closed doors only; each collider is removed once.
    for (const [flag, ids] of this.doors)
      if (flags.has(flag)) {
        for (const id of ids) remove(id);
        this.doors.delete(flag);
      }
  }
  status() {
    const meters = Object.fromEntries(
      [...this.meters].map(([key, m]) => [key, m.value]),
    );
    const clock = this.clock
      ? { label: this.clock.label, seconds: Math.ceil(this.clock.left) }
      : null;
    const readouts = [...this.meters.values()].map(
      (m) => m.label + ": " + m.value,
    );
    if (clock) readouts.push(clock.label + ": " + clockText(clock.seconds));
    return { meters, clock, readouts };
  }
}
