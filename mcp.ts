import { props } from "./props";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
const server = new McpServer({ name: "tersivo", version: "0.0.4" });
const v = z.tuple([z.number(), z.number(), z.number()]).optional();
const tr = { ...props, p: v, r: v, s: v };
for (const [op, inputSchema] of Object.entries({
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
      description:
        op +
        " in active Tersivo project. p position, r degrees YXZ, s scale. Stop before editing. Set role to Player, Pickup or Hazard for root meshes. Send input during play, [] releases keys. Script is the TypeScript body with self.p/r/s, dt, time, keys on nonphysical objects. Parent is a scene id or null. Dynamic and Static bodies require root meshes. Use assets for imported model and texture UUIDs. Collisions returns recent ID pairs during Play.",
      inputSchema,
    },
    async (a) => {
      const { token, port } = JSON.parse(
        fs.readFileSync(
          path.join(process.env.APPDATA, "Tersivo", "session.json"),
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
