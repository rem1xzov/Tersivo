import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
const server = new McpServer({ name: "tersivo", version: "0.0.2" });
const v = z.tuple([z.number(), z.number(), z.number()]).optional();
const tr = { p: v, r: v, s: v };
for (const [op, inputSchema] of Object.entries({
  state: {},
  errors: {},
  play: {},
  stop: {},
  undo: {},
  redo: {},
  delete: { id: z.number().int() },
  create: {
    kind: z.enum(["Cube", "Sphere", "Floor", "Camera", "Light"]),
    ...tr,
  },
  set: { id: z.number().int(), ...tr },
})) {
  server.registerTool(
    op,
    {
      description:
        op +
        " in active Tersivo project. p position, r degrees YXZ, s scale. Stop before editing.",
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
