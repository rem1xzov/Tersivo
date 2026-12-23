const es = require("esbuild"),
  fs = require("fs");
const root = process.env.TERSIVO_CORE || "engine";
for (const name of ["main", "view", "mcp"]) {
  es.buildSync({
    entryPoints: [name + ".ts"],
    platform: name === "view" ? "browser" : "node",
    bundle: true,
    external: ["electron", "electron-updater"],
    alias: { esengine: require("path").resolve(root, "sdk/dist/index.js") },
    outfile: "out/" + name + ".js",
  });
}
for (const f of ["NOTICE", "LICENSE"])
  fs.copyFileSync(root + "/" + f, "out/" + f);
fs.copyFileSync("node_modules/three/LICENSE", "out/THREE-LICENSE");
const packages = new Set();
for (const [dir, entry] of Object.entries(
  require("./package-lock.json").packages,
)) {
  if (
    !dir ||
    (entry.dev &&
      !/three|zod|modelcontextprotocol|ajv|uri-js|fast-deep-equal|fast-uri|json-schema-traverse|require-from-string|fast-json-stable-stringify/.test(
        dir,
      )) ||
    !fs.existsSync(dir)
  )
    continue;
  for (const file of fs
    .readdirSync(dir)
    .filter((f) => /^LICEN[CS]E(\.(md|txt))?$/i.test(f))) {
    packages.add(
      dir +
        " " +
        entry.version +
        "\n" +
        fs.readFileSync(dir + "/" + file, "utf8"),
    );
  }
}
fs.writeFileSync("out/Dependencies.txt", [...packages].join("\n\n"));
