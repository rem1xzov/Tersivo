const es = require("esbuild"),
  fs = require("fs");
const root = process.env.TERSIVO_CORE || "engine";
for (const name of ["main", "view", "mcp", "player", "script-check-worker"]) {
  es.buildSync({
    entryPoints: ["src/" + name + ".ts"],
    platform: ["view", "player"].includes(name) ? "browser" : "node",
    bundle: true,
    loader: {".d.ts":"text"},
    external: ["fs", "electron", "electron-updater", "koffi"],
    alias: { esengine: require("path").resolve(root, "sdk/dist/index.js") },
    outfile: "out/" + name + ".js",
  });
}
fs.copyFileSync("src/android-builder.cjs", "out/android-builder.cjs");
for (const f of ["NOTICE", "LICENSE"])
  fs.copyFileSync(root + "/" + f, "out/" + f);
fs.copyFileSync("node_modules/three/LICENSE", "out/THREE-LICENSE");
const packages = new Set();
for (const [dir, entry] of Object.entries(
  require("../package-lock.json").packages,
)) {
  if (
    !dir ||
    (entry.dev &&
      !/lucide|sucrase|typescript|quickjs|jsonc-parser|three|zod|modelcontextprotocol|ajv|uri-js|fast-deep-equal|fast-uri|json-schema-traverse|require-from-string|fast-json-stable-stringify/.test(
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
fs.appendFileSync("out/Dependencies.txt", "\n\nTypeScript compiler notices\n"+fs.readFileSync("node_modules/typescript/ThirdPartyNoticeText.txt","utf8"));
for (const ext of ["js", "wasm"])
  fs.copyFileSync(
    root + "/build/wasm/public/sdk/esengine." + ext,
    "out/esengine." + (ext === "js" ? "mjs" : ext),
  );
for (const file of [
  "glm/copying.txt",
  "yoga/LICENSE",
  "rapidjson/LICENSE",
  "ufbx/LICENSE",
])
  fs.appendFileSync(
    "out/Dependencies.txt",
    "\n" + file + "\n" + fs.readFileSync(root + "/third_party/" + file, "utf8"),
  );
fs.appendFileSync(
  "out/Dependencies.txt",
  "\nstb, nlohmann/json and PL_MPEG\n" +
    fs
      .readFileSync("LICENSE", "utf8")
      .replace(
        "2026 Tersivo contributors",
        "2017 Sean Barrett\nCopyright (c) 2013-2023 Niels Lohmann\nDominic Szablewski - https://phoboslab.org",
      ),
);

for (const f of fs.readdirSync("out")) {
  const b = fs.readFileSync("out/" + f);
  for (const path of [
    "C:/Users/",
    "C:" + String.fromCharCode(92) + "Users" + String.fromCharCode(92),
    process.env.USERPROFILE,
    process.env.USERPROFILE?.replaceAll("\\", "/"),
  ].filter(Boolean)) {
    if (b.includes(path) || b.includes(Buffer.from(path, "utf16le")))
      throw Error("Local path in " + f);
  }
}
