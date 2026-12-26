// Local, volatile Play diagnostics. Only a user-started recording owns samplers.
// Game accepts the probe as a type-only dependency; standalone games never acquire one.
export type MemorySample = {
  rssBytes: number;
  heapUsedBytes: number;
  heapTotalBytes: number;
};
export type SystemMemorySample = { freeBytes: number; totalBytes: number };
export type FrameProbe = {
  now: () => number;
  physicsMs: number;
  scriptsMs: number;
  scripts: Map<number, number>;
};
export interface StepProbe {
  begin(): FrameProbe;
  end(frame: FrameProbe, elapsedMs: number): void;
}
const size = 180;
class Window<T> {
  private cursor = 0;
  private items: T[] = [];
  add(value: T) {
    this.items[this.cursor] = value;
    this.cursor = (this.cursor + 1) % size;
  }
  values() {
    return this.items;
  } // order is irrelevant to aggregates
}
const round = (n: number) => +n.toFixed(3);
function stats(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return {
    mean: round(values.reduce((a, b) => a + b, 0) / values.length),
    p95: round(sorted[Math.ceil(sorted.length * 0.95) - 1]),
    max: round(sorted.at(-1)!),
  };
}

export class RuntimeProfiler implements StepProbe {
  private owner: object | null = null;
  private game: object | null = null;
  private level: string | null = null;
  private sequence = 0;
  private recording = false;
  private frames = new Window<number>();
  private steps = new Window<{
    total: number;
    physics: number;
    scripts: number;
    perScript: Map<number, number>;
  }>();
  private memory: MemorySample | null = null;
  private systemMemory: SystemMemorySample | null = null;
  private memoryAt = -Infinity;
  constructor(
    private now: () => number,
    private readMemory: () => MemorySample,
    private readSystemMemory?: () => SystemMemorySample,
  ) {}
  private reset() {
    this.recording = false;
    this.owner = null;
    this.game = null;
    this.level = null;
    this.frames = new Window();
    this.steps = new Window();
    this.memory = null;
    this.systemMemory = null;
    this.memoryAt = -Infinity;
  }
  start(owner: object, game: object, level: string) {
    if (this.owner === owner && this.game === game && this.recording)
      return this.sequence;
    this.reset();
    this.owner = owner;
    this.game = game;
    this.level = level;
    this.sequence++;
    this.recording = true;
    this.sampleMemory(true);
    return this.sequence;
  }
  stop(owner: object, captureId: number) {
    if (!this.matches(owner, captureId)) return false;
    this.sampleMemory(true);
    this.recording = false;
    this.game = null;
    return true;
  }
  // Auto-freeze when Play stops or a campaign changes level. IDs cannot leak
  // across levels or a project swap. Never retain a disposed Game / old project.
  bind(owner: object, game: object | null) {
    if (!this.owner) return;
    if (this.owner !== owner) {
      this.reset();
      return;
    }
    if (this.recording && this.game !== game) this.stop(owner, this.sequence);
    return this.recording ? this : undefined;
  }
  private matches(owner: object, id: number) {
    return this.owner === owner && this.recording && this.sequence === id;
  }
  private sampleMemory(force = false) {
    const n = this.now();
    if (!force && n - this.memoryAt < 1000) return;
    this.memoryAt = n;
    try {
      const m = this.readMemory();
      this.memory = [m.rssBytes, m.heapUsedBytes, m.heapTotalBytes].every(
        (v) => Number.isSafeInteger(v) && v >= 0,
      )
        ? m
        : null;
    } catch {
      this.memory = null;
    }
    try {
      const sys = this.readSystemMemory?.();
      this.systemMemory =
        sys &&
        Number.isSafeInteger(sys.freeBytes) &&
        sys.freeBytes >= 0 &&
        Number.isSafeInteger(sys.totalBytes) &&
        sys.totalBytes >= sys.freeBytes
          ? sys
          : null;
    } catch {
      this.systemMemory = null;
    }
  }
  appendFrames(owner: object, id: number, intervals: unknown) {
    if (
      !this.matches(owner, id) ||
      !Array.isArray(intervals) ||
      intervals.length > size ||
      !intervals.every((v) => Number.isFinite(v) && v >= 0.001 && v <= 3600000)
    )
      return false;
    for (const n of intervals) this.frames.add(n);
    return true;
  }
  begin(): FrameProbe {
    return { now: this.now, physicsMs: 0, scriptsMs: 0, scripts: new Map() };
  }
  end(frame: FrameProbe, elapsedMs: number) {
    this.steps.add({
      total: elapsedMs,
      physics: frame.physicsMs,
      scripts: frame.scriptsMs,
      perScript: frame.scripts,
    });
  }
  read(owner: object) {
    if (this.owner !== owner || !this.owner) {
      // Prevent reopening the same file or returning to a replaced project from
      // reviving a stale capture. No memory/timer reads while off.
      if (this.owner !== null) this.reset();
      return { version: 1 as const, phase: "off" as const };
    }
    if (this.recording) this.sampleMemory();
    const frames = this.frames.values(),
      steps = this.steps.values();
    const totals = new Map<number, { sum: number; ticks: number }>();
    for (const step of steps)
      for (const [id, ms] of step.perScript) {
        const item = totals.get(id) ?? { sum: 0, ticks: 0 };
        item.sum += ms;
        item.ticks++;
        totals.set(id, item);
      }
    const hot = [...totals]
      .sort((a, b) => b[1].sum - a[1].sum)
      .slice(0, 3)
      .map(([id, v]) => ({ id, activeSteps: v.ticks, totalMs: round(v.sum) }));
    return {
      version: 1 as const,
      phase: this.recording ? ("recording" as const) : ("stopped" as const),
      captureId: this.sequence,
      windowLimit: size,
      levelId: this.level,
      viewport: {
        frames: frames.length,
        fps: frames.length
          ? round((1000 * frames.length) / frames.reduce((a, b) => a + b, 0))
          : null,
        frameMs: stats(frames),
      },
      simulation: {
        steps: steps.length,
        stepMs: stats(steps.map((x) => x.total)),
        physicsMs: stats(steps.map((x) => x.physics)),
        scriptsMs: stats(steps.map((x) => x.scripts)),
        topScripts: hot,
      },
      editorMainMemory: this.memory,
      systemMemory: this.systemMemory,
    };
  }
}
