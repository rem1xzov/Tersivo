import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  StdioClientTransport,
  getDefaultEnvironment,
} from "@modelcontextprotocol/sdk/client/stdio.js";
import { parse, modify, applyEdits } from "jsonc-parser/lib/esm/main.js";
import { clipboard } from "electron";
import { cliName, ensureBridge } from "./platform";
const execute = promisify(execFile);
export async function connect(mode, file) {
  file = ensureBridge(file);
  if (mode === "copy") {
    clipboard.writeText(
      JSON.stringify(
        { mcpServers: { tersivo: { command: "node", args: [file] } } },
        null,
        2,
      ),
    );
    return { message: "Local configuration copied." };
  }
  const client = new Client({ name: "tersivo-check", version: "0.0.5" });
  let count;
  try {
    await client.connect(
      new StdioClientTransport({
        command: "node",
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
    );
    const tools = await client.listTools();
    const result = await client.callTool({ name: "state", arguments: {} });
    if (result.isError || !JSON.parse(result.content[0].text).native)
      throw Error();
    count = tools.tools.length;
  } catch {
    throw Error("Bridge unavailable. Install Node 24 and restart Tersivo.");
  } finally {
    await client.close();
  }
  const home = os.homedir();
  if (mode === "opencode") {
    const dir = path.join(
      process.env.XDG_CONFIG_HOME || path.join(home, ".config"),
      "opencode",
    );
    fs.mkdirSync(dir, { recursive: true });
    const config =
      ["opencode.jsonc", "opencode.json"]
        .map((f) => path.join(dir, f))
        .find((f) => fs.existsSync(f)) || path.join(dir, "opencode.json");
    const raw = fs.existsSync(config) ? fs.readFileSync(config, "utf8") : "{}";
    const errors = [];
    const obj = parse(raw, errors, { allowTrailingComma: true });
    if (errors.length || !obj)
      throw Error("OpenCode config could not be parsed.");
    if (obj.mcp?.tersivo)
      throw Error("OpenCode already has a tersivo entry. Nothing changed.");
    const next = applyEdits(
      raw,
      modify(
        raw,
        ["mcp", "tersivo"],
        { type: "local", command: ["node", file], enabled: true },
        { formattingOptions: { insertSpaces: true, tabSize: 2 } },
      ),
    );
    fs.writeFileSync(config, next);
  } else if (["codex", "claude"].includes(mode)) {
    const exe =
      process.platform !== "win32"
        ? cliName(mode)
        : [
            path.join(home, ".local", "bin", mode + ".exe"),
            ...(mode === "codex"
              ? [
                  path.join(
                    home,
                    ".codex",
                    "plugins",
                    ".plugin-appserver",
                    "codex.exe",
                  ),
                ]
              : []),
          ].find((f) => fs.existsSync(f)) || mode + ".exe";
    const run = (args) =>
      execute(exe, args, { windowsHide: true, timeout: 15000 });
    try {
      const list = await run([
        "mcp",
        "list",
        ...(mode === "codex" ? ["--json"] : []),
      ]);
      if (
        mode === "codex"
          ? JSON.parse(list.stdout).some((x) => x.name === "tersivo")
          : /^tersivo:/m.test(list.stdout)
      )
        return {
          message:
            "Already registered. Bridge passed. Restart the client if needed.",
        };
      await run([
        "mcp",
        "add",
        ...(mode === "claude"
          ? ["--scope", "user", "--transport", "stdio"]
          : []),
        "tersivo",
        "--",
        "node",
        file,
      ]);
    } catch {
      throw Error(
        "Could not register with " +
          mode +
          ". Check CLI installation or copy the config.",
      );
    }
  }
  return {
    message:
      (mode === "test"
        ? "Bridge verified."
        : "Registered. Restart your client.") +
      " " +
      count +
      " tools · live state received.",
  };
}
