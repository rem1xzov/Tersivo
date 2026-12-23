// Only the desktop main process owns the updater. No command, URL or executable
// path is accepted from a model, project, renderer, or release description.
const LATEST_URL = "https://github.com/rem1xzov/Tersivo/releases/latest";
const API_URL = "https://api.github.com/repos/rem1xzov/Tersivo/releases/latest";
function stable(value) {
  const match = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/.exec(
    value,
  );
  return match && match.slice(1).map(Number);
}
function isNewer(next, current) {
  const a = stable(next),
    b = stable(current);
  return (
    !!a &&
    !!b &&
    a.some((n, i) => n > b[i] && a.slice(0, i).every((x, j) => x === b[j]))
  );
}
async function readLatest(fetcher = fetch) {
  const response = await fetcher(API_URL, {
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!response.ok) throw Error(`GitHub returned ${response.status}`);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 512 * 1024) throw Error("Release response is too large");
    chunks.push(chunk);
  }
  const item = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const version =
    typeof item.tag_name === "string" && item.tag_name.startsWith("v")
      ? item.tag_name.slice(1)
      : "";
  if (item.draft !== false || item.prerelease !== false || !stable(version))
    throw Error("No stable release metadata");
  return version;
}
function createUpdates({
  mode,
  version,
  backend,
  latest = readLatest,
  openRelease,
  blocked = () => null,
  editRevision = () => 0,
}) {
  let value = Object.freeze({
    mode,
    current: version,
    phase: mode === "off" ? "disabled" : "idle",
    version: "",
    percent: 0,
    manual: false,
  });
  const set = (phase, fields = {}) => {
    value = Object.freeze({ ...value, ...fields, phase });
    return value;
  };
  // Ordinary quit must never install silently or cause loss of unsaved work.
  if (mode === "native") {
    backend.autoDownload = false;
    backend.disableWebInstaller = true; // Tersivo ships a complete NSIS installer.
    backend.autoInstallOnAppQuit = false;
    backend.allowPrerelease = false;
    backend.allowDowngrade = false;
    backend.on("error", () => {
      if (!["idle", "disabled"].includes(value.phase))
        set("error", { restartOnReady: false });
    });
    backend.on("update-available", (info) => {
      if (value.phase === "checking")
        isNewer(info.version, version)
          ? set("available", { version: info.version })
          : set("current", { version: "" });
    });
    backend.on("update-not-available", () => {
      if (value.phase === "checking") set("current", { version: "" });
    });
    backend.on("download-progress", (info) => {
      if (value.phase !== "downloading" || !Number.isFinite(info.percent))
        return;
      const percent = Math.max(
        value.percent,
        Math.min(99, Math.max(0, Math.floor(info.percent))),
      );
      if (percent !== value.percent) set("downloading", { percent });
    });
    backend.on("update-downloaded", (info) => {
      if (value.phase === "downloading" && info.version === value.version)
        set("ready", { percent: 100 });
    });
  }
  async function check(manual = true) {
    if (
      mode === "off" ||
      ["checking", "downloading", "installing", "ready"].includes(value.phase)
    )
      return value;
    if (value.phase === "available" && !manual) return value;
    set("checking", { manual, version: "", percent: 0, restartOnReady: false });
    try {
      if (mode === "native") {
        await backend.checkForUpdates();
        if (value.phase === "checking") set("error");
      } else {
        const v = await latest();
        if (!stable(v)) throw Error("Invalid release version");
        isNewer(v, version) ? set("available", { version: v }) : set("current");
      }
    } catch {
      set("error");
    }
    return value;
  }
  async function act(action) {
    if (action === "check") return check(true);
    if (action === "open" && mode === "manual") {
      const link =
        value.phase === "available" && stable(value.version)
          ? `https://github.com/rem1xzov/Tersivo/releases/tag/v${value.version}`
          : LATEST_URL;
      try {
        await openRelease(link);
      } catch {
        return { ...value, reason: "browser" };
      }
      return value;
    }
    if (mode !== "native") return value;
    if (action === "defer" && value.restartOnReady)
      return set(value.phase, { restartOnReady: false });
    if (
      (action === "download" || action === "update") &&
      value.phase === "available"
    ) {
      const oneClick = action === "update";
      const reason = oneClick && blocked();
      if (reason) return { ...value, reason };
      const authorizedRevision = editRevision();
      set("downloading", {
        manual: true,
        percent: 0,
        restartOnReady: oneClick,
      });
      try {
        await backend.downloadUpdate();
        if (value.phase === "downloading")
          set("error", { restartOnReady: false });
        // Only this particular trusted click permits a relaunch. Check again
        // after the verified package is ready, not just at the initial click.
        else if (value.phase === "ready" && value.restartOnReady) {
          set("ready", { restartOnReady: false });
          if (editRevision() === authorizedRevision && !blocked())
            return act("install");
        }
      } catch {
        set("error", { restartOnReady: false });
      }
    } else if (action === "install" && value.phase === "ready") {
      const reason = blocked();
      if (reason) return { ...value, reason };
      set("installing", { restartOnReady: false });
      // Standard per-user NSIS silent upgrade, force relaunch; OS permission
      // prompts, where required, remain entirely under Windows' control.
      try {
        backend.quitAndInstall(true, true);
      } catch {
        set("error");
      }
    }
    return value;
  }
  return {
    get state() {
      return value;
    },
    check,
    act,
  };
}
module.exports = { createUpdates, readLatest, isNewer, LATEST_URL };
