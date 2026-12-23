import fs from "node:fs";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";

// Both ends use the same path even when XDG_CONFIG_HOME contains spaces.
export function sessionFile(
  env = process.env,
  platform = process.platform,
  home = os.homedir(),
) {
  const paths = platform === "win32" ? path.win32 : path.posix;
  const dir =
    platform === "win32"
      ? env.APPDATA || paths.join(home, "AppData", "Roaming")
      : env.XDG_CONFIG_HOME && paths.isAbsolute(env.XDG_CONFIG_HOME)
        ? env.XDG_CONFIG_HOME
        : paths.join(home, ".config");
  return paths.join(dir, "Tersivo", "session.json");
}
export function cliName(mode: string, platform = process.platform) {
  if (mode !== "claude" && mode !== "codex") throw Error("Unknown client");
  return mode + (platform === "win32" ? ".exe" : "");
}

// AppImage mounts move every launch. Register a stable, private copy of the
// bundled stdio bridge, not a path into the current read-only mount.
export function ensureBridge(
  source: string,
  dir = path.dirname(sessionFile()),
  platform = process.platform,
) {
  if (platform !== "linux" && platform !== "win32") return source;
  return installPluginBridge(source, dir);
}
export function installPluginBridge(source:string, dir=path.dirname(sessionFile())) {
  const dest = path.join(dir, "mcp-bridge.cjs");
  if (source === dest) return dest;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = path.join(dir, ".bridge-" + randomUUID());
  try {
    fs.copyFileSync(source, tmp, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, dest);
    return dest;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
