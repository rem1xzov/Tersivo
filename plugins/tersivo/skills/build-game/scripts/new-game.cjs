"use strict";
// Optional offline scaffolder: write a NEW project inside the caller-selected
// working directory. Never start the editor, search for projects or overwrite.
const fs = require("node:fs");
const path = require("node:path");
const templates = new Map([["2d", "rail-runner.tersivo"], ["3d", "keygate.tersivo"]]);
function create(mode, basename, dir = process.cwd()) {
  if (!templates.has(mode)) throw Error("Choose 2d or 3d.");
  if (typeof basename !== "string" || !/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,62}\.tersivo$/u.test(basename) ||
      /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])\.tersivo$/iu.test(basename))
    throw Error("Choose one new .tersivo filename (letters, digits, spaces, dash or underscore). No paths.");
  const source = fs.readFileSync(path.join(__dirname, "..", "references", templates.get(mode)));
  // Atomic create fails for any existing path, including a symlink.
  fs.writeFileSync(path.join(dir, basename), source, {flag:"wx",mode:0o600});
  return basename;
}
module.exports = { create };
if (require.main === module) {
  try {
    if (process.argv.length !== 4) throw Error("Usage: node new-game.cjs 2d|3d MyGame.tersivo");
    console.log("Created " + create(process.argv[2], process.argv[3]));
  } catch (e) {
    console.error(e.code === "EEXIST" ? "Not created: file already exists. Choose a new name." : String(e.message || e));
    process.exitCode = 1;
  }
}
