import { spawnSync } from "node:child_process";

// Secret Service stores the key. It is never a CLI argument or a plaintext
// fallback file. Missing libsecret does not block a keyless local model.
export function linuxVault(
  id: string,
  key?: string | null,
  invoke = spawnSync,
) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error("Invalid endpoint credential id");
  if (
    typeof key === "string" &&
    (key.length === 0 || key.length > 8192 || /[\r\n\0]/.test(key))
  ) {
    throw Error("Enter a single-line API key (at most 8192 characters).");
  }
  const op = key === undefined ? "lookup" : key === null ? "clear" : "store";
  const args = op === "store" ? [op, "--label=Tersivo API key"] : [op];
  args.push("application", "io.github.rem1xzov.tersivo", "endpoint", id);
  const r = invoke("secret-tool", args, {
    input: op === "store" ? key : undefined,
    encoding: "utf8",
    timeout: 5000,
    maxBuffer: 32768,
    windowsHide: true,
  });
  if (r.error?.code === "ENOENT") {
    if (op === "lookup") return "";
    throw Error(
      "Install libsecret-tools and unlock a Secret Service keyring to " +
        op +
        " the key. Nothing was changed.",
    );
  }
  if (!r.error && r.status === 1 && !r.stderr?.trim() && op !== "store")
    return "";
  if (r.error || r.status !== 0) {
    // When no D-Bus service is present a keyless local model should still work.
    // No credential was returned; never echo subprocess text or secrets.
    if (op === "lookup") return "";
    throw Error(
      "Secret Service unavailable or locked. Could not " + op + " the key.",
    );
  }
  return op === "lookup" ? String(r.stdout).replace(/\r?\n$/, "") : "";
}
