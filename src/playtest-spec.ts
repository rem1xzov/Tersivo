import { z } from "zod";

// The same bounded inputs are accepted by single-level and campaign tests.
export const playKeys = z
  .array(
    z.enum([
      "KeyW",
      "KeyA",
      "KeyS",
      "KeyD",
      "KeyE",
      "Space",
      "ShiftLeft",
      "ShiftRight",
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      "KeyV",
    ]),
  )
  .max(13);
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
  hp: hp.optional(),
  item: z
    .object({ key: identifier, min: z.number().int().min(1).max(9999) })
    .strict()
    .optional(),
  defeatedAtLeast: z.number().int().min(1).max(256).optional(),
  event: identifier.optional(),
  completedQuest: identifier.optional(),
  dialogue: z.object({id:z.number().int().positive(),index:z.number().int().min(0).max(7)}).strict().optional(),
  // Resolve by existing id or by unique name for an object created in this proposal.
  objectAt: z
    .object({
      id: z.number().int().positive().optional(),
      name: z.string().min(1).max(64).optional(),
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
