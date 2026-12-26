import { z } from "zod";
import { entityId, sceneVec3 } from "./scene-values";

// An explicit set of targets or a corridor avoids unbounded all-pairs scans.
// Corridor endpoints denote feet; a square footprint moves along the segment.
export const diagnosticRequest = z
  .object({
    subjects: z.array(entityId).min(1).max(8).optional(),
    corridor: z
      .object({
        from: sceneVec3,
        to: sceneVec3,
        radius: z.number().min(0.01).max(50),
        height: z.number().min(0.05).max(100),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((q) => !!(q.subjects || q.corridor), "Choose subjects or corridor");
export type DiagnosticRequest = z.infer<typeof diagnosticRequest>;
