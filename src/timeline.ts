// Timeline is data, never evaluated code. The same sampler drives scene objects,
// UI widgets, the scrubber and headless checks; adapters own property access.
import { z } from "zod";
import { playInputKeys } from "./character3d";
export const sceneChannels = [
  "p.x",
  "p.y",
  "p.z",
  "r.x",
  "r.y",
  "r.z",
  "s.x",
  "s.y",
  "s.z",
] as const;
export const uiChannels = ["ui.opacity", "ui.x", "ui.y", "ui.scale"] as const;
const channels = [...sceneChannels, ...uiChannels] as const;
export type Channel = (typeof channels)[number];
const word = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/);
export const guardSchema = z.discriminatedUnion("on", [
  z.object({ on: z.literal("end") }).strict(),
  z.object({ on: z.literal("flag"), flag: word }).strict(),
  z.object({ on: z.literal("held"), key: z.enum(playInputKeys) }).strict(),
  z.object({ on: z.literal("released"), key: z.enum(playInputKeys) }).strict(),
]);
const key = z.tuple([
  z.number().min(0).max(120),
  z.number().min(-100000).max(100000),
]);
const track = z
  .object({
    property: z.enum(channels),
    interpolation: z.enum(["step", "linear", "smooth"]),
    keys: z.array(key).min(1).max(48),
  })
  .strict();
const state = z
  .object({
    name: word,
    duration: z.number().min(0.01).max(120),
    loop: z.boolean(),
    tracks: z.array(track).min(1).max(12),
  })
  .strict();
const graph = z
  .object({
    initial: word,
    states: z.array(state).min(1).max(12),
    transitions: z
      .array(
        z
          .object({
            from: word,
            to: word,
            when: guardSchema,
            blend: z.number().min(0).max(10),
          })
          .strict(),
      )
      .max(24),
  })
  .strict();
export type Timeline = z.infer<typeof graph>;
export type Track = Timeline["states"][number]["tracks"][number];
export type Guard = z.infer<typeof guardSchema>;
export const limitsFor = (p: Channel): [number, number] =>
  p.startsWith("s.") || p === "ui.scale"
    ? [0.01, 1000]
    : p === "ui.opacity"
      ? [0, 1]
      : [-100000, 100000];
function schema(allowed: readonly Channel[]) {
  return graph.superRefine((g, ctx) => {
    function err(message: string) {
      ctx.addIssue({ code: "custom", message });
    }
    const names = new Set(g.states.map((s) => s.name));
    let count = 0;
    if (names.size !== g.states.length || !names.has(g.initial))
      err("Invalid timeline state name or initial state.");
    const guards = new Set<string>();
    for (const e of g.transitions) {
      const k = e.from + ":" + JSON.stringify(e.when);
      if (
        !names.has(e.from) ||
        !names.has(e.to) ||
        e.from === e.to ||
        guards.has(k)
      )
        err("Invalid or duplicate timeline transition.");
      guards.add(k);
    }
    for (const s of g.states) {
      if (new Set(s.tracks.map((t) => t.property)).size !== s.tracks.length)
        err("Duplicate timeline property.");
      for (const t of s.tracks) {
        if (!allowed.includes(t.property))
          err("Unsupported timeline property.");
        const [lo, hi] = limitsFor(t.property);
        count += t.keys.length;
        if (
          t.keys.some(
            ([at, v], i) =>
              at > s.duration ||
              v < lo ||
              v > hi ||
              (i > 0 && at <= t.keys[i - 1][0]),
          )
        )
          err("Invalid timeline key time or value.");
      }
    }
    if (count > 256) err("Timeline key budget exceeded.");
  });
}
export const sceneTimeline = schema(sceneChannels),
  uiTimeline = schema(uiChannels);
export const defaultTimeline = (
  property: Channel = "r.y",
  start = 0,
  end = 90,
): Timeline => ({
  initial: "Idle",
  states: [
    {
      name: "Idle",
      duration: 1,
      loop: false,
      tracks: [
        {
          property,
          interpolation: "smooth",
          keys: [
            [0, start],
            [1, end],
          ],
        },
      ],
    },
  ],
  transitions: [],
});
export const canAnimate = (o: any) =>
  !o.terrain &&
  !o.tilemap2d &&
  !o.camera2d &&
  !o.door &&
  !o.script &&
  !o.spin &&
  !o.rpg &&
  (!o.body || o.body === "Off") &&
  !(o.kind === "Floor" && !o.body) &&
  (!o.role || o.role === "None");
