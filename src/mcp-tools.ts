import {playInputKeys} from "./character3d";
import {collabDocs,collabShapes} from "./external-team";
import {projectDocs,projectTools} from "./project-mcp-schema";
import {sceneEdits} from "./scene-contract";
import {extraTools,extraDescriptions} from "./harness-schema";
import {z} from "zod";

// One public tool registry for bridge discovery, host validation and evidence.
export const toolDescriptions = {
  ...collabDocs,
  ...extraDescriptions,
  ...projectDocs,
  history_query: "Read a local scene history candidate by natural-language request or object ID. Requires current scene revision. Returns operation, ID/name and whether review is needed; no snapshots or script source. No mutation. Ask the owner to apply the matching command in the built-in agent.",
  state:
    "Full scene with transforms, script sources, frame, game and errors. Prefer scene_query for compact discovery.",
  errors: "Read the last ten editor errors.",
  input:
    "Hold the listed keys in live Play mode. An empty array releases them.",
  assets:
    "List project assets; includeCatalog:true also returns placeable built-in models with keys, descriptions and sizes. Never returns binary data.",
  runtime_profile: "Read a local, opt-in editor Play recording: rendered viewport frame intervals, simulation/physics/script wall times, hot script object IDs and main-process/system memory. Does not start recording. Missing samples are null, not zero. Ask the owner to open Profiler and record Play.",
  collisions: "Read up to 16 recent collider ID pairs from the live game.",
  play: "Start live gameplay from the active edit scene. Use playtest for isolated assertions.",
  stop: "Stop live gameplay and restore original edit transforms.",
  undo: "Revert one edit or an entire successful batch. Only in Edit mode.",
  redo: "Reapply the most recently undone edit. Only in Edit mode.",
  create:
    "Create an entity in Edit mode. p/r/s are local position/degrees YXZ/scale. Model needs a project asset ID or inline procedural mesh, never both. A physical procedural Model needs explicit collider3d. Parent is another entity ID. Physical bodies and game roles require suitable root meshes.",
  set: "Edit fields by ID in Edit mode. p/r/s are local position/degrees YXZ/scale. parent:null detaches. Editable script is a per-frame TypeScript body using self.p/r/s, dt, time, keys on nonphysical objects. game.object(id), distance(id), pressed(key), state, send/broadcast and messages, and checked setPosition/setRotation/setScale support object interactions (see docs/game-scripts.md).",
  delete:
    "Delete the entity in Edit mode; children become root objects. Undo is available.",
};
export const toolSchemas = {
  ...collabShapes,
  ...extraTools,
  ...projectTools,
  history_query: {revision:z.number().int().nonnegative(),prompt:z.string().trim().min(1).max(2400)},
  state: {},
  errors: {},
  input: {
    keys: z.array(z.enum(playInputKeys)).max(playInputKeys.length),
  },
  assets: {includeCatalog:z.boolean().optional()},
  collisions: {},
  runtime_profile: {},
  play: {},
  stop: {},
  undo: {},
  redo: {},
  ...sceneEdits.inputs,
};

export const publicToolNames=Object.keys(toolSchemas);
export function publicToolSchema(op:string) {
  const shape=Object.hasOwn(toolSchemas,op)?toolSchemas[op]:undefined;
  if(!shape)throw Error("Unknown MCP tool");
  return shape instanceof z.ZodObject?shape:z.object(shape).strict();
}
