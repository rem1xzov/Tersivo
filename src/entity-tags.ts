import { z } from "zod";
export const entityTag = z.string().regex(/^[\p{L}\p{N}_-]{1,24}$/u);
export const entityTags = z
  .array(entityTag)
  .max(8)
  .refine((a) => new Set(a).size === a.length, "Duplicate tag");
