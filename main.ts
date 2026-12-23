import { app, BrowserWindow, ipcMain, dialog } from "electron";
import { Scene } from "./scene";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { randomUUID } from "node:crypto";
import { autoUpdater } from "electron-updater";
let scene = new Scene(),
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
    if (op === "errors") return errors;
    if (op === "state")
      return {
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
    if (["set", "create"].includes(op)) dirty = true;
    return { ok: true, id };
  } catch (e) {
    error(e);
    return { error: String(e) };
  }
}
ipcMain.handle("call", async (_, op, a) => {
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
      scene = new Scene();
      file = "";
      dirty = false;
      return true;
    }
    const filters = [{ name: "Tersivo project", extensions: ["tersivo"] }];
    if (op === "open") {
      const f = dialog.showOpenDialogSync(win, { filters })?.[0];
      if (!f) return;
      scene = new Scene(JSON.parse(fs.readFileSync(f, "utf8")).objects);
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
        JSON.stringify({ version: 1, objects: scene.rows() }, null, 2),
      );
      file = f;
    }
    dirty = false;
    return true;
  } catch (e) {
    error(e);
  }
});
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(() => {
    win = new BrowserWindow({
      width: 1340,
      height: 840,
      minWidth: 940,
      minHeight: 600,
      autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, "../preload.js") },
    });
    win.loadFile(path.join(__dirname, "../index.html"));
    win.on("closed", () => app.quit());
    let last = performance.now();
    setInterval(() => {
      let now = performance.now();
      scene.tick(Math.min(0.1, (now - last) / 1000));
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
        if (body.length > 8192) req.destroy();
      });
      req.on("end", () => {
        try {
          let { op, a } = JSON.parse(body);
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
      const check = () => autoUpdater.checkForUpdates().catch(error);
      check();
      setInterval(check, 6 * 3600000);
    }
  });
