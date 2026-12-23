import { z } from "zod";
import { props } from "./props";
const kind = z.enum([
  "Floor",
  "Cube",
  "Sphere",
  "Light",
  "Camera",
  "Model",
  "Group",
]);
const id = z.number().int().positive();
const xyz = z.tuple([z.number(), z.number(), z.number()]);
const fields = {
  ...props,
  p: xyz.optional(),
  r: xyz.optional(),
  s: xyz.optional(),
};
export const editAction = z.discriminatedUnion("op", [
  z.object({ op: z.literal("create"), kind, ...fields }).strict(),
  z.object({ op: z.literal("set"), id, ...fields }).strict(),
  z.object({ op: z.literal("delete"), id }).strict(),
]);
export const queryShape = {
  name: z.string().max(64).optional(),
  kind: kind.optional(),
  role: props.role,
  ids: z.array(id).max(32).optional(),
  near: id.optional(),
  radius: z.number().min(0).max(1e6).optional(),
  offset: z.number().int().min(0).max(2000).optional(),
  limit: z.number().int().min(1).max(32).optional(),
};
export const batchShape = {
  revision: z.number().int().min(0),
  actions: z.array(editAction).min(1).max(25),
};
export const playtestShape = {
  steps: z
    .array(
      z
        .object({
          frames: z.number().int().min(1).max(240),
          keys: z
            .array(z.enum(["KeyW", "KeyA", "KeyS", "KeyD", "Space"]))
            .max(5),
        })
        .strict(),
    )
    .min(1)
    .max(12),
  expect: z
    .object({
      result: z.enum(["running", "win", "lose"]).optional(),
      minScore: z.number().int().min(0).max(2000).optional(),
      flag: z.string().min(1).max(64).optional(),
      meter: z
        .object({
          key: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/),
          value: z.number().int().min(0).max(9999),
        })
        .strict()
        .optional(),
    })
    .strict()
    .optional(),
};
export const extraTools = {
  scene_query: queryShape,
  apply_batch: batchShape,
  playtest: playtestShape,
};
export const extraDescriptions = {
  scene_query:
    "Compact page of objects without scripts. Filter by IDs, substring, kind or role. near is an entity ID: sort by distance between world-space origins; optional radius uses scene units. Returns revision, total and nextOffset. Use state for full details.",
  apply_batch:
    "Apply 1–25 create/set/delete actions as a single undo in Edit mode. Read revision via scene_query first. Stale revision or any invalid edit leaves the scene unchanged. Each result includes the affected id. IDs in actions refer to existing entities.",
  playtest:
    "Simulate input on an isolated copy of the current edit scene at 60 ticks/second (max 240 ticks). Returns observed outcome, score, position and checks. Optionally require result, minScore, flag or exact meter {key,value}. Returns current meters and countdown. The live world and history are untouched. For deterministic scripts only, repeated inputs should match.",
};