export function validateTimeline(o: any) {
  if (o.timeline && !canAnimate(o))
    throw Error(
      "Timeline needs an object without a competing controller or physics.",
    );
}
export const timelineSummary = (g: Timeline) => ({
  initial: g.initial,
  states: g.states.map((s) => s.name),
  properties: [
    ...new Set(g.states.flatMap((s) => s.tracks.map((t) => t.property))),
  ],
  transitions: g.transitions.length,
});
// Exact opt-in structural read for agents. The default scene page does not
// expand keys. Assemble a full graph by reading its states and tracks against
// the same scene revision; preserve order and unrelated channels on replacement.
export const timelineQuery = z
  .object({
    id: z.number().int().positive(),
    state: word.optional(),
    property: z.enum(sceneChannels).optional(),
  })
  .strict()
  .refine(
    (q) => !q.property || !!q.state,
    "Timeline property read requires a state.",
  );
export function readTimeline(
  g: Timeline | null | undefined,
  q: z.infer<typeof timelineQuery>,
) {
  if (!g) throw Error("Object has no timeline.");
  if (!q.state)
    return {
      id: q.id,
      initial: g.initial,
      states: g.states.map((s) => s.name),
      transitions: g.transitions,
    };
  const s = g.states.find((s) => s.name === q.state);
  if (!s) throw Error("Unknown timeline state.");
  if (!q.property)
    return {
      id: q.id,
      state: s.name,
      duration: s.duration,
      loop: s.loop,
      tracks: s.tracks.map((t) => t.property),
    };
  const tr = s.tracks.find((t) => t.property === q.property);
  if (!tr) throw Error("Unknown timeline track.");
  return { id: q.id, state: s.name, track: tr };
}
export function sampleTrack(track: Track, t: number) {
  const k = track.keys;
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    const [at, v] = k[i];
    if (at === t) return v;
    if (at < t) continue;
    const [prev, a] = k[i - 1];
    let w = (t - prev) / (at - prev);
    if (track.interpolation === "step") w = 0;
    else if (track.interpolation === "smooth") w = w * w * (3 - 2 * w);
    return a + (v - a) * w;
  }
  return k[k.length - 1][1];
}
export type Pose = Partial<Record<Channel, number>>;
export function readSceneChannel(o: any, p: Channel): number {
  return o[p[0]]["xyz".indexOf(p[2])];
}
export function writeScenePose(o: any, pose: Pose) {
  for (const [p, v] of Object.entries(pose)) o[p[0]]["xyz".indexOf(p[2])] = v;
}
export class TimelinePlayer {
  private states: Map<string, Timeline["states"][number]>;
  private base: Pose = {};
  pose: Pose = {};
  name: string;
  time = 0;
  private source: Pose | null = null;
  private elapsedBlend = 0;
  private blendDuration = 0;
  constructor(
    private g: Timeline,
    read: (p: Channel) => number,
  ) {
    this.states = new Map(g.states.map((s) => [s.name, s]));
    this.name = g.initial;
    for (const s of g.states)
      for (const tr of s.tracks)
        if (this.base[tr.property] === undefined)
          this.base[tr.property] = read(tr.property);
    this.evaluate();
  }
  private evaluate() {
    const s = this.states.get(this.name)!;
    this.pose = { ...this.base };
    for (const tr of s.tracks)
      this.pose[tr.property] = sampleTrack(tr, this.time);
    if (this.source) {
      const w = Math.min(1, this.elapsedBlend / this.blendDuration);
      for (const k of Object.keys(this.pose) as Channel[])
        this.pose[k] = this.source[k]! + (this.pose[k]! - this.source[k]!) * w;
      if (w >= 1) this.source = null;
    }
  }
  step(dt: number, keys: ReadonlySet<string>, flags: ReadonlySet<string>) {
    const s = this.states.get(this.name)!;
    const next = this.time + dt;
    const finished = next + 1e-9 >= s.duration;
    const edge = this.g.transitions.find(
      (e) =>
        e.from === this.name &&
        (e.when.on === "end"
          ? finished
          : e.when.on === "flag"
            ? flags.has(e.when.flag)
            : e.when.on === "held"
              ? keys.has(e.when.key)
              : !keys.has(e.when.key)),
    );
    // Blend an end-triggered transition from its final frame, not the next loop.
    this.time =
      s.loop && !(edge?.when.on === "end")
        ? finished
          ? Math.max(
              0,
              next -
                s.duration *
                  Math.max(1, Math.floor((next + 1e-9) / s.duration)),
            )
          : next
        : Math.min(next, s.duration);
    this.elapsedBlend += dt;
    this.evaluate();
    if (edge) {
      this.source = edge.blend ? { ...this.pose } : null;
      this.elapsedBlend = 0;
      this.blendDuration = edge.blend;
      this.time = 0;
      this.name = edge.to;
      this.evaluate();
    }
    return this.pose;
  }
}
