import { props } from "./props";
import { vault } from "./vault";
import { z } from "zod";
const v = z.array(z.number().min(-100000).max(100000)).length(3).optional();
const tr = { ...props, p: v, r: v, s: v };
const id = z.number().int().positive();
const action = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("create"),
    kind: z.enum([
      "Floor",
      "Cube",
      "Sphere",
      "Light",
      "Camera",
      "Model",
      "Group",
    ]),
    ...tr,
  }),
  z.object({ op: z.literal("set"), id, ...tr }),
  z.object({ op: z.literal("delete"), id }),
  ...["play", "stop"].map((op) => z.object({ op: z.literal(op) })),
]);
const plan = z.object({
  message: z.string().max(4000),
  actions: z.array(action).max(25),
});
const instructions =
  'You are the Tersivo scene agent. Reply in the user language. Return only JSON {"message":"brief explanation","actions":[]} with up to 25 actions. Actions: {"op":"create","kind":"Cube","p":[0,0.5,0],"r":[0,0,0],"s":[1,1,1]}, {"op":"set","id":2,"p":[1,2,3]}, {"op":"delete","id":2}, {"op":"play"} or {"op":"stop"}. Kinds Floor Cube Sphere Light Camera Group Model. Model requires asset UUID from scene.assets. Optional create/set fields: name, parent (id or null, local transform), color (#rrggbb), texture (texture UUID or null), roughness and metalness 0..1, light Directional/Point/Ambient, intensity 0..1000, body Off/Static/Dynamic (root meshes only), mass 0.01..10000, bounce 0..1. Floor is static. Cubes with body Off spin during play. Y up. p r s optional XYZ position, degrees YXZ, scale. Use existing IDs only. Stop before editing when playing. Do not claim execution. Questions may have empty actions.';
export function endpoint(raw) {
  const u = new URL(raw);
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    !(
      u.protocol === "https:" ||
      (u.protocol === "http:" &&
        ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname))
    )
  )
    throw Error(
      "Use HTTPS or local HTTP without embedded credentials or query",
    );
  return u.href;
}
export async function agent({ url, model, format, prompt }, scene) {
  url = endpoint(url);
  const key = vault(url);
  if (!model.trim() || !prompt.trim()) throw Error("Enter a model and request");
  const headers = { "Content-Type": "application/json" };
  const text = JSON.stringify({ scene, request: prompt });
  const messages = [{ role: "user", content: text }];
  const claude = format === "Anthropic";
  if (key)
    headers[claude ? "x-api-key" : "Authorization"] = claude
      ? key
      : "Bearer " + key;
  if (claude) headers["anthropic-version"] = "2023-06-01";
  const body = claude
    ? { model, system: instructions, max_tokens: 4096, messages }
    : format === "Responses"
      ? { model, instructions, input: text, store: false }
      : {
          model,
          messages: [{ role: "system", content: instructions }, ...messages],
        };
  const res = await fetch(url, {
    headers,
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(90000),
    body: JSON.stringify(body),
  });
  if (!res.ok)
    throw Error(
      "Provider HTTP " + res.status + " — check endpoint, model, key and quota",
    );
  try {
    const result = await res.json();
    const raw = claude
      ? result.content.find((c) => c.type === "text").text
      : format === "Responses"
        ? result.output.find((c) => c.type === "message").content[0].text
        : result.choices[0].message.content;
    return plan.parse(
      JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)),
    );
  } catch {
    throw Error("Model returned an invalid scene plan. Try a simpler request.");
  }
}
