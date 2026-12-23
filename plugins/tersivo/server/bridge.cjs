"use strict";
// No npm downloads, hooks, profile scans, shell commands or project-controlled
// entry points. Load only the stable bridge installed by the desktop editor.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
function profile(env, platform = process.platform, home = os.homedir()) {
  const p = platform === "win32" ? path.win32 : path.posix;
  if (platform !== "linux" && platform !== "win32")
    throw Error("Tersivo Desktop is supported on Windows and Linux.");
  const custom = platform === "win32" ? env.APPDATA : env.XDG_CONFIG_HOME;
  const root =
    custom && p.isAbsolute(custom)
      ? custom
      : p.join(
          home,
          ...(platform === "win32" ? ["AppData", "Roaming"] : [".config"]),
        );
  return p.join(root, "Tersivo", "mcp-bridge.cjs");
}
function start() {
  if (+process.versions.node.split(".")[0] < 24)
    throw Error(
      "Install Node.js 24 or newer before starting the Tersivo plugin.",
    );
  const file = profile(process.env);
  if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile())
    throw Error(
      "Start Tersivo Desktop 0.0.9 or newer under the same OS user first, then reconnect this plugin.",
    );
  require(file);
}
module.exports = { profile };
if (require.main === module)
  try {
    start();
  } catch (e) {
    console.error("Tersivo plugin: " + e.message);
    process.exitCode = 1;
  }
