import {entityTag} from "./entity-tags";
import {tileWindow} from "./tilemap";
import {timelineQuery} from "./timeline";
import { layoutAction } from "./layout";
import { diagnosticRequest } from "./spatial-request";
import { inputStep, playExpectation } from "./playtest-spec";
import { placeAction, worldAction } from "./semantic-catalog";
import { z } from "zod";
import { props } from "./props";
import { sceneEdits, entityId as id, sceneKind as kind } from "./scene-contract";
export const editAction = sceneEdits.action;
export const queryShape = {
  sync:z.union([z.literal(true),z.object({cursor:z.string().uuid(),revision:z.number().int().nonnegative()}).strict()]).optional(),
  diagnostics: diagnosticRequest.optional(),
  tiles: tileWindow.optional(),
  timeline: timelineQuery.optional(),
  projectId: z.string().uuid().optional(),
  sceneId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,48}$/)
    .optional(),
  revision: z.number().int().nonnegative().optional(),
  detail: z.enum(["summary", "spatial"]).optional(),
  heights: z.array(z.tuple([z.number(),z.number()])).max(16).optional(),
  under: id.optional(),
  relation: z
    .enum([
      "left",
      "right",
      "above",
      "below",
      "forward",
      "behind",
      "inside",
      "near",
    ])
    .optional(),
  name: z.string().max(64).optional(),
  kind: kind.optional(),
  tag:entityTag.optional(),
  role: props.role,
  ids: z.array(id).max(32).optional(),
  near: id.optional(),
  radius: z.number().min(0).max(1e6).optional(),
  offset: z.number().int().min(0).max(2000).optional(),
  limit: z.number().int().min(1).max(32).optional(),
};
export const batchShape = {
  revision: z.number().int().min(0),
  actions: z.array(z.union([editAction,placeAction,worldAction,layoutAction])).min(1).max(25),
};
export const playtestShape = {
  steps: z.array(inputStep).min(1).max(12),
  expect: playExpectation.optional(),
};
const stagedPreview=z.object({revision:batchShape.revision,stages:z.array(z.object({
  label:z.string().trim().min(1).max(72),actions:batchShape.actions,test:z.object(playtestShape).strict().optional(),
}).strict()).min(2).max(3)}).strict();
export const previewShape = {...playtestShape, preview:z.union([z.object(batchShape).strict(),stagedPreview]).optional()};
export const extraTools = {
  scene_query: queryShape,
  apply_batch: batchShape,
  playtest: previewShape,
};
export const extraDescriptions = {
  scene_query:
    "Optional sync:true returns a cursor. Repeat identical filters with sync:{cursor,revision} from the last page for delta:{upsert,removed,order?} or full objects. Replace indicated rows and metadata, discard previous page on full response. Top-level revision remains a strict guard. Compact page of objects without scripts. Filter by exact tag (one of up to eight tags per object), IDs/name/kind/role, under an ancestor, or near an entity with radius and one optional relation. Optional timeline:{id,state?,property?} reads one graph overview with ordered states and transitions, one state with ordered properties, or one exact track (up to 48 keys). Keep the same revision across reads. detail:spatial adds local p/r/s, normalized world X/Y/Z axes, nearest named ancestors and world AABB (null if unknown). +X right, +Y above, -Z forward; directions/near compare origins, inside compares world bounds. Near defaults to 5 units for relation:near; otherwise no radius limit. Optional diagnostics:{subjects:[ids],corridor:{from:[x,y,z],to:[x,y,z],radius,height}} (one or both; up to 8 subjects). Visual AABB overlap IDs are candidates, not mesh intersections. Support probes from the subject envelope center down a maximum 100 units to static colliders; gap is positive above surface. The straight 3D corridor sweeps an axis-aligned square footprint between feet positions against initial static colliders; possible means envelope only. Clear does not prove ground, walkability or future state. Unknown for 2D corridor or budget exhaustion. Optional tiles:{id,layer,x?,row?,width?,height?} reads up to 16×16 exact cells of a tile layer (top row first, layer index 0 is back). Optional heights:[[worldX,worldZ],...] (up to 16) returns terrain ID and exact triangular surface Y, or null outside terrain. Return includes projectId, sceneId, selectedId, revision and nextOffset. Pass projectId/sceneId/revision to fence later pages in Edit mode.",
  apply_batch:
    "Use {op:layout,ids:[1,2,3],mode:align|distribute,axis:x|y|z} alone in a batch or preview stage to align sibling origins to the first ID or evenly space 3+ between extremes in parent space. For shift or step include signed nonzero amount (shift all or space in ID list order from first). For group omit axis, optional name, 2–24 siblings: creates Group at first origin then reparents without moving. Root-only components cannot be grouped. Apply 1–25 create/set/delete/place/world actions (25 after expansion; place accepts catalog key and ground p, world generates one static seeded terrain plus separate collidable model rows; world shape: {op:world,seed:42,size:24,biome:temperate,relief:1.5,water:true,roads:true,trees:10,buildings:2}) as a single undo in Edit mode. Read revision via scene_query first. Stale revision or any invalid edit leaves the scene unchanged. Each result includes the affected id. IDs in actions refer to existing entities.",
  playtest:
    "expect.tagCount:{tag,count} checks visible members. Simulate input on an isolated copy of the current edit scene at 60 ticks/second (max 240 ticks). Returns observed outcome, score, position and checks. Optionally require result, minScore, flag or exact meter {key,value}. Also supports hp:{min?,max?}, item:{key,min}, defeatedAtLeast, event type, completedQuest (quest ID), dialogue:{id,index} (0-based line), objectAt:{id OR unique name,p,tolerance,space?} (local by default, or world for a hierarchy-transformed origin), and timeline:{id OR unique name,state,property?,value?,tolerance?} checks the measured animated pose. Each step is {keys,frames} or {moveTo:{p:[x,y,z],tolerance,run?},frames:maxTicks}, with optional expect checkpoint. moveTo steers ordinary movement keys straight toward a waypoint, no teleport, jumps or computed detours; route success uses measured 3D player distance. Failed or unexecuted checkpoints/waypoints and skipped nonempty key segments fail the test. playerAt:{p,tolerance} checks the measured world-space player position. Step events are scoped to that step; final events cover the run. Steps accept interact KeyE, run ShiftLeft/Right, look Arrow keys and view toggle KeyV. Optional preview:{revision,actions} simulates a candidate batch before any apply; or preview:{revision,stages:[{label,actions,test?},...]} simulates 2–3 staged batches, checks optional checkpoints, repeats them on the finished candidate, and runs the fixed final test. Total ≤25 expanded edits and ≤240 combined requested frames. Stops on a failed check; returned preview IDs are provisional. Returns compact segment trace, RPG observations, checks and classified script/runtime errors. The live world and history are untouched. For deterministic scripts only, repeated inputs should match.",
};
