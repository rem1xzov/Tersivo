import { props2d } from "./plane2d";
import { z } from "zod";
const unit = z.number().min(0).max(1);
const flag = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/);
const label = z.string().trim().min(1).max(32);
const meter = z
  .object({
    key: flag,
    label: label.optional(),
    add: z.number().int().min(-999).max(999).optional(),
    min: z.number().int().min(0).max(9999).optional(),
  })
  .strict()
  .refine((m) => Boolean(m.add || m.min), {
    message: "A counter needs a change or minimum",
  });
const clock = z
  .object({ seconds: z.number().int().min(1).max(3600), label })
  .strict();
export const trigger = z
  .object({
    when: z.enum(["enter", "leave"]),
    radius: z.number().min(0.1).max(100),
    require: flag.optional(),
    set: flag.optional(),
    message: z.string().trim().min(1).max(120).optional(),
    finish: z.enum(["win", "lose"]).optional(),
    once: z.boolean().optional(),
    meter: meter.optional(),
    clock: clock.optional(),
  })
  .strict()
  .refine(
    (t) => Boolean(t.set || t.message || t.finish || t.meter?.add || t.clock),
    {
      message:
        "Give the trigger an effect: a flag, objective, outcome, counter change or timer",
    },
  );
export const props = {
  ...props2d,
  trigger: trigger.nullable().optional(),
  door: z.object({ flag }).strict().nullable().optional(),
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
