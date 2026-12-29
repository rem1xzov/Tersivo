import {graphShape,proposalShape,testToolShape} from "./campaign-schema";
import { z } from "zod";
import { entityId, sceneVec3 } from "./scene-contract";
const label = z.string().trim().min(1).max(64),
  ref = z.string().min(1).max(80);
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
  entityId: entityId.optional(),
  at: sceneVec3.optional(),
  enabled: z.boolean().optional(),
  title: label.optional(),
  asset: ref.nullable().optional(),
};
export const projectFileShape = {
  action: z.enum(["new", "open", "save", "export_web", "export_win", "export_android_project", "status"]),
  requestId: z.string().uuid().optional(),
};
export const projectTools = {
  project_graph:graphShape,
  project_propose:proposalShape,
  campaign_playtest:testToolShape,
  project_state: {},
  project_edit: projectEditShape,
  project_file: projectFileShape,
};
export const projectDocs = {
  project_graph:"Optional dependencies:{id?,offset?,limit?} lists UUID references in levels and prefabs, library and export counts. Pass revision from first page on later calls. Compact scriptless campaign graph: entry, reachable route and cycle, 2D/3D levels with objectives and rule counts, prefab IDs, revision. Optional level, offset and limit to page gameplay objects in that level.",
  campaign_playtest:"Isolated 60 Hz simulation from the authored entry and its win links. No saves/UI rendering. Use current revision, steps[{keys,frames,level?}] <=720 frames total, expect {result,visited?:ordered IDs}. Level-bound segments stop on transition. After the campaign ends, only unasserted idle segments without a level can be skipped. Returns observed outcomes including failures.",
  project_propose:"For linked savePrefab/placePrefab add linked:true. updatePrefab(level,prefab,entityId) propagates from linked root across levels. copyObjects(level,ids,offset) clones trees with local XYZ offset. Stage a bounded, revision-gated cross-level batch for human review; no file/credential access, generated scripts, or live writes. Read project_graph first. Actions: addLevel(as:$alias,name,mode), renameLevel/startLevel/linkWin(level,to)/menu/music, setGameUI(widgets; replace entire HUD/menu from graph.ui), savePrefab/as, placePrefab or editObject(level,edit). Optional fixed campaign test runs after human approval and BEFORE committing; failed tests discard the entire batch. Poll ONLY {statusId:proposal.id}. No MCP approval. Only committed is applied.",
  project_state:
    "Read compact project info, active scene ID, scenes, prefabs, menu and authored win links. No filesystem paths.",
  project_edit:
    "Edit the active project only: addScene(name,mode), switchScene(id), renameScene(id,name), startScene(id), linkWin(id,to:string|null), prefabSave(entityId,name), prefabPlace(id,at?:XYZ), menu(enabled,title?), music(id,asset:imported audio ID or null). Use scene/prefab IDs from project_state; no file access. Mutations return an awaiting_user proposal id; the user reviews inside Tersivo, then poll project_propose with statusId. switchScene changes editor focus directly.",
  project_file:
    "Request the user to confirm a new/open/save/export_web/export_win/export_android_project action in the running Tersivo editor. No path accepted. The owner selects files/folders; a requestId means only awaiting approval. Poll this tool with action:'status' and that requestId until done, failed, changed or cancelled; never repeat the operation to check its status. Do not retry on timeout without asking the owner. Never implies a closed-editor workflow.",
};
