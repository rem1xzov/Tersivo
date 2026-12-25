import {publicToolNames,publicToolSchema,toolDescriptions} from "./mcp-tools";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import fs from "node:fs";
import path from "node:path";
import { sessionFile } from "./platform";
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
for (const op of publicToolNames) {
  server.registerTool(
    op,
    {
      description: toolDescriptions[op],
      inputSchema: publicToolSchema(op),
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
