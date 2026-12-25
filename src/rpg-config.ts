import { z } from "zod";

// String keys are also JSON property names in bounded snapshots.
export const itemKey = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,31}$/)
  .refine(k => !["constructor","prototype","toString","valueOf","hasOwnProperty"].includes(k));
const count = z.number().int().min(1).max(999);
const radius = z.number().min(.1).max(32);
const coordinate=z.number().min(-100000).max(100000);
const motion={
  speed:z.number().min(0).max(12).optional(),
  navigate:z.boolean().optional(),
  clearance:z.number().min(.05).max(3).optional(),
  patrol:z.array(z.tuple([coordinate,coordinate])).min(1).max(16).optional(),
};
const dialogue=z.array(z.string().trim().min(1).max(200)).min(1).max(8);
const chain=z.object({id:itemKey,requires:itemKey.optional(),finish:z.boolean().optional(),reward:z.object({key:itemKey,amount:count.optional()}).strict().optional()}).strict();
export const rpgConfig = z.discriminatedUnion("type", [
  z.object({type:z.literal("player"), maxHp:count.optional()}).strict(),
  z.object({type:z.literal("enemy"), hp:count.optional(), damage:count.optional(), radius:radius.optional(),...motion,aggro:z.number().min(0).max(128).optional()}).strict(),
  z.object({type:z.literal("npc"),radius:radius.optional(),dialogue:dialogue.optional(),...motion}).strict(),
  z.object({type:z.literal("item"), key:itemKey, amount:count.optional(), radius:radius.optional()}).strict(),
  z.object({type:z.literal("quest"), key:itemKey, amount:count.optional(), radius:radius.optional(), title:z.string().trim().min(1).max(96).optional(),chain:chain.optional(),dialogue:dialogue.optional()}).strict(),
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
  if(o.rpg.chain?.requires===o.rpg.chain?.id && o.rpg.chain)
    throw Error("A quest cannot require itself");
}
// Incremental editing can author a dependent quest before its prerequisite.
// At Play/export/test, reject incomplete, duplicate, or cyclic chains.
export function validateQuestGraph(rows:any[]){
  const links=new Map<string,string|undefined>();
  for(const o of rows)if(o.rpg?.chain){
    const c=o.rpg.chain;
    if(links.has(c.id))throw Error("Duplicate quest ID: "+c.id);
    if(links.size>=64)throw Error("At most 64 chained quests per level");
    links.set(c.id,c.requires);
  }
  for(const id of links.keys()){
    let cur:string|undefined=id;const seen=new Set<string>();
    while(cur){
      if(seen.has(cur))throw Error("Cyclic quest chain");
      if(!links.has(cur))throw Error("Unknown prerequisite quest: "+cur);
      seen.add(cur);cur=links.get(cur);
    }
  }
}
