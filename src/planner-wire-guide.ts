import { z } from "zod";
import { sceneEdits, sceneKind } from "./scene-contract";
import { props, trigger } from "./props";
import { inputStep, playExpectation } from "./playtest-spec";

// Compact documentation from the production input validators. This describes
// nesting, types and optionality, not a second implementation of validation.
function notation(node: any): string {
  if (node.const !== undefined) return JSON.stringify(node.const);
  if (Array.isArray(node.enum)) return node.enum.map(v=>JSON.stringify(v)).join("|");
  const alternatives = node.anyOf ?? node.oneOf;
  if (alternatives) return alternatives.map(notation).join(" OR ");
  if (node.type === "object") {
    const required = new Set(node.required ?? []);
    return "{" + Object.entries(node.properties ?? {}).map(([k,v]) =>
      k + (required.has(k)?"":"?") + ":" + notation(v)
    ).join(",") + "}";
  }
  if (node.type === "array")
    return node.prefixItems ? "[" + node.prefixItems.map(notation).join(",") + "]" :
      "[" + notation(node.items ?? {}) + ",...]";
  if (node.type === "number" || node.type === "integer") {
    const type = node.type === "integer" ? "int" : "num";
    const lo = node.minimum, hi = node.maximum;
    return lo!==undefined && hi!==undefined && Math.max(Math.abs(lo),Math.abs(hi))<10000
      ? (node.type==="integer"?"int":"")+lo+".."+hi : type;
  }
  return node.type === "string" ? "str" :
    node.type === "boolean" ? "bool" : node.type === "null" ? "null" : "value";
}
export const wireShape = (s: z.ZodType) => notation(
  z.toJSONSchema(s, {io:"input",unrepresentable:"any",reused:"inline"})
);
const commonFields = Object.keys(sceneEdits.inputs.set.shape).filter(k=>k!=="id");
export const actionWire = [
  'Action: {"op":"set","id":<ID>,...properties} OR {"op":"create","kind":<kind>,...properties}. No kind on set.',
  'Kinds: '+sceneKind.options.join("|")+'. Allowed properties: '+commonFields.join(",")+'.',
  'p/r/s: local XYZ position/Euler degrees/scale. role:'+props.role.unwrap().options.join("|")+'; body:'+props.body.unwrap().options.join("|")+'.',
].join(" ");
// Schema-validated component syntax, not a ready-made level to copy.
export const triggerExamples = [
  trigger.parse({when:"enter",radius:1,set:"ready"}),
  trigger.parse({when:"enter",radius:1,require:"ready",finish:"win"}),
];
export const triggerWire = [
  "Root mesh trigger:"+wireShape(trigger)+". ? means optional (not literal JSON). Fields INSIDE trigger, not siblings/aliases; needs effect. Omit unused; null only removes.",
  ...triggerExamples.map(value=>JSON.stringify({trigger:value})),
  "Match set/require ASCII flags. Static root door:"+wireShape(props.door.unwrap().unwrap())+".",
].join(" ");
const idleExample = {keys:[],frames:1};
inputStep.parse(idleExample);
export const playbackWire = [
  "Step: "+wireShape(inputStep.options[0].omit({expect:true}))+" OR "+wireShape(inputStep.options[1].omit({expect:true}))+"; step.expect optional.",
  "Idle is "+JSON.stringify(idleExample)+" (never just frames).",
  "Expect:"+wireShape(playExpectation)+". objectAt/timeline use id OR unique exact name (created objects by name); objectAt = visible origin, default local. playerAt/moveTo require Player, not marker. Contact ends at touch, not center: keys + result/score; no precise endpoint/post-terminal input.",
].join(" ");
