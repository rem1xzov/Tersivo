// Exercises the real NsisUpdater against a disposable loopback release feed.
// Node uses node:http; the optional Windows job uses native Electron networking
// and the actual NSIS artifact. No installer is executed by either test.
const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { createHash } = require("node:crypto"),
  { createServer } = require("node:http"),
  { once } = require("node:events");
const { NsisUpdater } = require("electron-updater");
const {
  ElectronHttpExecutor,
} = require("electron-updater/out/electronHttpExecutor");
const { createUpdates } = require("../src/updates.cjs");
const native = !!process.versions.electron;
async function verify() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "tersivo-update-feed-"));
  if (native) {
    const { app } = require("electron");
    app.setPath("userData", base);
    await app.whenReady();
  }
  const src = native ? process.argv[2] : null;
  if (native)
    assert(
      src && fs.statSync(src).isFile(),
      "Pass the built Windows installer from dist/",
    );
  const installer = src ? fs.readFileSync(src) : Buffer.alloc(1024 * 1024, 65);
  const digest = (b) => createHash("sha512").update(b).digest("base64");
  const next = "99.0.0",
    name = `Tersivo-Setup-${next}.exe`,
    hash = digest(installer);
  let requests = 0,
    metadata = 0;
  const server = createServer((req, res) => {
    const uri = new URL(req.url, "http://127.0.0.1").pathname;
    if (["/latest.yml", "/latest-linux.yml", "/latest-mac.yml"].includes(uri)) {
      metadata++;
      res.end(
        `version: ${next}\nfiles:\n  - url: ${name}\n    sha512: ${hash}\n    size: ${installer.length}\npath: ${name}\nsha512: ${hash}\nreleaseDate: '2026-01-01T00:00:00.000Z'\n`,
      );
    } else if (uri === `/${name}`) {
      requests++;
      res.writeHead(200, {
        "Content-Length": installer.length,
        "Content-Type": "application/octet-stream",
      });
      res.end(installer);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const config = path.join(base, "updater.yml");
    fs.writeFileSync(config, "updaterCacheDirName: test-cache\n");
    const adapter = {
      version: "0.0.5",
      name: "TersivoUpdateSmoke",
      isPackaged: true,
      baseCachePath: base,
      userDataPath: base,
      appUpdateConfigPath: config,
      whenReady: async () => {},
      quit: () => assert.fail("Unrequested quit"),
      relaunch: () => assert.fail("Unrequested relaunch"),
      onQuit: () => assert.fail("Unrequested install-on-quit hook"),
    };
    const driver = new NsisUpdater(null, adapter);
    driver.logger = null;
    driver.disableDifferentialDownload = true;
    const transport = new ElectronHttpExecutor();
    if (!native) {
      const http = require("node:http");
      transport.createRequest = (options, cb) => http.request(options, cb);
      transport.addRedirectHandlers = () => {};
    }
    driver.httpExecutor = transport;
    driver.setFeedURL({
      provider: "generic",
      url: `http://127.0.0.1:${server.address().port}/`,
      useMultipleRangeRequest: false,
    });
    let progress = 0;
    driver.on("download-progress", () => progress++);
    driver.on("error", (e) => console.error("Fixture updater:", e.message));
    const u = createUpdates({
      mode: "native",
      version: adapter.version,
      backend: driver,
    });
    await u.check();
    assert.equal(u.state.phase, "available");
    assert.equal(u.state.version, next);
    assert(metadata > 0);
    assert.equal(requests, 0);
    await u.act("download");
    assert.equal(u.state.phase, "ready");
    assert.equal(u.state.percent, 100);
    assert(progress > 0);
    assert.equal(requests, 1);
    const pending = path.join(base, "test-cache", "pending");
    const cached = fs.readdirSync(pending).find((x) => x.endsWith(".exe"));
    assert(cached);
    assert.equal(digest(fs.readFileSync(path.join(pending, cached))), hash);
    console.log(
      `PASS real NsisUpdater: latest.yml -> manual download -> progress -> verified cache; ${native ? "Electron + actual Windows installer" : "Node transport + inert fixture"}; no install or restart`,
    );
  } finally {
    server.closeAllConnections();
    if (server.listening) await new Promise((r) => server.close(r));
    if (!native) fs.rmSync(base, { recursive: true, force: true });
  }
}
verify().then(
  () => {
    if (native) require("electron").app.exit(0);
  },
  (e) => {
    console.error(e);
    if (native) require("electron").app.exit(1);
    else process.exitCode = 1;
  },
);
