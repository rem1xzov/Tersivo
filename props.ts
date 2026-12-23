import { z } from "zod";
const unit = z.number().min(0).max(1);
const flag = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/);
export const trigger = z
  .object({
    when: z.enum(["enter", "leave"]),
    radius: z.number().min(0.1).max(100),
    require: flag.optional(),
    set: flag.optional(),
    message: z.string().trim().min(1).max(120).optional(),
    finish: z.enum(["win", "lose"]).optional(),
    once: z.boolean().optional(),
  })
  .strict()
  .refine((t) => Boolean(t.set || t.message || t.finish), {
    message: "Give the trigger a flag, objective, or outcome",
  });
export const props = {
  trigger: trigger.nullable().optional(),
  role: z.enum(["None", "Player", "Pickup", "Hazard"]).optional(),
  speed: z.number().min(0.1).max(25).optional(),
  script: z.string().max(8000).optional(),
  name: z.string().trim().max(64).optional(),
  parent: z.number().int().positive().nullable().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  roughness: unit.optional(),
  metalness: unit.optional(),
  intensity: z.number().min(0).max(1000).optional(),
  light: z.enum(["Directional", "Point", "Ambient"]).optional(),
  body: z.enum(["Off", "Static", "Dynamic"]).optional(),
  mass: z.number().min(0.01).max(10000).optional(),
  bounce: unit.optional(),
  texture: z.string().uuid().nullable().optional(),
  asset: z.string().uuid().optional(),
};
