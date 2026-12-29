import { resolveLayout } from "./layout";
import { z } from "zod";
import { batchShape, editAction, playtestShape } from "./harness-schema";
import { meaningfulGoal } from "./playtest-spec";
import { checkSemanticProxies, describePlanGeometry, expandPlaces } from "./semantic-catalog";
import { LIMITS } from "./agent-limits";

// Stages partition exact proposed edits (including deterministic macro expansion).
// They do not grant an open-ended task/shell or authorize the model to invent new tests.
const rawAction = batchShape.actions.element.refine(
  (a) => a.op !== "delete" && (a.op !== "set" || Object.keys(a).length > 2),
  "Only constructive edits are allowed.",
);
const repairAction = editAction.refine(
  (a) => a.op !== "delete" && (a.op !== "set" || Object.keys(a).length > 2),
  "Only create/set edits are allowed.",
);
const message = z.string().trim().min(1).max(900);
const actions = z.array(rawAction).min(1).max(LIMITS.actions);
export const framesOf = (t) => t.steps.reduce((n, s) => n + s.frames, 0);
const observableGoal = (t) => meaningfulGoal(t.expect) ||
  t.steps.some((step) => "moveTo" in step || meaningfulGoal(step.expect));
const hasObservation = (t) => Object.keys(t.expect ?? {}).length > 0 ||
  t.steps.some((step) => "moveTo" in step || Object.keys(step.expect ?? {}).length > 0);
const validFrames = (t) => framesOf(t) <= LIMITS.frames;
const test = z.object(playtestShape).strict()
  .refine(validFrames, "At most 240 frames")
  .refine(observableGoal, "Test needs an observable gameplay goal.");

// Alternative outcomes (including an idle safety check) use fresh simulations.
const scenario = z.object({
  label:z.string().trim().min(1).max(72),
  ...playtestShape,
}).strict().refine(validFrames,"At most 240 frames")
  .refine(hasObservation,"Each scenario needs an observable assertion or waypoint.");
export const scenarioTests = z.array(scenario).min(2).max(3)
  .refine(tests=>new Set(tests.map(t=>t.label.toLowerCase())).size===tests.length,"Scenario labels must be unique.")
  .refine(tests=>tests.some(observableGoal),"At least one scenario needs an observable gameplay goal.");
// Keep the legacy single-test contract intact, including repair context.
export function finalSuites(plan) {
  return plan.tests?.map(({label,...test},index)=>({scenario:index+1,label,test})) ??
    [{test:plan.test}];
}

const stage = z
  .object({
    label: z.string().trim().min(1).max(72),
    actions,
    test: test.optional(),
  })
  .strict();
export const singleStagePlan = z.object({ message, actions, test }).strict();
const plan = z.union([
  singleStagePlan,
  z.object({message,actions,tests:scenarioTests}).strict(),
  z
    .object({ message, stages: z.array(stage).min(2).max(LIMITS.stages), test })
    .strict(),
  z.object({message,stages:z.array(stage).min(2).max(LIMITS.stages),tests:scenarioTests}).strict(),
]);
export const planShapes = plan.options.map(schema => Object.keys(schema.shape).join(",")).join(" OR ");
export const repair = z
  .object({
    message,
    actions: z.array(repairAction).min(1).max(LIMITS.actions),
  })
  .strict();
export function parseProposal(raw: any, request: string, rows = [], nextId?: number) {
  const p = plan.parse(raw),
    staged = "stages" in p ? p.stages : undefined,
    stages = (staged ?? [{ label: "Build", actions: p.actions }]).map((s, index) => ({
      ...s,
      actions: resolveLayout(() => {
        if (index) throw Error("Layout must be in the first proposal stage.");
        return rows;
      }, expandPlaces(s.actions), nextId).map((a) => repairAction.parse(a)),
    })),
    expanded = stages.flatMap((s) => s.actions),
    frames =
      finalSuites(p).reduce((n,s)=>n+framesOf(s.test),0) +
      stages.reduce((n, s) => n + (s.test ? framesOf(s.test) : 0), 0);
  if (expanded.length > LIMITS.actions)
    throw Error("Expanded edits exceed the run action budget.");
  if (frames > LIMITS.frames)
    throw Error("The combined checkpoint and final tests exceed 240 frames.");
  checkSemanticProxies(expanded, request);
  return {
    message: describePlanGeometry(p.message,expanded,request),
    actions: expanded,
    ...("tests" in p ? {tests:p.tests} : {test:p.test}),
    ...(staged ? { stages } : {}),
  };
}
