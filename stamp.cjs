const path = require("node:path");
module.exports = async ({ appOutDir }) => {
  const { rcedit } = await import("rcedit");
  const version = require("./package.json").version;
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
