import { z } from "zod";
const label = z.string().trim().min(1).max(64),
  ref = z.string().min(1).max(80),
  entity = z.number().int().positive();
export const projectEditShape = {
  op: z.enum([
    "addScene",
    "switchScene",
    "renameScene",
    "startScene",
    "linkWin",
    "prefabSave",
    "prefabPlace",
    "menu",
    "music",
  ]),
  id: ref.optional(),
  name: label.optional(),
  mode: z.enum(["2d", "3d"]).optional(),
  to: ref.nullable().optional(),
  entityId: entity.optional(),
  at: z.tuple([z.number(), z.number(), z.number()]).optional(),
  enabled: z.boolean().optional(),
  title: label.optional(),
  asset: ref.nullable().optional(),
};
export const projectFileShape = {
  action: z.enum(["new", "open", "save", "export_web", "export_win", "status"]),
  requestId: z.string().uuid().optional(),
};
export const projectTools = {
  project_state: {},
  project_edit: projectEditShape,
  project_file: projectFileShape,
};
export const projectDocs = {
  project_state:
    "Read compact project info, active scene ID, scenes, prefabs, menu and authored win links. No filesystem paths.",
  project_edit:
    "Edit the active project only: addScene(name,mode), switchScene(id), renameScene(id,name), startScene(id), linkWin(id,to:string|null), prefabSave(entityId,name), prefabPlace(id,at?:XYZ), menu(enabled,title?), music(id,asset:imported audio ID or null). Use scene/prefab IDs from project_state; no file access.",
  project_file:
    "Request the user to confirm a new/open/save/export_web/export_win action in the running Tersivo editor. No path accepted. The owner selects files/folders; a requestId means only awaiting approval. Poll this tool with action:'status' and that requestId until done, failed, changed or cancelled; never repeat the operation to check its status. Do not retry on timeout without asking the owner. Never implies a closed-editor workflow.",
};
