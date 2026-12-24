import koffi from "koffi";
import { createHash } from "node:crypto";
const lib = koffi.load("Advapi32.dll");
const Credential = koffi.struct("Credential", {
  flags: "uint32",
  type: "uint32",
  target: "str16",
  comment: "void *",
  time: "uint64",
  size: "uint32",
  blob: "void *",
  persist: "uint32",
  count: "uint32",
  attrs: "void *",
  alias: "void *",
  user: "str16",
});
const write = lib.func("int CredWriteW(Credential *cred, uint32 flags)");
const read = lib.func(
  "int CredReadW(str16 name, uint32 type, uint32 flags, _Out_ Credential **out)",
);
const remove = lib.func(
  "int CredDeleteW(str16 name, uint32 type, uint32 flags)",
);
const free = lib.func("void CredFree(void *p)");
export function windowsVault(endpoint, key?) {
  const target =
    "Tersivo/" + createHash("sha256").update(endpoint).digest("hex");
  if (key === null) {
    // Deletion of a missing slot is idempotent (e.g. a migrated keyless profile).
    if (!remove(target, 1, 0)) {const probe=[null];if(read(target,1,0,probe)){free(probe[0]);throw Error("Credential Manager could not remove this key.");}}
    return;
  }
  if (key) {
    const blob = Buffer.from(key);
    try {
      if (
        !write(
          {
            type: 1,
            target,
            size: blob.length,
            blob,
            persist: 2,
            user: "Tersivo",
          },
          0,
        )
      )
        throw Error("Credential Manager write failed");
    } finally {
      blob.fill(0);
    }
    return;
  }
  const out = [null];
  if (!read(target, 1, 0, out)) return "";
  try {
    const c = koffi.decode(out[0], Credential);
    return Buffer.from(koffi.decode(c.blob, "uint8", c.size)).toString();
  } finally {
    free(out[0]);
  }
}
