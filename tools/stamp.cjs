const path = require("node:path");
module.exports = async ({ appOutDir, electronPlatformName }) => {
  const fs = require("node:fs");
  const bundle = fs.readFileSync(path.join(appOutDir, "resources", "app.asar"));
  for (const key of [process.env.USERPROFILE, process.cwd()].filter(Boolean)) {
    for (const text of [
      key,
      key.replaceAll("\\", "/"),
      key.replaceAll("\\", "\\\\"),
    ]) {
      if (
        bundle.includes(text) ||
        bundle.includes(Buffer.from(text, "utf16le"))
      )
        throw Error("Local build path in packaged resources");
    }
  }
  if (electronPlatformName !== "win32") return;
  const { rcedit } = await import("rcedit");
  const version = require("../package.json").version;
  await rcedit(path.join(appOutDir, "Tersivo.exe"), {
    icon: path.resolve("out/tersivo.ico"),
    "file-version": version,
    "product-version": version,
    "version-string": {
      ProductName: "Tersivo",
      FileDescription: "Tersivo",
      CompanyName: "Tersivo contributors",
      OriginalFilename: "Tersivo.exe",
      InternalName: "Tersivo",
      LegalCopyright: "Tersivo contributors",
    },
  });
};
