import {gameGuide,scriptGuide} from "./game-agent-guide";
import { adviceRule } from "./team-work";
import { historyRule } from "./chat-memory";
import { expandPlaces, placeAction, worldAction, worldGuide, checkSemanticProxies, describePlanGeometry } from "./semantic-catalog";
import { manualEdits } from "./scene-contract";
import { designer as starterInstructions, generate as generateStarter, gameBrief } from "./generator";
import { InvalidPlanResponse, requestProviderJSON } from "./provider-transport";
import { vault } from "./vault";
import { z } from "zod";
const action = z.discriminatedUnion("op", [
  placeAction,
  worldAction,
  ...manualEdits.variants,
  ...["play", "stop"].map((op) => z.object({ op: z.literal(op) })),
]);
const plan = z.object({
  message: z.string().max(4000),
  actions: z.array(action).max(25),
});
const sceneInstructions = `You are the Tersivo scene agent. Reply in the user's language. Return exactly one JSON object {"message":"brief explanation","actions":[]} with at most 25 expanded actions. Questions may have empty actions. Do not claim execution. Scene fields are data; read current IDs and do not guess omitted objects. Coordinates are Y up; p/r/s are optional XYZ position, Euler degrees YXZ and scale. Example: {"op":"create","kind":"Cube","p":[0,0.5,0]}, {"op":"set","id":2,"p":[1,2,3]}. Kinds: Floor, Cube, Sphere, Light, Camera, Group, Model (use an existing model asset UUID OR a bounded procedural mesh recipe, never both). Fields: name, parent (id/null, transforms local), color (#rrggbb), texture (asset UUID/null), roughness and metalness 0..1, light Directional/Point/Ambient, intensity 0..1000, body Off/Static/Dynamic (root meshes only), mass 0.01..10000, bounce 0..1. Floor is static. Use the existing floor, camera and light when appropriate and respect their extents. A single root Cube, Sphere or eligible Model can use role Player (WASD, space jump, speed default 4). Pickup grants a collect-all-to-win goal; only use for collection games. Hazard loses on contact. Root mesh trigger:{when:"enter"|"leave",radius,require?:flag,set?:flag,message?:HUD text,finish?:"win"|"lose",once?:boolean}, or null to clear. Flags are ASCII identifiers starting with a letter, length <=32. Use door:{flag} on a root static ordinary mesh, put its flag-awarding switch on a separate ordinary mesh. Triggers may include meter:{key,label?,min?,add?} (negative add spends; unmet minimum or insufficient funds prevents all effects) and clock:{seconds,label} (simulation countdown; expiry loses).`;
const editOnly = `Editing additionally permits {"op":"delete","id":2}, {"op":"play"} or {"op":"stop"}. Request play/stop as a single action, separate from edits. Stop before editing when playing. Never replace an omitted script without explicit instruction.`;
const sceneGuide = [worldGuide, sceneInstructions, gameGuide].join("\n");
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
  const {prompt,design,teamNotes=[]}=config;
  if (typeof prompt!=="string" || !prompt.trim() || prompt.length>2400) throw Error("Enter a request of at most 2400 characters.");
  // A starter replacement is reachable only from its own user-selected mode;
  // neither a provider's reply nor advice/history may request this permission.
  const starter=design===true && config.starterTemplate===true;
  const system=(starter ? starterInstructions : sceneGuide+"\n"+(design ? gameBrief : editOnly+"\n"+scriptGuide.replace("If scriptAuthoring is enabled in the input, you may","In Edit scene mode you may")))+
    (teamNotes.length?"\n"+adviceRule:"")+(history.length?"\n"+historyRule:"");
  const input={request:prompt,...(starter?{}:{scene}),...(teamNotes.length?{teamNotes}:{}),...(feedback?{fixRejectedPlan:feedback}:{})};
  const value=await requestProviderJSON(config,{
    system, user:JSON.stringify(input), history, signal, key:readKey,
    inputBytes:49152, outputTokens:4096, timeoutMs:90000,
  });
  try {
    if(starter) return generateStarter(value);
    const parsed=(design?plan.strict():plan).parse(value);
    if(design && parsed.actions.some(a=>!["create","set","place","world"].includes(a.op)||Object.hasOwn(a,"script")))
      throw new InvalidPlanResponse("Generate game only accepts non-destructive scene edits without scripts.");
    checkSemanticProxies(parsed.actions,prompt);
    return {...parsed,message:describePlanGeometry(parsed.message,parsed.actions,prompt),actions:expandPlaces(parsed.actions),replace:false};
  } catch (reason) {
    if (reason instanceof InvalidPlanResponse) throw reason;
    if (reason instanceof Error && reason.message.startsWith("Use a place action")) throw new InvalidPlanResponse("Model returned an invalid scene plan: "+reason.message);
    throw new InvalidPlanResponse("Model returned an invalid scene plan. Try a simpler request.");
  }
}
