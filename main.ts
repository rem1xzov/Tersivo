import { loadAsset, library } from "./assets";
function catalog() {
  return Object.entries(scene.assets).map(([id, { type, name }]) => ({
    id,
    type,
    name,
  }));
}
import { app, BrowserWindow, ipcMain, dialog } from "electron";
import { Scene } from "./scene";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { autoUpdater } from "electron-updater";
import { agent, endpoint } from "./agent";
import { vault } from "./vault";
import { pathToFileURL } from "node:url";
import { initialize, Game } from "./simulation";
import { compile } from "./compile";
import { exportGame } from "./export";
import { connect } from "./connect";
let lastMcp = 0;
let core,
  pending,
  revision = 0,
  update = "";
let scene,
  file = "",
  errors = [],
  dirty = false,
  win;
function error(e) {
  errors.push(String(e).slice(0, 300));
  errors = errors.slice(-10);
}
function run(op, a) {
  try {
    if (op === "input") {
      if (!Array.isArray(a?.keys)) throw Error("Expected keys array");
      if (!scene.game) return { ok: false };
      scene.game.keys = new Set(
        a.keys.filter((k) =>
          ["KeyW", "KeyA", "KeyS", "KeyD", "Space"].includes(k),
        ),
      );
      return { ok: true };
    }
    if (op === "assets") return catalog();
    if (op === "collisions") return scene.physics?.hits || [];
    if (op === "errors") return errors;
    if (op === "state")
      return {
        version: app.getVersion(),
        game: scene.game?.status(),
        lastMcp,
        assets: catalog(),
        collisions: scene.physics?.hits || [],
        update,
        native: scene.world.hasCpp,
        count: scene.registry.entityCount(),
        undo: !!scene.past.length,
        redo: !!scene.future.length,
        project: path.basename(file) || "Untitled",
        dirty,
        playing: !!scene.backup,
        frame: scene.frame,
        objects: scene.rows(),
        errors,
      };
    if (op === "report") {
      error(a);
      return;
    }
    let id = scene.run(op, a);
    revision++;
    if (["set", "create", "delete", "undo", "redo"].includes(op)) dirty = true;
    return { ok: true, id };
  } catch (e) {
    error(e);
    return { error: String(e) };
  }
}
ipcMain.handle("call", async (_, op, a) => {
  try {
    if (op === "asset") return scene.assets[a]?.data;
    if (op === "import") {
      if (scene.backup) return;
      const type = a.id ? "Texture" : "Model";
      const file = dialog.showOpenDialogSync(win, {
        filters: [
          {
            name: type,
            extensions: a.id ? ["png", "jpg", "jpeg"] : ["glb", "gltf"],
          },
        ],
      })?.[0];
      if (!file) return;
      const value = loadAsset(file, type);
      const id = randomUUID();
      const assets = { ...scene.assets, [id]: value };
      if (
        Object.values(assets).reduce((n, x) => n + x.data.length, 0) > 140000000
      )
        throw Error("Project asset limit reached");
      scene.assets = library.parse(assets);
      const result = a.id
        ? run("set", { id: a.id, texture: id })
        : run("create", {
            kind: "Model",
            name: value.name.slice(0, 64),
            asset: id,
            p: [0, 0, 0],
          });
      if (result.error) delete scene.assets[id];
      return result;
    }
    if (op === "validateScript") {
      const row = scene.rows().find((o) => o.id === a.id);
      if (!row) throw Error("Select an object");
      if (!a.script) return { ok: true };
      row.script = a.script;
      const trial = new Game([row], compile([row]));
      try {
        trial.step(0.016);
      } finally {
        trial.close();
      }
      return { ok: true };
    }
    if (op === "connect")
      return await connect(
        a,
        path.join(app.isPackaged ? process.resourcesPath : __dirname, "mcp.js"),
      );
    if (op === "export") {
      if (scene.backup) throw Error("Stop playback before exporting");
      if (!["web", "win"].includes(a)) throw Error("Unknown target");
      const dir = dialog.showOpenDialogSync(win, {
        title: "Choose parent folder",
        properties: ["openDirectory", "createDirectory"],
      })?.[0];
      return dir ? await exportGame(dir, a, scene) : {};
    }
    if (op === "mcp")
      return path.join(
        app.isPackaged ? process.resourcesPath : __dirname,
        "mcp.js",
      );
    if (op === "key") {
      const url = endpoint(a.url);
      if (a.key !== undefined) vault(url, a.key);
      return { saved: !!vault(url) };
    }
    if (op === "ask") {
      pending = null;
      const version = revision;
      const result = await agent(a, {
        assets: catalog(),
        collisions: scene.physics?.hits || [],
        objects: scene.rows(),
        playing: !!scene.backup,
      });
      pending = { version, actions: result.actions, replace: result.replace };
      return result;
    }
    if (op === "apply") {
      const plan = pending;
      pending = null;
      if (!plan || revision !== plan.version)
        throw Error("Scene changed. Request a fresh plan.");
      if (scene.backup && plan.actions.length > 1)
        throw Error("Stop first, then request the edit.");
      const game = scene.game;
      const past = scene.past.slice(),
        future = scene.future.slice(),
        rows = scene.rows(),
        backup = scene.backup,
        frame = scene.frame;
      try {
        if (plan.replace) {
          if (scene.backup) throw Error("Stop playback first");
          scene.restore([]);
        }
        for (const { op, ...args } of plan.actions) scene.run(op, args);
        if (
          plan.actions.some((x) => ["set", "create", "delete"].includes(x.op))
        ) {
          scene.past = [...past, backup || rows].slice(-40);
          dirty = true;
        }
        revision++;
        return { ok: true };
      } catch (e) {
        if (scene.game !== game) scene.game?.close();
        scene.restore(rows);
        scene.game = game;
        scene.backup = backup;
        scene.frame = frame;
        scene.past = past;
        scene.future = future;
        throw e;
      }
    }
  } catch (e) {
    return { error: String(e.message).slice(0, 200) };
  }
  if (!["new", "open", "save"].includes(op)) return run(op, a);
  if (scene.backup) return error("Stop playback first");
  try {
    if (
      op !== "save" &&
      dirty &&
      dialog.showMessageBoxSync(win, {
        message: "Discard unsaved changes?",
        buttons: ["Cancel", "Discard"],
      }) !== 1
    )
      return;
    if (op === "new") {
      scene.close();
      scene = new Scene(core);
      revision++;
      file = "";
      dirty = false;
      return true;
    }
    const filters = [{ name: "Tersivo project", extensions: ["tersivo"] }];
    if (op === "open") {
      const f = dialog.showOpenDialogSync(win, { filters })?.[0];
      if (!f) return;
      if (fs.statSync(f).size > 160000000)
        throw Error("Project exceeds 160 MB");
      const project = JSON.parse(fs.readFileSync(f, "utf8"));
      if (!Array.isArray(project.objects)) throw Error("Invalid scene");
      const next = new Scene(
        core,
        project.objects,
        library.parse(project.assets || {}),
      );
      scene.close();
      scene = next;
      revision++;
      file = f;
    } else {
      const f =
        file ||
        dialog.showSaveDialogSync(win, {
          filters,
          defaultPath: "Studio.tersivo",
        });
      if (!f) return;
      fs.writeFileSync(
        f,
        JSON.stringify(
          { version: 2, assets: scene.assets, objects: scene.rows() },
          null,
          2,
        ),
      );
      file = f;
    }
    dirty = false;
    return true;
  } catch (e) {
    error(e);
  }
});
app.setAppUserModelId("io.github.rem1xzov.tersivo");
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(async () => {
    await initialize();
    const factory = (
      await import(pathToFileURL(path.join(__dirname, "esengine.mjs")).href)
    ).default;
    core = await factory({
      wasmBinary: fs.readFileSync(path.join(__dirname, "esengine.wasm")),
    });
    scene = new Scene(core);

    win = new BrowserWindow({
      icon: path.join(__dirname, "tersivo.ico"),
      width: 1420,
      height: 920,
      minWidth: 940,
      minHeight: 600,
      autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, "../preload.js") },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.loadFile(path.join(__dirname, "../index.html"));
    win.on("closed", () => app.quit());
    let last = performance.now();
    setInterval(() => {
      let now = performance.now();
      try {
        scene.tick(Math.min(0.1, (now - last) / 1000));
      } catch (e) {
        error(e);
        scene.run("stop");
      }
      last = now;
    }, 16);
    const token = randomUUID();
    const server = http.createServer((req, res) => {
      if (
        req.headers.authorization !== "Bearer " + token ||
        req.headers.origin ||
        req.method !== "POST"
      )
        return res.writeHead(403).end();
      let body = "";
      req.on("data", (d) => {
        body += d;
        if (body.length > 32768) req.destroy();
      });
      req.on("end", () => {
        try {
          let { op, a } = JSON.parse(body);
          lastMcp = Date.now();
          res.end(JSON.stringify(run(op, a)));
        } catch {
          res.writeHead(400).end();
        }
      });
    });
    server.listen(0, "127.0.0.1", () =>
      fs.writeFileSync(
        path.join(app.getPath("userData"), "session.json"),
        JSON.stringify({ token, port: server.address().port }),
        { mode: 0o600 },
      ),
    );
    if (app.isPackaged) {
      autoUpdater.on("error", error);
      autoUpdater.on(
        "update-available",
        (info) => (update = "Downloading " + info.version),
      );
      autoUpdater.on(
        "update-downloaded",
        (info) => (update = "Restart to install " + info.version),
      );

      const check = () => autoUpdater.checkForUpdates().catch(error);
      check();
      setInterval(check, 6 * 3600000);
    }
  });
