import path from "node:path";
import fs from "node:fs";
import { createHash } from "node:crypto";

// Only invoke a known CLI executable or Node + the official npm module. Never
// launch the desktop GUI, a .cmd/.ps1 via shell, or anything in the project cwd.
export type Launcher = { exe: string; pre: string[] };
const regular = (p: string) => {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
};
export function codexCandidates(
  env,
  home: string,
  node: string,
  platform = process.platform,
  exists = regular,
  dirsAt = (p: string) => {
    try {
      return fs
        .readdirSync(p, { withFileTypes: true })
        .filter((x) => x.isDirectory())
        .map((x) => x.name);
    } catch {
      return [];
    }
  },
): Launcher[] {
  const win = platform === "win32",
    p = win ? path.win32 : path.posix,
    get = (key: string) =>
      env[
        Object.keys(env).find((k) => k.toLowerCase() === key.toLowerCase()) ??
          key
      ],
    out: Launcher[] = [],
    seen = new Set();
  const dirs = [
    ...(get("PATH") || "").split(p.delimiter),
    p.join(home, ".local", "bin"),
    p.join(home, ".codex", "bin"),
  ]
    .map((d) => d.trim().replace(/^"(.*)"$/, "$1"))
    .filter((d) => p.isAbsolute(d));
  if (win && get("APPDATA")) dirs.push(p.join(get("APPDATA"), "npm"));
  if (win && get("LOCALAPPDATA")) {
    const base = p.join(get("LOCALAPPDATA"), "OpenAI", "Codex", "bin");
    dirs.push(base);
    for (const n of dirsAt(base)
      .filter((x) => /^[a-zA-Z0-9._-]{1,96}$/.test(x))
      .slice(0, 32))
      dirs.push(p.join(base, n));
  }
  const add = (exe: string, pre: string[] = []) => {
    const key = [exe, ...pre].join("\0");
    if (
      out.length < 24 &&
      !seen.has(win ? key.toLowerCase() : key) &&
      p.isAbsolute(exe) &&
      exists(exe) &&
      (!pre.length || exists(pre[0]))
    ) {
      seen.add(win ? key.toLowerCase() : key);
      out.push({ exe, pre });
    }
  };
  const explicit = get("CODEX_CLI_PATH");
  if (
    explicit &&
    p.isAbsolute(explicit) &&
    p.basename(explicit).toLowerCase() === (win ? "codex.exe" : "codex") &&
    !/[\\/](?:windowsapps[\\/]codex\.exe|app[\\/]codex\.exe)$/i.test(explicit)
  )
    add(explicit);
  for (const d of [...new Set(dirs)]) {
    const bin = win ? "codex.exe" : "codex";
    // Node's Windows execFile cannot safely launch npm's cmd shim. The module
    // is in ../@openai/codex for a project .bin shim and node_modules/... for a global one.
    if (win && node) {
      const script =
        p.basename(d).toLowerCase() === ".bin"
          ? p.resolve(d, "..", "@openai", "codex", "bin", "codex.js")
          : p.join(d, "node_modules", "@openai", "codex", "bin", "codex.js");
      add(node, [script]);
    }
    if (
      win &&
      (/(?:^|[\\/])WindowsApps(?:[\\/]OpenAI\.Codex_[^\\/]+)?[\\/]?$/i.test(
        d,
      ) ||
        /(?:^|[\\/])(?:Programs[\\/]Codex|OpenAI\.Codex_[^\\/]+[\\/]app)$/i.test(
          d,
        ))
    )
      continue;
    add(p.join(d, bin));
  }
  return out;
}
export const codexMessages = {
  notFound:
    "Codex CLI not found. The desktop app alone may not expose it. Install the official Codex CLI, restart Tersivo, or choose Copy Codex TOML.",
  unusable:
    "A Codex launcher was found, but it did not report a CLI version. Run codex --version in this OS account, update the CLI or choose Copy Codex TOML.",
  permission:
    "Codex could not access its profile. Check CODEX_HOME and your account permissions with codex mcp list --json. No entry was written.",
  invalid:
    "Codex reported invalid configuration. Fix the active config.toml and run codex mcp list --json before retrying. No entry was written.",
  timeout:
    "Codex inspection timed out. Run codex mcp list --json in this OS account, then retry. No entry was written.",
  unsupported:
    "Codex did not provide readable MCP metadata. Update the CLI or choose Copy Codex TOML. No entry was written.",
  newer:
    "Codex registration could not be confirmed. Inspect codex mcp get tersivo --json before retrying.",
  already:
    "The bridge is registered in this Codex CLI profile. Reopen Codex in the same OS/profile and request scene_query. Registration is not a live handshake.",
  added:
    "Registered in this Codex CLI profile. Reopen Codex in the same OS/profile and request scene_query. Registration is not a live handshake.",
  fixed:
    "Repaired only the Tersivo entry in this Codex CLI profile. Reopen Codex in the same OS/profile and request scene_query.",
  stale:
    "An old Tersivo bridge was found in the Codex CLI profile. Nothing changed. Choose Repair to update this entry only.",
  different:
    "A custom, restricted or disabled tersivo entry already exists in this Codex profile. Review it in Codex settings; nothing was overwritten.",
  changed:
    "The Codex entry or profile changed since review. Inspect again; nothing was written.",
  copied:
    "Codex TOML copied. In the active Codex profile, add the section if missing or edit its existing entry. Do not duplicate the section. Native Windows and WSL use separate profiles and paths.",
};
export const codexToml = (node: string, file: string) =>
  `[mcp_servers.tersivo]\ncommand = ${JSON.stringify(node)}\nargs = [${JSON.stringify(file)}]\n`;
