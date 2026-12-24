import { linuxVault } from "./linux-vault";
import { createHash } from "node:crypto";

import {externalShareGuard} from "./external-share-text";
export function vault(endpoint: string, key?: string | null) {
  const result=osVault(endpoint,key);
  externalShareGuard.remember(typeof key==="string"?key:result);
  return result;
}
function osVault(endpoint: string, key?: string | null) {
  if (process.platform === "win32")
    return require("./win-vault").windowsVault(endpoint, key);
  if (process.platform === "linux") {
    const id = createHash("sha256").update(endpoint).digest("hex");
    return linuxVault(id, key);
  }
  if (key) throw Error("Saving credentials is unsupported on this platform.");
  return "";
}
