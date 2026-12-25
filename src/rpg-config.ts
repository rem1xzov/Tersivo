import { z } from "zod";

// String keys are also JSON property names in bounded snapshots.
export const itemKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/)
  .refine(k => !["constructor","prototype","toString","valueOf","hasOwnProperty"].includes(k));
const count = z.number().int().min(1).max(999);
const radius = z.number().min(.1).max(32);
export const rpgConfig = z.discriminatedUnion("type", [
  z.object({type:z.literal("player"), maxHp:count.optional()}).strict(),
  z.object({type:z.literal("enemy"), hp:count.optional(), damage:count.optional(), speed:z.number().min(0).max(12).optional(), radius:radius.optional()}).strict(),
  z.object({type:z.literal("item"), key:itemKey, amount:count.optional(), radius:radius.optional()}).strict(),
  z.object({type:z.literal("quest"), key:itemKey, amount:count.optional(), radius:radius.optional(), title:z.string().trim().min(1).max(96).optional()}).strict(),
]);
export function validateRpg(o: any) {
  if (!o.rpg) return;
  if (o.parent || !["Cube","Sphere","Model"].includes(o.kind))
    throw Error("RPG components require a root cube, sphere or model");
  if (o.rpg.type === "player") {
    if (o.role !== "Player") throw Error("RPG player needs the Player role");
  } else if ((o.role && o.role !== "None") || (o.body && o.body !== "Off")) {
    throw Error("RPG item, enemy and quest require role None and physics Off");
  }
}
