import { props } from "./props";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { sessionFile } from "./platform";
import { extraTools, extraDescriptions } from "./harness-schema";
const server = new McpServer({ name: "tersivo", version: "0.0.5" });
const v = z.tuple([z.number(), z.number(), z.number()]).optional();
const tr = { ...props, p: v, r: v, s: v };
const describe = {
  ...extraDescriptions,
  state:
    "Full scene with transforms, script sources, frame, game and errors. Prefer scene_query for compact discovery.",
  errors: "Read the last ten editor errors.",
  input:
    "Hold the listed keys in live Play mode. An empty array releases them.",
  assets:
    "List available model and texture asset IDs and names, not binary data.",
  collisions: "Read up to 16 recent collider ID pairs from the live game.",
  play: "Start live gameplay from the active edit scene. Use playtest for isolated assertions.",
  stop: "Stop live gameplay and restore original edit transforms.",
  undo: "Revert one edit or an entire successful batch. Only in Edit mode.",
  redo: "Reapply the most recently undone edit. Only in Edit mode.",
  create:
    "Create an entity in Edit mode. p/r/s are local position/degrees YXZ/scale. Model needs an asset ID. Parent is another entity ID. Physical bodies and game roles require suitable root meshes.",
  set: "Edit fields by ID in Edit mode. p/r/s are local position/degrees YXZ/scale. parent:null detaches. Editable script is a per-frame TypeScript body using self.p/r/s, dt, time, keys on nonphysical objects.",
  delete:
    "Delete the entity in Edit mode; children become root objects. Undo is available.",
};
for (const [op, inputSchema] of Object.entries({
  ...extraTools,
  state: {},
  errors: {},
  input: {
    keys: z.array(z.enum(["KeyW", "KeyS", "KeyD", "KeyA", "Space"])).max(5),
  },
  assets: {},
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
      inputSchema,
    },
    async (a) => {
      const { token, port } = JSON.parse(
        fs.readFileSync(
          process.platform === "linux" &&
            path.basename(__filename) === "mcp-bridge.cjs"
            ? path.join(__dirname, "session.json")
            : sessionFile(),
          "utf8",
        ),
      );
      const r = await fetch("http://127.0.0.1:" + port, {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({ op, a }),
        redirect: "error",
      });
      const data = await r.json();
      return {
        isError: !!data.error,
        content: [{ type: "text", text: JSON.stringify(data) }],
      };
    },
  );
}
server.connect(new StdioServerTransport());
