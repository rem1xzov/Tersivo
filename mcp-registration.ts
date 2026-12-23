import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID, createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parse, modify, applyEdits } from "jsonc-parser/lib/esm/main.js";
const execute = promisify(execFile);
const record = (o) => !!o && typeof o === "object" && !Array.isArray(o);
const own = (o, k) => record(o) && Object.hasOwn(o, k);
function samePath(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  return process.platform === "win32"
    ? path.normalize(a).toLowerCase() === path.normalize(b).toLowerCase()
    : path.normalize(a) === path.normalize(b);
}
const nodeLike = (cmd, node) =>
  cmd === "node" ||
  (process.platform === "win32" && cmd === "node.exe") ||
  samePath(cmd, node);
const exactCommand = (cmd, args, file, node) =>
  nodeLike(cmd, node) &&
  Array.isArray(args) &&
  args.length === 1 &&
  samePath(args[0], file);
const messages = {
  registered:
    "Registered. Restart your client, then request scene_query. Registration alone does not confirm a client connection.",
  existing:
    "The current bridge is already registered. Restart your client and request scene_query to verify it.",
  different:
    "A different or disabled tersivo entry already exists. Nothing changed. Review that entry in your client's MCP settings before registering again.",
  stale:
    "An older Tersivo bridge entry was found. Nothing changed. Use Repair to replace only this entry.",
  repaired:
    "Repaired the Tersivo entry. Restart your client and request scene_query to verify it.",
  changed:
    "Configuration changed since inspection. Nothing was written; check again.",
  unsupported:
    "This OpenCode version could not be identified. No configuration was written.",
};
function status(code, extra = {}) {
  return { code, message: messages[code], ...extra };
}
function readableFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}
function runnable(p) {
  try {
    if (!readableFile(p)) return false;
    fs.accessSync(p, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
export function executable(
  name: string,
  env = process.env,
  home = os.homedir(),
) {
  const win = process.platform === "win32";
  const sep = path.delimiter;
  const dirs = [
    ...(env.PATH || env.Path || "").split(sep),
    path.join(home, ".local", "bin"),
    path.join(home, ".opencode", "bin"),
  ].filter((x) => x && path.isAbsolute(x));
  if (win && env.APPDATA) dirs.push(path.join(env.APPDATA, "npm"));
  // Electron's process.execPath is Electron, never register it as Node.
  if (name === "node" && win && env.ProgramFiles)
    dirs.push(path.join(env.ProgramFiles, "nodejs"));
  for (const d of dirs) {
    const p = path.join(d, name + (win ? ".exe" : ""));
    if (runnable(p)) return { exe: p, pre: [] as string[] };
  }
  if (win && name !== "node") {
    const node = executable("node", env, home);
    if (node) {
      for (const d of dirs) {
        const rel = {
          codex: "@openai/codex/bin/codex.js",
          claude: "@anthropic-ai/claude-code/cli.js",
          opencode: "opencode-ai/bin/opencode",
        }[name];
        const p = rel && path.join(d, "node_modules", rel);
        if (p && readableFile(p)) return { exe: node.exe, pre: [p] };
      }
    }
  }
  return null;
}
export function localCliEnv(e = process.env) {
  const env = {};
  for (const k of Object.keys(e))
    if (
      /^(PATH|HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|APPDATA|LOCALAPPDATA|TMP|TEMP|TMPDIR|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|PROGRAMFILES(?:\(x86\))?|CODEX_HOME|CLAUDE_CONFIG_DIR|XDG_(?:CONFIG|CACHE|DATA|STATE)_HOME|OPENCODE_CONFIG|OPENCODE_CONFIG_DIR)$/i.test(
        k,
      )
    )
      env[k] = e[k];
  return {
    ...env,
    NO_COLOR: "1",
    DISABLE_TELEMETRY: "1",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    OPENCODE_DISABLE_AUTOUPDATE: "true",
    OPENCODE_DISABLE_MODELS_FETCH: "true",
  };
}
function run(cli, args, home = os.homedir()) {
  return execute(cli.exe, [...cli.pre, ...args], {
    env: localCliEnv(),
    cwd: home,
    windowsHide: true,
    timeout: 14000,
    maxBuffer: 512 * 1024,
  });
}
function plainDoc(s: string) {
  const errors = [];
  const o = parse(s, errors, { allowTrailingComma: true });
  if (errors.length || !record(o))
    throw Error("Client configuration is not valid. Nothing changed.");
  return o;
}
function rawFile(p) {
  if (!fs.existsSync(p)) return "{}";
  if (
    fs.lstatSync(p).isSymbolicLink() ||
    !fs.statSync(p).isFile() ||
    fs.statSync(p).size > 4 * 1024 * 1024
  )
    throw Error("Unsupported configuration file; no changes made.");
  return fs.readFileSync(p, "utf8");
}
export function openConfigPath(env = process.env, home = os.homedir()) {
  // Explicit configuration files outrank user defaults. Never derive paths from the project cwd.
  if (env.OPENCODE_CONFIG_CONTENT)
    throw Error(
      "Inline OpenCode configuration is active. Edit it manually; no changes made.",
    );
  if (env.OPENCODE_CONFIG) {
    if (!path.isAbsolute(env.OPENCODE_CONFIG))
      throw Error("Use an absolute OPENCODE_CONFIG path or edit it manually.");
    return env.OPENCODE_CONFIG;
  }
  const dir =
    env.OPENCODE_CONFIG_DIR ||
    path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "opencode");
  if (!path.isAbsolute(dir))
    throw Error("OpenCode configuration directory must be absolute.");
  const files = ["opencode.jsonc", "opencode.json"]
    .map((f) => path.join(dir, f))
    .filter(readableFile);
  if (files.length > 1)
    throw Error(
      "Both opencode.json and opencode.jsonc exist. Choose the active file with OPENCODE_CONFIG.",
    );
  return files[0] || path.join(dir, "opencode.json");
}
function restoreWrite(config, raw, next) {
  fs.mkdirSync(path.dirname(config), { recursive: true, mode: 0o700 });
  const tmp = path.join(
    path.dirname(config),
    ".tersivo-" + randomUUID() + ".tmp",
  );
  try {
    if (rawFile(config) !== raw) return status("changed");
    const exists = fs.existsSync(config),
      mode = exists ? fs.statSync(config).mode & 0o777 : 0o600;
    fs.writeFileSync(tmp, next, { mode, flag: "wx" });
    if (rawFile(config) !== raw) return status("changed");
    fs.renameSync(tmp, config);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return null;
}
function knownOld(o, node) {
  return (
    plainEntry(o) &&
    nodeLike(o.command[0], node) &&
    typeof o.command[1] === "string" &&
    path.isAbsolute(o.command[1]) &&
    /([\\/]Tersivo[\\/]mcp-bridge\.cjs|[\\/]Tersivo[\\/]resources[\\/]mcp\.js)$/i.test(
      o.command[1],
    )
  );
}
function plainEntry(o) {
  return (
    record(o) &&
    o.type === "local" &&
    Array.isArray(o.command) &&
    o.command.length === 2 &&
    !Object.keys(o).some(
      (k) => !["type", "command", "enabled", "disabled"].includes(k),
    ) &&
    o.enabled !== false &&
    o.disabled !== true
  );
}
export function registerOpen(
  config: string,
  major: number,
  file: string,
  node: string,
  repairKey = "",
) {
  if (major !== 1 && major !== 2) return status("unsupported");
  const raw = rawFile(config),
    obj = plainDoc(raw),
    root = obj.mcp;
  if (
    (root !== undefined && !record(root)) ||
    (root?.servers !== undefined && !record(root.servers))
  )
    return status("different");
  const legacy = own(root, "tersivo"),
    modern = own(root?.servers, "tersivo");
  if (legacy && modern) return status("different");
  if (major === 1 && root?.servers) return status("different");
  const prop = major === 2 ? ["mcp", "servers", "tersivo"] : ["mcp", "tersivo"];
  const old = legacy ? root.tersivo : modern ? root.servers.tersivo : undefined;
  const oldProp = legacy ? ["mcp", "tersivo"] : ["mcp", "servers", "tersivo"];
  const correct = major === 2 ? modern : legacy;
  if (
    old !== undefined &&
    correct &&
    plainEntry(old) &&
    exactCommand(old.command[0], old.command.slice(1), file, node)
  )
    return status("existing");
  if (old !== undefined && (!knownOld(old, node) || (major === 1 && modern)))
    return status("different");
  const fingerprint = createHash("sha256")
    .update(raw)
    .update(config)
    .digest("hex")
    .slice(0, 20);
  if (old !== undefined && !repairKey)
    return status("stale", { repair: "opencode-repair:" + fingerprint });
  if (repairKey && (!old || repairKey !== fingerprint))
    return status("changed");
  // Never perform a broad V1 -> V2 migration over other configured services.
  if (
    major === 2 &&
    root &&
    Object.keys(root).some((k) => !["servers", "tersivo"].includes(k))
  )
    return status("different");
  const fmt = { formattingOptions: { insertSpaces: true, tabSize: 2 } };
  let text = raw;
  if (old !== undefined && !correct)
    text = applyEdits(text, modify(text, oldProp, undefined, fmt));
  const entry = {
    type: "local",
    command: [node, file],
    ...(major === 1 ? { enabled: true } : {}),
  };
  text = applyEdits(text, modify(text, prop, entry, fmt));
  const changed = restoreWrite(config, raw, text);
  return changed || status(old === undefined ? "registered" : "repaired");
}
export async function registerClient(mode: string, file: string, node: string) {
  const name = mode.startsWith("opencode-repair:") ? "opencode" : mode;
  if (!["opencode", "claude", "codex"].includes(name))
    throw Error("Unknown MCP client.");
  const cli = executable(name);
  if (!cli)
    throw Error(
      name +
        " CLI not found. Install the client or copy the bridge configuration.",
    );
  if (name === "opencode") {
    let ver;
    try {
      ver = (await run(cli, ["--version"])).stdout.trim();
    } catch {
      return status("unsupported");
    }
    const m = ver.match(/(?:^|\s)v?([12])\.\d+\.\d+(?=$|\s|[-+])/m);
    return registerOpen(
      openConfigPath(),
      +(m?.[1] || 0),
      file,
      node,
      mode.split(":")[1],
    );
  }
  if (name === "codex") {
    const get = async () => {
      try {
        const o = JSON.parse(
          (await run(cli, ["mcp", "get", "tersivo", "--json"])).stdout,
        );
        return o;
      } catch (e) {
        if (
          /No MCP server named ['"]?tersivo|not found.*tersivo|Unknown MCP server ['"]?tersivo/i.test(
            String(e.stderr || ""),
          )
        )
          return null;
        throw Error(
          "Could not inspect the Codex MCP entry. Nothing was changed.",
        );
      }
    };
    const exact = (o) =>
      o?.enabled !== false &&
      o?.transport?.type === "stdio" &&
      exactCommand(o.transport.command, o.transport.args, file, node);
    const old = await get();
    if (old) return status(exact(old) ? "existing" : "different");
    await run(cli, ["mcp", "add", "tersivo", "--", node, file]).catch(() => {
      throw Error(
        "Codex registration failed. Check CLI installation and user configuration.",
      );
    });
    if (!exact(await get()))
      throw Error("Codex did not confirm the requested configuration.");
    return status("registered");
  }
  // mcp list/get can health-check unrelated or stale servers. Verify ONLY the user-scoped
  // record written by the official CLI, never log or pass the rest of the profile.
  const home = os.homedir(),
    global = process.env.CLAUDE_CONFIG_DIR;
  const config = path.join(global || home, ".claude.json");
  if (global && !path.isAbsolute(global))
    throw Error("CLAUDE_CONFIG_DIR must be absolute.");
  const read = () => plainDoc(rawFile(config)).mcpServers?.tersivo;
  const exact = (o) =>
    (o?.type === undefined || o?.type === "stdio") &&
    exactCommand(o?.command, o?.args, file, node);
  const old = read();
  if (old) return status(exact(old) ? "existing" : "different");
  await run(cli, [
    "mcp",
    "add",
    "--scope",
    "user",
    "--transport",
    "stdio",
    "tersivo",
    "--",
    node,
    file,
  ]).catch(() => {
    throw Error(
      "Claude Code registration failed. Check your user-scope configuration.",
    );
  });
  if (!exact(read()))
    throw Error("Claude Code did not confirm the user-scope configuration.");
  return status("registered");
}
