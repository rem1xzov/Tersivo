import {entityTag} from "./entity-tags";
import { sceneChannels } from "./timeline";
import { z } from "zod";
import { playInputKeys } from "./character3d";
import { sceneVec3 } from "./scene-values";

// Input allowlist used by live and simulated play.
export const playKeys = z
  .array(z.enum(playInputKeys))
  .max(playInputKeys.length);
const location = z
  .object({
    p: sceneVec3,
    tolerance: z.number().min(0.001).max(2),
  })
  .strict();
const identifier = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/);
const hp = z
  .object({
    min: z.number().int().min(0).max(10000).optional(),
    max: z.number().int().min(0).max(10000).optional(),
  })
  .strict()
  .refine(
    (v) =>
      (v.min !== undefined || v.max !== undefined) &&
      (v.min ?? 0) <= (v.max ?? 10000),
    "Supply a valid inclusive range",
  );
export const extraExpectations = {
  tagCount:z.object({tag:entityTag,count:z.number().int().min(0).max(2000)}).strict().optional(),
  timeline: z.object({id:z.number().int().positive().optional(),name:z.string().min(1).max(64).optional(),state:identifier,property:z.enum(sceneChannels).optional(),value:z.number().finite().optional(),tolerance:z.number().min(0).max(2).optional()}).strict()
    .refine(q=>(q.id===undefined)!==(q.name===undefined) && ((q.property!==undefined)===(q.value!==undefined)) && (!Object.hasOwn(q,"tolerance")||q.property!==undefined),"Choose one timeline target; value requires a property").optional(),
  playerAt: location.optional(),
  hp: hp.optional(),
  item: z
    .object({ key: identifier, min: z.number().int().min(1).max(9999) })
    .strict()
    .optional(),
  defeatedAtLeast: z.number().int().min(1).max(256).optional(),
  event: identifier.optional(),
  completedQuest: identifier.optional(),
  dialogue: z
    .object({
      id: z.number().int().positive(),
      index: z.number().int().min(0).max(7),
    })
    .strict()
    .optional(),
  // Resolve by existing id or by unique name for an object created in this proposal.
  objectAt: z
    .object({
      id: z.number().int().positive().optional(),
      name: z.string().min(1).max(64).optional(),
      space: z.enum(["local", "world"]).optional(), // Existing playtests use local space.
      p: z.tuple([z.number(), z.number(), z.number()]),
      tolerance: z.number().min(0.001).max(2),
    })
    .strict()
    .refine(
      (q) => (q.id === undefined) !== (q.name === undefined),
      "Choose id or a unique name",
    )
    .optional(),
};
export const hasExtraGoal = (e: any) =>
  e && Object.keys(extraExpectations).some((k) => e[k] !== undefined);

// One assertion vocabulary for both a final outcome and ordered in-session checkpoints.
export const playExpectation = z
  .object({
    ...extraExpectations,
    result: z.enum(["running", "win", "lose"]).optional(),
    minScore: z.number().int().min(0).max(2000).optional(),
    flag: z.string().min(1).max(64).optional(),
    meter: z
      .object({ key: identifier, value: z.number().int().min(0).max(9999) })
      .strict()
      .optional(),
  })
  .strict();
export type PlayExpectation = z.infer<typeof playExpectation>;
const budget = {
  frames: z.number().int().min(1).max(240),
  expect: playExpectation
    .refine((e) => Object.keys(e).length > 0, "Empty checkpoint")
    .optional(),
};
export const inputStep = z.union([
  z.object({ ...budget, keys: playKeys }).strict(),
  z
    .object({
      ...budget,
      moveTo: location.extend({ run: z.boolean().optional() }),
    })
    .strict(),
]);
export type PlayStep = z.infer<typeof inputStep>;
// An idle with no checkpoints or level constraint is the only segment a
// terminal simulation may omit. Use the same rule for scene and campaign runs.
export function requiredInputStep(step: {
  keys?: readonly string[]; moveTo?: unknown; expect?: unknown; level?: string;
}) {
  return !!(step.keys?.length || step.moveTo || step.expect || step.level);
}
export function meaningfulGoal(e?: PlayExpectation) {
  return (
    !!e &&
    (e.result === "win" ||
      e.result === "lose" ||
      (e.minScore ?? 0) > 0 ||
      !!e.flag ||
      !!e.meter ||
      hasExtraGoal(e))
  );
}
