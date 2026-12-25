import { z } from "zod";
import { props } from "./props";

import { boundedVec3, entityId, sceneKind, sceneVec3 } from "./scene-values";
export { entityId, sceneKind, sceneVec3 } from "./scene-values";

// Loading a file remains forward-tolerant (and strips internal fields when rows
// are normalized). Incoming commands, in contrast, must never ignore a typo.
export const sceneRow = z.object({
  ...props,
  kind: sceneKind,
  p: sceneVec3,
  r: sceneVec3,
  s: sceneVec3,
});

function editContract<F extends z.ZodRawShape>(fields: F, vec = sceneVec3) {
  const optionalVec = vec.optional();
  const patch = { ...fields, p: optionalVec, r: optionalVec, s: optionalVec };
  const inputs = {
    create: z.object({ kind: sceneKind, ...patch }).strict(),
    set: z.object({ id: entityId, ...patch }).strict(),
    delete: z.object({ id: entityId }).strict(),
  };
  const variants = [
    inputs.create.extend({ op: z.literal("create") }),
    inputs.set.extend({ op: z.literal("set") }),
    inputs.delete.extend({ op: z.literal("delete") }),
  ] as const;
  return { inputs, variants, action: z.discriminatedUnion("op", variants) };
}

export const sceneEdits = editContract(props);
// The original single-turn agent has a narrower numeric budget.
export const manualEdits = editContract(props, boundedVec3(100_000));
// Cross-level proposals cannot introduce executable script, even when reviewed.
const { script: _script, ...scriptlessProps } = props;
export const campaignEdits = editContract(scriptlessProps);
