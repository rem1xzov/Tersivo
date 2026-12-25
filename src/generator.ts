import { z } from "zod";
/** General game authoring shares the editor's declarative scene action contract, not its deletion or script permissions. */
export const gameBrief = `Generate a playable design from the user's brief in the EXISTING scene. Return only {message,actions}. Author real goals, interactions, placement and constraints appropriate to the brief; you are not limited to starter layouts. Use supported components and existing object IDs. Generate mode permits create, set, place and world only. Never delete or replace the scene, play/stop, or write scripts (including empty scripts). Prefer additive changes and do not repurpose unrelated authored objects. Use declarative gameplay components; if the request needs unavailable capabilities, explain what is missing instead of promising them. A collection goal is appropriate only when requested. Do not claim testing or execution.`;
/** Explicit legacy starter templates for users who choose to replace their scene on review. */
export const designer = `Design a small playable 3D game. Return ONE JSON object without Markdown. Write the message and objectives in the user's language. For ordinary collection games, collect every pickup to win. Use:
{"message":"Briefly describe your design and the win condition in the same language as the user.","title":"Short name","layout":"ring","player":"#73dfc5","prize":"#ffba3d","floor":"#445061","count":5,"hazards":2,"speed":4}
Choose layout ring, zigzag or cross. Colors must be six-digit hex with #. count 2 to 8, hazards 0 to 4, speed 2 to 7.
For a key and exit, ordered switches, a checkpoint run, or a relay, use a route instead:
{"layout":"route","message":"Find the key, then cross the gate.","title":"Keygate","player":"#73dfc5","floor":"#445061","speed":4,"checkpoints":[{"name":"Gold key","x":-2,"z":0,"color":"#ffba3d","objective":"Find the gold key."},{"name":"Blue gate","x":2,"z":0,"color":"#67abff","objective":"Reach the blue gate."}]}
List 2 to 6 checkpoints in the order the player must enter them. X/Z each -4..4. Keep each at least 1.6 units from every other checkpoint and 1 unit from the spawn at (0,0). The last checkpoint wins. Use only these two formats. Reply in JSON.`;
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const level = z.object({
  message: z.string().min(1).max(900),
  title: z.string().min(1).max(60),
  layout: z.enum(["ring", "zigzag", "cross"]),
  player: color,
  prize: color,
  floor: color,
  count: z.coerce.number().int().min(2).max(8),
  hazards: z.coerce.number().int().min(0).max(4),
  speed: z.coerce.number().min(2).max(7),
});
const point = z.object({
  name: z.string().trim().min(1).max(64),
  objective: z.string().trim().min(1).max(120),
  x: z.number().min(-4).max(4),
  z: z.number().min(-4).max(4),
  color,
});
const route = level
  .pick({ message: true, title: true, player: true, floor: true, speed: true })
  .extend({
    layout: z.literal("route"),
    checkpoints: z.array(point).min(2).max(6),
  })
  .superRefine((route, ctx) => {
    for (const [i, p] of route.checkpoints.entries()) {
      if (
        Math.hypot(p.x, p.z) < 1 ||
        route.checkpoints
          .slice(0, i)
          .some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 1.6)
      )
        ctx.addIssue({
          code: "custom",
          path: ["checkpoints", i],
          message: "Checkpoints must be clear of spawn and separated",
        });
    }
  });
export function generate(value) {
  const d = value?.layout === "route" ? route.parse(value) : level.parse(value);
  const actions = [];
  const add = (kind, p, props) =>
    actions.push({ op: "create", kind, p, ...props });
  add("Floor", [0, -0.12, 0], {
    s: [10, 0.24, 10],
    color: d.floor,
    name: d.title,
    body: "Static",
  });
  add("Camera", [0, 11, 7], { r: [-58, 0, 0] });
  add("Light", [4, 9, 3], { intensity: 3 });
  add("Cube", [0, 0.48, 0], {
    role: "Player",
    s: [0.86, 0.86, 0.86],
    color: d.player,
    speed: d.speed,
    roughness: 0.38,
    name: "Runner",
  });
  if (d.layout === "route") {
    const points = d.checkpoints;
    add("Cube", [0, 0.03, 0], {
      s: [1.2, 0.06, 1.2],
      color: d.player,
      name: "Start",
      trigger: { when: "enter", radius: 0.9, message: points[0].objective },
    });
    for (const [i, p] of points.entries()) {
      const last = i === points.length - 1;
      add(last ? "Cube" : "Sphere", [p.x, 0.5, p.z], {
        s: last ? [0.85, 1.15, 0.85] : [0.65, 0.65, 0.65],
        color: p.color,
        name: p.name,
        trigger: {
          when: "enter",
          radius: 0.76,
          ...(i > 0 ? { require: "checkpoint_" + i } : {}),
          ...(last
            ? { finish: "win", message: p.name }
            : {
                set: "checkpoint_" + (i + 1),
                message: points[i + 1].objective,
              }),
        },
      });
    }
    return { message: d.message, replace: true, actions };
  }
  for (let i = 0; i < d.count; i++) {
    const a = (i * Math.PI * 2) / d.count;
    const rad = i < 4 ? 2 : 4;
    const [x, z] =
      d.layout === "ring"
        ? [3.6 * Math.sin(a), 3.6 * Math.cos(a)]
        : d.layout === "cross"
          ? [
              rad * Math.sin((i * Math.PI) / 2),
              rad * Math.cos((i * Math.PI) / 2),
            ]
          : [-3.8 + (7.6 * i) / (d.count - 1), i % 2 ? 2.45 : -2.45];
    add("Sphere", [x, 0.6, z], {
      role: "Pickup",
      s: [0.72, 0.72, 0.72],
      color: d.prize,
      roughness: 0.25,
      name: "Orb " + (i + 1),
      script:
        "const phase: number = " +
        i +
        "; self.p[1] = 0.6 + Math.sin(phase + time * 2.5) * 0.14;",
    });
  }
  for (let i = 0; i < d.hazards; i++)
    add("Cube", [i % 2 ? 1.45 : -1.45, 0.42, i < 2 ? -1.25 : 1.25], {
      role: "Hazard",
      s: [0.82, 0.82, 0.82],
      color: "#ef4354",
      name: "Hazard " + (i + 1),
    });
  return { message: d.message, replace: true, actions };
}
