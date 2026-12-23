import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
/** Stage in the same directory: serialization or a full disk must not truncate an existing project. */
export function saveProjectDocument(file: string, doc: any) {
  const text = JSON.stringify(doc, null, 2);
  if (Buffer.byteLength(text) > 160000000)
    throw Error("Project exceeds 160 MB");
  const tmp = path.join(
    path.dirname(file),
    "." + path.basename(file) + "." + randomUUID() + ".tmp",
  );
  try {
    fs.writeFileSync(tmp, text, { flag: "wx", mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
