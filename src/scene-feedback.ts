import * as T from "three";
// One fixed-size GPU batch per scene, allocated only when a configured event fires.
const capacity = 120;
const colors = {
  sparks: [1, 0.62, 0.18],
  dust: [0.69, 0.55, 0.42],
  petals: [0.52, 0.88, 0.68],
};
const notes = {
  chime: [740, 1110, 0.14, "sine"],
  bell: [554, 830, 0.3, "sine"],
  thump: [180, 70, 0.15, "triangle"],
} as const;
export class SceneFeedback {
  private ctx?: AudioContext;
  private voices = new Set<OscillatorNode>();
  private silent = false;
  private seen = new Set<number>();
  private outcome = "";
  private batch?: T.Points;
  private loc = new Float32Array(capacity * 3);
  private col = new Float32Array(capacity * 3);
  private slots: { p: number[]; v: number[]; life: number; c: number[] }[] = [];
  constructor(private world: T.Object3D) {}
  // Browser audio must be unlocked by an actual user gesture, never on project open.
  unlock() {
    try {
      if (!this.ctx && typeof AudioContext !== "undefined")
        this.ctx = new AudioContext();
      if (this.ctx?.state === "suspended")
        void this.ctx.resume().catch(() => {});
    } catch {}
  }
  mute(value: boolean) {
    this.silent = value;
    if (value) this.stopVoices();
  }
  private stopVoices() {
    for (const v of this.voices) {
      try {
        v.stop();
      } catch {}
    }
    this.voices.clear();
  }
  reset(stopSound = true) {
    this.seen.clear();
    this.outcome = "";
    this.slots.length = 0;
    this.batch?.geometry.setDrawRange(0, 0);
    if (this.batch) this.batch.visible = false;
    if (stopSound) this.stopVoices();
  }
  close() {
    this.reset();
    if (this.batch) {
      this.batch.removeFromParent();
      this.batch.geometry.dispose();
      this.batch.material.dispose();
    }
    void this.ctx?.close().catch(() => {});
  }
  private beep(key: string, volume: number) {
    const c = this.ctx,
      n = notes[key];
    if (
      !n ||
      this.silent ||
      !volume ||
      c?.state !== "running" ||
      this.voices.size >= 8
    )
      return;
    const osc = c.createOscillator(),
      gain = c.createGain(),
      now = c.currentTime,
      end = now + n[2];
    osc.type = n[3];
    osc.frequency.setValueAtTime(n[0], now);
    osc.frequency.exponentialRampToValueAtTime(n[1], end);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.00011, volume * 0.15),
      now + 0.008,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain);
    gain.connect(c.destination);
    this.voices.add(osc);
    osc.onended = () => {
      this.voices.delete(osc);
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(end + 0.01);
  }
  private particles(origin: number[], key: string, id: number) {
    const color = colors[key];
    if (!color || this.slots.length >= capacity) return;
    if (!this.batch) {
      const geometry = new T.BufferGeometry();
      geometry.setAttribute(
        "position",
        new T.BufferAttribute(this.loc, 3).setUsage(T.DynamicDrawUsage),
      );
      geometry.setAttribute(
        "color",
        new T.BufferAttribute(this.col, 3).setUsage(T.DynamicDrawUsage),
      );
      const mat = new T.PointsMaterial({
        size: 0.095,
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
      });
      this.batch = new T.Points(geometry, mat);
      this.batch.frustumCulled = false;
      this.world.add(this.batch);
    }
    const count = Math.min(
      key === "dust" ? 14 : key === "petals" ? 12 : 18,
      capacity - this.slots.length,
    );
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996 + id * 0.43,
        t = (i + 1) / count,
        speed = key === "sparks" ? 1.5 : key === "dust" ? 0.64 : 0.84;
      this.slots.push({
        p: origin.slice(),
        v: [
          Math.cos(a) * speed * Math.sqrt(t),
          0.66 + speed * (1 - t),
          Math.sin(a) * speed * Math.sqrt(t),
        ],
        life: 0.42 + t * (key === "petals" ? 0.64 : 0.29),
        c: color,
      });
    }
  }
  /** Object position comes from the current confirmed scene. No heuristic collision prediction. */
  sample(rows: any[], hidden: Set<number>, result: string) {
    let issued = 0;
    for (const o of rows) {
      const f = o.feedback;
      if (!f) continue;
      let fired = false;
      if (
        f.event === "collect" &&
        o.role === "Pickup" &&
        hidden.has(o.id) &&
        !this.seen.has(o.id)
      ) {
        fired = true;
        this.seen.add(o.id);
      }
      if (
        this.outcome !== result &&
        ((f.event === "win" && result === "You win") ||
          (f.event === "lose" && result === "Game over"))
      )
        fired = true;
      if (fired && ++issued <= 8) {
        this.particles(o.p, f.particles, o.id);
        this.beep(f.sound, f.volume);
      }
    }
    this.outcome = result;
  }
  step(dt: number) {
    if (!this.batch || !this.slots.length) return;
    dt = Math.max(0, Math.min(0.1, dt));
    let n = 0;
    for (const s of this.slots) {
      s.life -= dt;
      if (s.life <= 0) continue;
      this.slots[n] = s;
      s.v[1] -= dt * 2.15;
      for (let j = 0; j < 3; j++) {
        s.p[j] += dt * s.v[j];
        this.loc[3 * n + j] = s.p[j];
        this.col[3 * n + j] = s.c[j] * Math.min(1, s.life * 7);
      }
      ++n;
    }
    this.slots.length = n;
    this.batch.geometry.setDrawRange(0, n);
    this.batch.visible = n > 0;
    if (n) {
      this.batch.geometry.attributes.position.needsUpdate = true;
      this.batch.geometry.attributes.color.needsUpdate = true;
    }
  }
}