const obj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const clean = (s) =>
  String(s ?? "")
    .replace(/\x1b\[[0-9;]*m/g, "")
    .replace(/^\uFEFF/, "")
    .trim();
function doc(s) {
  let text = clean(s);
  const lines = text.split(/\r?\n/);
  while (
    lines.length &&
    /^(?:WARNING:|WARN\s|Deprecated:|DeprecationWarning:)/i.test(lines[0])
  )
    lines.shift();
  text = lines
    .join("\n")
    .replace(/^\uFEFF/, "")
    .trim();
  return JSON.parse(text);
}
function classify(e) {
  const text = clean(e?.stderr) + " " + clean(e?.stdout);
  if (e?.killed || e?.code === "ETIMEDOUT") return "timeout";
  if (
    e?.code === "EACCES" ||
    /permission denied|access (?:is )?denied|отказано в доступе|os error (?:5|13)\b/i.test(
      text,
    )
  )
    return "permission";
  if (
    /(?:parse|parsing|failed to load|invalid|duplicate key|ошибка).*(?:config(?:uration)?|toml)|(?:config\.toml|toml parse error).*(?:invalid|parse|error)|TOML parse error/i.test(
      text,
    )
  )
    return "invalid";
  return null;
}
export async function inspectCodex(invoke) {
  let invalidGet = false;
  try {
    const res = await invoke(["mcp", "get", "tersivo", "--json"]);
    const r = doc(res.stdout);
    if (
      obj(r) &&
      (!r.name || r.name === "tersivo") &&
      typeof (r.transport?.command ?? r.command ?? r.transport?.type) ===
        "string"
    )
      return r;
    invalidGet = true;
  } catch (e) {
    const k = classify(e);
    if (k) throw Error(codexMessages[k]);
    if (e instanceof SyntaxError) invalidGet = true;
  }
  // This is an official config/metadata listing, not a connection probe. Do not
  // print/persist entries, including unrelated command lines, environment or URLs.
  try {
    const res = await invoke(["mcp", "list", "--json"]);
    const list = doc(res.stdout);
    if (
      !Array.isArray(list) ||
      list.some((x) => !obj(x) || typeof x.name !== "string")
    )
      throw Error();
    const xs = list.filter((x) => x.name === "tersivo");
    if (xs.length > 1) throw Error();
    if (xs.length === 1) return xs[0];
    if (invalidGet) throw Error();
    return null;
  } catch (e) {
    throw Error(codexMessages[classify(e) ?? "unsupported"]);
  }
}
function noCustomization(o, t) {
  const defaultOnly = (v) =>
    v == null ||
    v === false ||
    (Array.isArray(v) && v.length === 0) ||
    (obj(v) && Object.keys(v).length === 0);
  return (
    o.enabled !== false &&
    !o.disabled_reason &&
    Object.entries(t).every(
      ([k, v]) =>
        ["command", "args", "type"].includes(k) ||
        (["env", "env_vars", "cwd"].includes(k) && defaultOnly(v)),
    ) &&
    Object.entries(o).every(
      ([k, v]) =>
        [
          "name",
          "transport",
          "enabled",
          "disabled_reason",
          "auth_status",
        ].includes(k) ||
        ([
          "enabled_tools",
          "disabled_tools",
          "startup_timeout_sec",
          "tool_timeout_sec",
        ].includes(k) &&
          defaultOnly(v)),
    )
  );
}
function normalize(p, v) {
  if (typeof v !== "string") return "";
  return p === path.win32 ? p.normalize(v).toLowerCase() : p.normalize(v);
}
function isNode(cmd, node, p) {
  return (
    cmd === "node" ||
    (p === path.win32 && cmd?.toLowerCase() === "node.exe") ||
    normalize(p, cmd) === normalize(p, node)
  );
}
export async function registerCodex({
  candidates,
  run,
  node,
  file,
  profile,
  repairKey = "",
  platform = process.platform,
}) {
  const p = platform === "win32" ? path.win32 : path.posix,
    result = (code, msg, extra = {}) => ({
      code,
      message: codexMessages[msg],
      ...extra,
    });
  if (!candidates.length) throw Error(codexMessages.notFound);
  let selected;
  for (const c of candidates.slice(0, 8)) {
    try {
      if (
        /^codex-cli\s+\d+\.\d+\.\d+(?:[-+.]\S+)?$/m.test(
          clean((await run(c, ["--version"])).stdout),
        )
      ) {
        selected = c;
        break;
      }
    } catch {}
  }
  if (!selected) throw Error(codexMessages.unusable);
  if (!p.isAbsolute(profile)) throw Error(codexMessages.permission);
  const cli = (argv) => run(selected, argv),
    same = (a, b) => normalize(p, a) === normalize(p, b);
  const exact = (o) => {
    const t = o?.transport ?? o;
    return (
      o?.enabled !== false &&
      !o?.disabled_reason &&
      t &&
      (t.type === "stdio" || t.type === undefined) &&
      isNode(t.command, node, p) &&
      Array.isArray(t.args) &&
      t.args.length === 1 &&
      same(t.args[0], file)
    );
  };
  const config = p.join(profile, "config.toml");
  const fingerprint = () => {
    try {
      if (!fs.existsSync(config)) return "-";
      const st = fs.lstatSync(config);
      if (!st.isFile() || st.isSymbolicLink() || st.size > 4 * 1024 * 1024)
        return null;
      return createHash("sha256").update(fs.readFileSync(config)).digest("hex");
    } catch {
      return null;
    }
  };
  const base = fingerprint();
  if (base === null) throw Error(codexMessages.permission);
  const old = await inspectCodex(cli);
  if (base !== fingerprint()) return result("changed", "changed");
  // A layered profile or older CLI could omit an entry that still exists in the
  // writable TOML. Do not let an ambiguous empty list clobber that local entry.
  if (
    !old &&
    base !== "-" &&
    /(?:\[\s*['"]?mcp_servers['"]?\s*\.\s*['"]?tersivo(?:['"]|[.\]\s])|^\s*['"]?tersivo['"]?\s*=)/im.test(
      fs.readFileSync(config, "utf8"),
    )
  )
    return result("different", "different");
  if (exact(old))
    return repairKey
      ? result("changed", "changed")
      : result("existing", "already");
  const t = old?.transport;
  if (old) {
    if (
      !obj(t) ||
      t.type !== "stdio" ||
      !isNode(t.command, node, p) ||
      !Array.isArray(t.args) ||
      t.args.length !== 1 ||
      typeof t.args[0] !== "string" ||
      !p.isAbsolute(t.args[0]) ||
      !/(?:[\\/]Tersivo[\\/]mcp-bridge\.cjs|[\\/]Tersivo[\\/]resources[\\/]mcp\.js)$/i.test(
        t.args[0],
      ) ||
      !noCustomization(old, t) ||
      !simpleLocalSection(config)
    )
      return result("different", "different");
  }
  const key = createHash("sha256")
    .update(JSON.stringify([profile, base, old, file, node, selected]))
    .digest("hex")
    .slice(0, 20);
  if (old && !repairKey)
    return result("stale", "stale", { repair: "codex-repair:" + key });
  if (repairKey && (!old || key !== repairKey))
    return result("changed", "changed");
  // The official CLI updates one entry. No remove-then-add gap, no shell, and
  // no hand-built rewrite of settings. Never assume a write failed on timeout.
  if (fingerprint() !== base) return result("changed", "changed");
  try {
    await cli(["mcp", "add", "tersivo", "--", node, file]);
    if (!exact(await inspectCodex(cli))) throw Error();
  } catch {
    throw Error(codexMessages.newer);
  }
  return result(old ? "repaired" : "registered", old ? "fixed" : "added");
}
// CLI output can omit newly introduced policy fields. Restrict repair to a
// plainly generated local section with command/args only (no nested tables,
// comments inside values, aliases, custom env, policies or inherited entries).
function simpleLocalSection(file: string) {
  try {
    const txt = fs.readFileSync(file, "utf8"),
      lines = txt.split(/\r?\n/);
    const start = lines.findIndex((x) =>
      /^\s*\[mcp_servers\.tersivo\]\s*$/.test(x),
    );
    if (
      start < 0 ||
      lines.some((x) =>
        /^\s*\[+\s*mcp_servers\.(?:"tersivo"|'tersivo'|tersivo)\./.test(x),
      )
    )
      return false;
    let cmd = 0,
      args = 0;
    for (const line of lines.slice(start + 1)) {
      if (/^\s*\[/.test(line)) break;
      if (!line.trim() || line.trim().startsWith("#")) continue;
      if (/^\s*command\s*=\s*["'].*["']\s*$/.test(line)) cmd++;
      else if (/^\s*args\s*=\s*\[\s*["'].*["']\s*\]\s*$/.test(line)) args++;
      else return false;
    }
    return cmd === 1 && args === 1;
  } catch {
    return false;
  }
}
