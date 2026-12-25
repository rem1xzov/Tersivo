import {playInputKeys} from "./character3d";
import { collabDocs,collabShapes } from "./external-team";
import { projectDocs, projectTools } from "./project-mcp-schema";
import { props } from "./props";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { sessionFile } from "./platform";
import { extraTools, extraDescriptions } from "./harness-schema";
import { version } from "../package.json";
import {randomUUID} from "node:crypto";
// Random per process, not a persistent client/device ID. Never sent off localhost.
const observerSession=randomUUID();
const server = new McpServer({ name: "tersivo", version });
async function editor(op: string, a = {}) {
  const local =
    process.platform === "linux" &&
    path.basename(__filename) === "mcp-bridge.cjs"
      ? path.join(__dirname, "session.json")
      : sessionFile();
  const { token, port } = JSON.parse(fs.readFileSync(local, "utf8"));
  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    typeof token !== "string" ||
    !token
  )
    throw Error("Tersivo session is unavailable. Reopen the editor.");
  const r = await fetch("http://127.0.0.1:" + port, {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    body: JSON.stringify({
      op,
      a,
      peer: server.server.getClientVersion()?.name?.slice(0, 64),
      peerVersion: server.server.getClientVersion()?.version?.slice(0,32),
      peerSession:observerSession,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok)
    throw Error(
      "The running editor did not accept the bridge request. Reopen Tersivo.",
    );
  return r.json();
}
// Do not block protocol initialization if the editor is closed. A subsequent tool call
// reads a fresh session. Observations never log prompts, tokens, paths or model keys.
server.server.oninitialized = () => {
  void editor("mcp_handshake").catch(() => {});
};
const v = z.tuple([z.number(), z.number(), z.number()]).optional();
const tr = { ...props, p: v, r: v, s: v };
const describe = {
  ...collabDocs,
  ...extraDescriptions,
  ...projectDocs,
  state:
    "Full scene with transforms, script sources, frame, game and errors. Prefer scene_query for compact discovery.",
  errors: "Read the last ten editor errors.",
  input:
    "Hold the listed keys in live Play mode. An empty array releases them.",
  assets:
    "List project assets; includeCatalog:true also returns placeable built-in models with keys, descriptions and sizes. Never returns binary data.",
  collisions: "Read up to 16 recent collider ID pairs from the live game.",
  play: "Start live gameplay from the active edit scene. Use playtest for isolated assertions.",
  stop: "Stop live gameplay and restore original edit transforms.",
  undo: "Revert one edit or an entire successful batch. Only in Edit mode.",
  redo: "Reapply the most recently undone edit. Only in Edit mode.",
  create:
    "Create an entity in Edit mode. p/r/s are local position/degrees YXZ/scale. Model needs an asset ID. Parent is another entity ID. Physical bodies and game roles require suitable root meshes.",
  set: "Edit fields by ID in Edit mode. p/r/s are local position/degrees YXZ/scale. parent:null detaches. Editable script is a per-frame TypeScript body using self.p/r/s, dt, time, keys on nonphysical objects. game.object(id), distance(id), pressed(key), state, send/broadcast and messages, and checked setPosition/setRotation/setScale support object interactions (see docs/game-scripts.md).",
  delete:
    "Delete the entity in Edit mode; children become root objects. Undo is available.",
};
for (const [op, inputSchema] of Object.entries({
  ...collabShapes,
  ...extraTools,
  ...projectTools,
  state: {},
  errors: {},
  input: {
    keys: z.array(z.enum(playInputKeys)).max(playInputKeys.length),
  },
  assets: {includeCatalog:z.boolean().optional()},
  collisions: {},
  play: {},
  stop: {},
  undo: {},
  redo: {},
  delete: { id: z.number().int() },
  create: {
    kind: z.enum([
      "Cube",
      "Sphere",
      "Floor",
      "Camera",
      "Light",
      "Model",
      "Group",
    ]),
    ...tr,
  },
  set: { id: z.number().int(), ...tr },
})) {
  server.registerTool(
    op,
    {
      description: describe[op],
      inputSchema: ["project_file","project_edit","team_brief","team_contribute"].includes(op) ? z.object(inputSchema).strict() : inputSchema,
    },
    async (a) => {
      let data;
      try {
        data = await editor(op, a);
      } catch {
        data = {
          error:
            "Editor unavailable. Open Tersivo under the same OS user and retry.",
        };
      }
      return {
        isError: !!data.error,
        content: [{ type: "text", text: JSON.stringify(data) }],
      };
    },
  );
}
server.connect(new StdioServerTransport());
