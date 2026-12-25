import { z } from "zod";

// Scene file and edit wire format. Context-dependent constraints (parents, assets,
// supported components, review/ownership) are evaluated by the receiving scene.
export const sceneKind = z.enum([
  "Floor",
  "Cube",
  "Sphere",
  "Camera",
  "Light",
  "Model",
  "Group",
]);
export const entityId = z.number().int().positive().max(100_000_000);
export const boundedVec3 = (limit: number) => {
  const component = z.number().min(-limit).max(limit);
  return z.tuple([component, component, component]);
};
export const sceneVec3 = boundedVec3(1_000_000);
