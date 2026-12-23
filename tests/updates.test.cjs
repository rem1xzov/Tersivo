const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  { EventEmitter } = require("node:events");
const {
  createUpdates,
  readLatest,
  isNewer,
  LATEST_URL,
} = require("../src/updates.cjs");
class Driver extends EventEmitter {
  checkForUpdates = async () =>
    this.emit("update-available", { version: "0.0.7" });
  downloadUpdate = async () =>
    this.emit("update-downloaded", { version: "0.0.7" });
  installs = [];
  quitAndInstall(...args) {
    this.installs.push(args);
  }
}
function native(opts = {}) {
  const backend = new Driver(),
    u = createUpdates({ mode: "native", version: "0.0.6", backend, ...opts });
  return { backend, u };
}
test("no automatic download, no install-on-quit, stable-only and no downgrade", async () => {
  const { u, backend } = native();
  assert.equal(backend.autoInstallOnAppQuit, false);
  assert.equal(backend.autoDownload, false);
  assert.equal(backend.allowDowngrade, false);
  assert.equal(backend.allowPrerelease, false);
  await u.act("install");
  assert.equal(backend.installs.length, 0);
  await u.check(false);
  assert.equal(u.state.phase, "available");
  assert.equal(u.state.manual, false);
  await u.check(false);
  assert.equal(u.state.phase, "available");
  assert.equal(backend.installs.length, 0);
});
test("coalesces overlapping checks and downloads; bounded integer progress; never installs on completion", async () => {
  const { u, backend } = native();
  let checked = 0,
    downloaded = 0,
    finish;
  backend.checkForUpdates = async () => {
    checked++;
    await new Promise((r) => (finish = r));
    backend.emit("update-available", { version: "0.0.7" });
  };
  const c = u.check();
  await u.check();
  assert.equal(checked, 1);
  finish();
  await c;
  backend.downloadUpdate = async () => {
    downloaded++;
    await new Promise((r) => (finish = r));
    backend.emit("update-downloaded", { version: "0.0.7" });
  };
  const d = u.act("download");
  backend.emit("download-progress", { percent: 30.98 });
  assert.equal(u.state.percent, 30);
  backend.emit("download-progress", { percent: -2 });
  assert.equal(u.state.percent, 30);
  backend.emit("download-progress", { percent: 101 });
  assert.equal(u.state.percent, 99);
  await u.act("download");
  await u.act("install");
  await u.check();
  assert.equal(downloaded, 1);
  assert.equal(checked, 1);
  finish();
  await d;
  assert.equal(u.state.phase, "ready");
  assert.equal(u.state.percent, 100);
  assert.equal(backend.installs.length, 0);
});
test("restart requires an explicit request and a clean stopped scene", async () => {
  let reason = "dirty";
  const { u, backend } = native({ blocked: () => reason });
  await u.check();
  await u.act("download");
  assert.equal((await u.act("install")).reason, "dirty");
  reason = "playing";
  assert.equal((await u.act("install")).reason, "playing");
  assert.equal(u.state.phase, "ready");
  assert.equal(backend.installs.length, 0);
  reason = null;
  await u.act("install");
  await u.act("install");
  assert.equal(u.state.phase, "installing");
  assert.deepEqual(backend.installs, [[true, true]]);
});
test("bad metadata or lost download yields no install; explicit retry works", async () => {
  const { u, backend } = native();
  backend.checkForUpdates = async () =>
    backend.emit("update-available", { version: "0.0.3" });
  await u.check();
  assert.equal(u.state.phase, "current");
  backend.checkForUpdates = async () =>
    backend.emit("update-available", { version: "0.0.7" });
  await u.check();
  backend.downloadUpdate = async () => {
    throw Error("offline");
  };
  await u.act("download");
  assert.equal(u.state.phase, "error");
  await u.act("install");
  assert.deepEqual(backend.installs, []);
  await u.check();
  assert.equal(u.state.phase, "available");
  backend.downloadUpdate = async () =>
    backend.emit("update-downloaded", { version: "0.0.8" });
  await u.act("download");
  assert.equal(u.state.phase, "error");
});
test("Linux never launches an installer; only opens a hardcoded release page on a user click", async () => {
  const links = [];
  let version = "0.1.0";
  const u = createUpdates({
    mode: "manual",
    version: "0.0.9",
    latest: async () => version,
    openRelease: (url) => links.push(url),
  });
  await u.check(false);
  assert.equal(u.state.version, "0.1.0");
  for (const a of ["download", "install", "https://bad.invalid"])
    await u.act(a);
  assert.deepEqual(links, []);
  await u.act("open");
  assert.deepEqual(links, [
    "https://github.com/rem1xzov/Tersivo/releases/tag/v0.1.0",
  ]);
  version = "0.1.1/../outside";
  await u.check();
  assert.equal(u.state.phase, "error");
  await u.act("open");
  assert.equal(links.at(-1), LATEST_URL);
});
test("development installs are offline; stable versions are compared numerically", async () => {
  const u = createUpdates({
    mode: "off",
    version: "0.0.6",
    latest: () => assert.fail(),
  });
  await u.check();
  assert.equal(u.state.phase, "disabled");
  for (const next of [
    "0.0.6",
    "0.0.3",
    "1.0.0-beta.1",
    "0.1.1/../../",
    "00.1.0",
  ])
    assert.equal(isNewer(next, "0.0.6"), false);
  assert.equal(isNewer("0.0.13", "0.0.9"), true);
});
test("Linux release metadata has a cap and rejects drafts and prereleases", async () => {
  const ok = { draft: false, prerelease: false, tag_name: "v0.0.7" };
  const get = (item) => async () => Response.json(item);
  assert.equal(await readLatest(get(ok)), "0.0.7");
  for (const invalid of [
    { ...ok, draft: true },
    { ...ok, prerelease: true },
    { ...ok, tag_name: "beta" },
    { ...ok, name: "x".repeat(600000) },
  ])
    await assert.rejects(readLatest(get(invalid)));
  await assert.rejects(
    readLatest(async () => new Response(null, { status: 404 })),
  );
});
test("one clean Update and restart click downloads then silently upgrades and relaunches exactly once", async () => {
  const { u, backend } = native();
  await u.check(false);
  assert.equal(backend.installs.length, 0);
  await u.act("update");
  assert.equal(u.state.phase, "installing");
  assert.deepEqual(backend.installs, [[true, true]]);
  await u.act("install");
  assert.equal(backend.installs.length, 1);
});
test("work begun while downloading, or explicit Install later, consumes one-click restart consent", async () => {
  for (const stop of ["dirty", "playing", "revision", "defer"]) {
    let blocker = null,
      revision = 1,
      finish;
    const { u, backend } = native({
      blocked: () => blocker,
      editRevision: () => revision,
    });
    backend.downloadUpdate = async () => {
      await new Promise((r) => (finish = r));
      backend.emit("update-downloaded", { version: "0.0.7" });
    };
    await u.check();
    const update = u.act("update");
    assert.equal(u.state.restartOnReady, true);
    if (stop === "revision") revision++;
    else if (stop === "defer") await u.act("defer");
    else blocker = stop;
    finish();
    await update;
    assert.equal(u.state.phase, "ready");
    assert.equal(u.state.restartOnReady, false);
    assert.equal(backend.installs.length, 0);
    blocker = null;
    await u.check();
    assert.equal(backend.installs.length, 0);
    await u.act("install");
    assert.deepEqual(backend.installs, [[true, true]]);
  }
});
test("one-click cannot start with dirty state or auto-restart following failed verification", async () => {
  let blocker = "dirty";
  const { u, backend } = native({ blocked: () => blocker });
  await u.check();
  assert.equal((await u.act("update")).reason, "dirty");
  assert.equal(u.state.phase, "available");
  blocker = null;
  backend.downloadUpdate = async () => {
    throw Error("verification failed");
  };
  await u.act("update");
  assert.equal(u.state.phase, "error");
  assert.equal(backend.installs.length, 0);
});
