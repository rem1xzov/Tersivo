import {gameGuide,scriptGuide} from "./game-agent-guide";
import { adviceRule } from "./team-work";
import { historyRule } from "./chat-memory";
import { expandPlaces, placeAction, worldAction, worldGuide, checkSemanticProxies } from "./semantic-catalog";
import { designer, generate } from "./generator";
import { props } from "./props";
import { vault } from "./vault";
import { z } from "zod";
const v = z.array(z.number().min(-100000).max(100000)).length(3).optional();
const tr = { ...props, p: v, r: v, s: v };
const id = z.number().int().positive();
const action = z.discriminatedUnion("op", [
  placeAction,
  worldAction,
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
const editInstructions = worldGuide+"\n"+
  'You are the Tersivo scene agent. Reply in the user language. Return only JSON {"message":"brief explanation","actions":[]} with up to 25 actions. Actions: {"op":"create","kind":"Cube","p":[0,0.5,0],"r":[0,0,0],"s":[1,1,1]}, {"op":"set","id":2,"p":[1,2,3]}, {"op":"delete","id":2}, {"op":"play"} or {"op":"stop"}. Kinds Floor Cube Sphere Light Camera Group Model. Model requires asset UUID from scene.assets. Optional create/set fields: name, parent (id or null, local transform), color (#rrggbb), texture (texture UUID or null), roughness and metalness 0..1, light Directional/Point/Ambient, intensity 0..1000, body Off/Static/Dynamic (root meshes only), mass 0.01..10000, bounce 0..1. Floor is static. Cubes with body Off spin during play. Create playable games by assigning role Player to ONE root Cube or Sphere (WASD, space jump, speed default 4), Pickup to collectibles (all collected wins), Hazard to obstacles (contact loses). Name objects. Use existing floor and light. For games set Camera to p [0,9,7], r [-52,0,0]. Keep all objects inside the floor. Optional script is a TypeScript function body only, self.p/r/s are writable number arrays, dt and time seconds, keys string array. Only nonphysical objects permit scripts. No imports. Use role Pickup only for a collect-all-to-win game. Optional trigger on root meshes: {when: enter/leave, radius, require?:flag, set?:flag, message?:HUD text, finish?:win/lose, once?:boolean}. Use null to clear a trigger. Return the plan in edit mode; play or stop only as a separate single action. Y up. p r s optional XYZ position, degrees YXZ, scale. Flags are ASCII identifiers starting with a letter, length <=32. Scenes and asset lists can be partial: never guess missing IDs, never replace an omitted script without explicit instruction. Optional door:{flag} on a root static ordinary mesh opens visually and physically when the flag is set. Triggers may include meter:{key,label?,min?,add?} (negative add spends; unmet minimum or insufficient funds prevents all effects) and clock:{seconds,label} (simulation countdown, expiry loses). Place flag-awarding switches on separate ordinary meshes. Use existing IDs only. Stop before editing when playing. Do not claim execution. Questions may have empty actions.'+' '+gameGuide+' '+scriptGuide.replace('If scriptAuthoring is enabled in the input, you may','In Edit scene mode you may');
import {trustedEndpoint as endpoint} from "./profile-data";
export {endpoint};
export async function agent(
  config,
  scene,
  feedback?,
  history:any[]=[],
  signal?:AbortSignal,
  readKey: (url:string,id?:string)=>any=(url)=>vault(url),
) {
  let {url,model,format,prompt,design,teamNotes=[]}=config;
  url = endpoint(url);
  const key = readKey(url,config.profileId);
  if (!model.trim() || !prompt.trim()) throw Error("Enter a model and request");
  const headers = { "Content-Type": "application/json" };
  const instructions = (design ? designer : editInstructions) + (teamNotes.length?"\n"+adviceRule:"") + (history.length ? "\n"+historyRule : "");
  const input = {request:prompt,...(design?{}:{scene}),...(teamNotes.length?{teamNotes}:{})};
  const text = feedback
    ? JSON.stringify({ ...input, fixRejectedPlan: feedback })
    : design && !teamNotes.length
      ? prompt
      : JSON.stringify(input);
  const messages = [...history,{ role: "user", content: text }];
  const claude = format === "Anthropic";
  if (key)
    headers[claude ? "x-api-key" : "Authorization"] = claude
      ? key
      : "Bearer " + key;
  if (claude) headers["anthropic-version"] = "2023-06-01";
  const body = claude
    ? { model, system: instructions, max_tokens: 4096, messages }
    : format === "Responses"
      ? { model, instructions, input: history.length?messages:text, max_output_tokens:4096, store: false }
      : {
          model,
          [new URL(url).hostname==="api.openai.com"?"max_completion_tokens":"max_tokens"]:4096,
          messages: [{ role: "system", content: instructions }, ...messages],
        };
  const res = await fetch(url, {
    headers,
    method: "POST",
    redirect: "error",
    signal: signal?AbortSignal.any([signal,AbortSignal.timeout(90000)]):AbortSignal.timeout(90000),
    body: JSON.stringify(body),
  });
  if (!res.ok)
    throw Error(
      "Provider HTTP " + res.status + " — check endpoint, model, key and quota",
    );
  try {
    const chunks:Buffer[]=[];let bytes=0;
    for await(const part of res.body as any){if((bytes+=part.byteLength)>196608)throw Error("Provider response exceeds budget");chunks.push(Buffer.from(part));}
    const result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const raw = claude
      ? result.content.find((c) => c.type === "text").text
      : format === "Responses"
        ? result.output.find((c) => c.type === "message").content.find((c)=>c.type==="output_text").text
        : result.choices[0].message.content;
    const value = JSON.parse(
      raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1),
    );
    if(design)return generate(value);
    const parsed=plan.parse(value);checkSemanticProxies(parsed.actions,prompt);return {...parsed,actions:expandPlaces(parsed.actions)};
  } catch (reason) {
    if (reason instanceof Error && reason.message.startsWith("Use a place action")) throw Error("Model returned an invalid scene plan: "+reason.message);
    throw Error("Model returned an invalid scene plan. Try a simpler request.");
  }
}
