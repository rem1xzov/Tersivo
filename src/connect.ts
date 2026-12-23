import { codexToml,codexMessages } from "./codex-registration";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  StdioClientTransport,
  getDefaultEnvironment,
} from "@modelcontextprotocol/sdk/client/stdio.js";
import { clipboard } from "electron";
import { version } from "../package.json";
import { ensureBridge } from "./platform";
import { SELF_NAME, TOOL_NAMES } from "./mcp-evidence";
import { executable, registerClient } from "./mcp-registration";

// The probe is an actual SDK client, not the user's agent, and performs no edits.
// scene_query reads at most one object rather than serializing all scripts/assets.
export async function connect(mode: string, file: string) {
  if (
    typeof mode !== "string" ||
    (!["test", "copy", "copyCodex", "codex", "opencode", "claude"].includes(mode) &&
      !/^(?:codex|opencode)-repair:[0-9a-f]{20}$/.test(mode))
  )
    throw Error("Unknown MCP client.");
  file = ensureBridge(file);
  const node = executable("node")?.exe;
  if(mode==='copyCodex'){clipboard.writeText(codexToml(node||'node',file));return {code:'copied',message:codexMessages.copied};}
  if (mode === "copy") {
    clipboard.writeText(
      JSON.stringify(
        { mcpServers: { tersivo: { command: node || "node", args: [file] } } },
        null,
        2,
      ),
    );
    return {
      code: "copied",
      message:
        "Generic stdio configuration copied. OpenCode uses a different configuration format.",
    };
  }
  if (!node)
    throw Error("Node was not found. Install Node 24, then restart Tersivo.");
  const client = new Client({ name: SELF_NAME, version });
  let count;
  try {
    await client.connect(
      new StdioClientTransport({
        command: node,
        args: [file],
        stderr: "ignore",
        env: {
          ...getDefaultEnvironment(),
          ...(process.env.XDG_CONFIG_HOME
            ? { XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME }
            : {}),
          ...(process.env.APPDATA ? { APPDATA: process.env.APPDATA } : {}),
        },
      }),
      { timeout: 7000 },
    );
    const { tools } = await client.listTools(undefined, { timeout: 5000 });
    if (!TOOL_NAMES.every((n) => tools.some((t) => t.name === n)))
      throw Error("Incomplete tool set");
    const r = await client.callTool(
      { name: "scene_query", arguments: { limit: 1 } },
      undefined,
      { timeout: 6000 },
    );
    const q = JSON.parse(r.content[0].text);
    if (r.isError || !Number.isInteger(q.revision) || !Array.isArray(q.objects))
      throw Error("Missing live scene");
    count = tools.length;
  } catch {
    throw Error(
      "Bridge self-check failed. Check Node 24, the running editor, and the active OS profile.",
    );
  } finally {
    await client.close().catch(() => {});
  }
  if (mode === "test")
    return {
      code: "bridge",
      count,
      message:
        "Bridge self-check passed: " +
        count +
        " tools · live state received. No external client was verified by this test.",
    };
  return { ...(await registerClient(mode, file, node)), count };
}
