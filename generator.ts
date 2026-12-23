import { z } from "zod";
export const designer = `You design small playable 3D collection games. Return ONLY one valid JSON object, no Markdown. Design a level matching the player's request. The engine provides a square platform, a WASD-controlled cube, pickups, and danger zones. Collect all pickups to win. Use these exact keys and types:
{"message":"Briefly describe your design and the win condition in the same language as the user.","title":"Short name","layout":"ring","player":"#73dfc5","prize":"#ffba3d","floor":"#445061","count":5,"hazards":2,"speed":4}
Choose layout ring, zigzag or cross. Colors must be six-digit hex with #. count 2 to 8, hazards 0 to 4, speed 2 to 7. Reply in JSON.`;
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
export function generate(value) {
  const d = level.parse(value);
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
