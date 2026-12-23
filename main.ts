import { createAutonomousAgent } from "./autonomous-agent";
import { requestPlan } from "./autonomous-provider";
import {saveProjectDocument} from "./project-io";
import { Project } from "./project";
import { platformerTemplate } from "./platformer2d";
import { createFileRequests } from "./project-files";
import { updateNativeMenu } from "./native-locale";
import { setLanguage, detectLanguage, language, t } from "./i18n";
import { evidenceTracker } from "./mcp-evidence";
import { sessionFile, ensureBridge, installPluginBridge } from "./platform";
import { queryScene, batch, playtest, editContext } from "./harness";
import { loadAsset, library } from "./assets";
function catalog() {
  return Object.entries(scene.assets).map(([id, { type, name }]) => ({
    id,
    type,
    name,
  }));
}
import { createUpdates } from "./updates.cjs";
import { app, BrowserWindow, ipcMain, dialog, shell } from "electron";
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
const mcpEvidence = evidenceTracker();
let lastMcp = 0,
  askId = 0;
let core,
  pending,
  revision = 0,
  updates;
let studio: Project, scene,
  file = "",
  errors = [],
  dirty = false,
  win;
const autonomous = createAutonomousAgent({
  capture() {
    if (!scene || scene.backup) throw Error("Stop live playback before starting the agent.");
    return {scene, revision, rows:scene.rows(), next:scene.next, assets:scene.assets};
  },
  unchanged(base) { return base.scene===scene && base.revision===revision && !scene.backup && updates?.state.phase!=="installing"; },
  context(rows,prompt) {
    // No original scripts, textures, models, filesystem paths or asset bytes leave the app.
    const safe=rows.map(({script,...o})=>o);
    return editContext(safe,prompt,catalog(),[],false);
  },
  stage(base) { const staged=new Scene(core,base.rows,base.assets);staged.next=base.next;return staged; },
  test:playtest,
  model(cfg,kind,input,signal,count) { return requestPlan(cfg,kind,input,signal,count,vault); },
  commit(base, actions) {
    if(base.scene!==scene || revision!==base.revision || scene.backup) throw Error("Scene changed before commit.");
    scene.batch(actions);revision++;dirty=true;pending=null;askId++;
  },
});
function error(e) {
  errors.push(String(e).slice(0, 300));
  errors = errors.slice(-10);
}
function run(op, a) {
  try {
    if (
      updates?.state.phase === "installing" &&
      !["state", "errors"].includes(op)
    )
      throw Error("Editor is restarting");
    if (op === "project_state") return studio.info();
    if (op === "project_edit") {
      const result = studio.edit(a); scene=studio.active; revision++; dirty=true; return {ok:true,...result};
    }
    if(op==="play" || op==="stop") {
      if(op==="play")studio.play();else studio.stop();
      scene=studio.active;revision++;return {ok:true};
    }
    if (op === "scene_query") return queryScene(scene.rows(), revision, a);
    if (op === "apply_batch") {
      const result = batch(scene, revision, a);
      revision++;
      dirty = true;
      return result;
    }
    if (op === "playtest") {
      if (scene.backup) throw Error("Stop live playback before a playtest");
      return playtest(scene.rows(), a);
    }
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
        platform: process.platform,
        revision,
        game: scene.game?.status(),
        lastMcp,
        assets: catalog(),
        collisions: scene.physics?.hits || [],
        updateStatus: updates?.state,
        native: scene.world.hasCpp,
        count: scene.registry.entityCount(),
        undo: !!scene.past.length,
        redo: !!scene.future.length,
        project: path.basename(file) || "Untitled",
        campaign: studio.info(),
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
// Only this tightly scoped dispatcher is reachable from project_file. The MCP client
// never supplies filenames, URLs, dialog options, method names or output locations.
const requestFile = createFileRequests({
  context: () => !win || win.isDestroyed() || scene.backup || updates?.state.phase === "installing" ? null : JSON.stringify([file,revision]),
  confirm: async action => {
    const labels={new:"Create a new project?",open:"Open a project?",save:"Save the active project?",export_web:"Export the active project as HTML5?",export_win:"Export the active project for Windows?"};
    const result = await dialog.showMessageBox(win,{type:"question",title:t("Tersivo plugin"),message:t(labels[action]),detail:t("A connected agent requested this action. You choose any file or destination."),buttons:[t("Cancel"),t("Continue")],defaultId:0,cancelId:0});
    return result.response===1;
  },
  perform: async action => {
    const result=action==="export_web" || action==="export_win"
      ? await editorCall(null,"export",action==="export_win"?"win":"web")
      : await editorCall(null,action,undefined);
    return result?.error ? "failed" : result===true || result?.entry ? "done" : "cancelled";
  },
});
ipcMain.handle("call", (event,op,a)=>editorCall(event,op,a));
async function editorCall(event, op, a) {
  try {
    if (["autoPlan","autoApprove","autoStop","autoStatus"].includes(op)) {
      if (!win || event.sender!==win.webContents || event.senderFrame!==win.webContents.mainFrame) throw Error("Agent controls require the editor window.");
      if (op==="autoStatus") return autonomous.status();
      if (op==="autoStop") return autonomous.stop(a);
      if (updates?.state.phase==="installing") throw Error("Editor is restarting");
      return op==="autoPlan" ? autonomous.start(a) : autonomous.approve(a);
    }
    if (op === "uiLanguage") {
      if (a !== "en" && a !== "ru") return { ok:false };
      if (a !== language()) { setLanguage(a); updateNativeMenu(); }
      return { ok:true };
    }
    if (op === "updater") {
      if (
        !win ||
        event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame
      )
        throw Error("Update controls require the editor window");
      return await updates.act(a);
    }
    if (
      updates?.state.phase === "installing" &&
      !["state", "viewState", "errors"].includes(op)
    )
      throw Error("Editor is restarting");
    if (op === "mcpEvidence") return mcpEvidence.read();
    if (op === "viewState") {
      const token = JSON.stringify([
        revision,
        scene.backup ? scene.frame : -1,
        lastMcp,
        dirty,
        path.basename(file),
        errors,
      ]);
      return a === token
        ? { unchanged: true, token, updateStatus: updates?.state }
        : {
            token,
            revision,
            snapshot: run("state", {}),
            updateStatus: updates?.state,
          };
    }
    if (op === "asset") return scene.assets[a]?.data;
    if(op==="importAudio"){
      if(scene.backup)throw Error("Stop playback first");
      const f=dialog.showOpenDialogSync(win,{title:t("Import level music"),properties:["openFile"],filters:[{name:"PCM WAV",extensions:["wav"]}]})?.[0];
      if(!f)return {};
      const value=loadAsset(f,"Audio"),id=randomUUID(),assets={...scene.assets,[id]:value};
      if(Object.keys(assets).length>1024 || Object.values(assets).reduce((n,x)=>n+x.data.length,0)>140000000)throw Error("Project asset limit reached");
      scene.assets=library.parse(assets);studio.edit({op:"music",id:studio.info().current,asset:id});revision++;dirty=true;return {ok:true,id};
    }
    if (op === "import") {
      if (scene.backup) return;
      const type = a.id ? "Texture" : "Model";
      const file = dialog.showOpenDialogSync(win, {
        title: t(a.id ? "Import texture" : "Import model"),
        buttonLabel: t("Import"),
        filters: [
          {
            name: t(type),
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
      if (a === "win" && process.platform !== "win32")
        throw Error(
          "Windows games must be exported on Windows. Use HTML5 on Linux.",
        );
      if (!["web", "win"].includes(a)) throw Error("Unknown target");
      const dir = dialog.showOpenDialogSync(win, {
        title: t("Choose parent folder"),
        buttonLabel: t("Choose folder"),
        properties: ["openDirectory", "createDirectory"],
      })?.[0];
      return dir ? await exportGame(dir, a, scene, studio.serialize()) : {};
    }
    if (op === "mcp") {
      const file = path.join(
        app.isPackaged ? process.resourcesPath : __dirname,
        "mcp.js",
      );
      return app.isPackaged && process.platform === "linux"
        ? ensureBridge(file)
        : file;
    }
    if (op === "key") {
      const url = endpoint(a.url);
      if (a.key !== undefined) vault(url, a.key);
      return { saved: !!vault(url) };
    }
    if (op === "ask") {
      pending = null;
      const version = revision,
        request = ++askId;
      const snapshot = scene.rows();
      // The dry-run validates edits on a disposable scene. Never execute scripts or play before approval.
      const context = a.design
        ? null
        : editContext(
            snapshot,
            a.prompt,
            catalog(),
            scene.physics?.hits || [],
            !!scene.backup,
          );
      let feedback;
      for (
        let attempt = 0;
        attempt < (a.repairOnce === true ? 2 : 1);
        attempt++
      ) {
        let result;
        try {
          result = await agent(a, context, feedback);
          if (revision !== version || askId !== request)
            throw Error("Scene or request changed. Request a fresh plan.");
          const controls = result.actions.filter(
            (x) => x.op === "play" || x.op === "stop",
          );
          if (controls.length && result.actions.length !== 1)
            throw Error("Request play or stop separately from edits.");
          if (!controls.length && result.actions.length) {
            if (scene.backup) throw Error("Stop playback before editing.");
            const preview = new Scene(
              core,
              result.replace ? [] : snapshot,
              scene.assets,
            );
            try {
              preview.next = scene.next;
              preview.batch(result.actions);
              compile(preview.rows());
            } finally {
              preview.close();
            }
          }
        } catch (e) {
          if (
            revision !== version ||
            askId !== request ||
            attempt !== 0 ||
            !a.repairOnce ||
            (!result &&
              !String(e.message).startsWith(
                "Model returned an invalid scene plan",
              ))
          )
            throw e;
          feedback = {
            diagnostic: String(e.message).slice(0, 400),
            previous: result?.actions,
          };
          continue;
        }
        pending = { version, actions: result.actions, replace: result.replace };
        return { ...result, repaired: attempt === 1 };
      }
    }
    if (op === "apply") {
      const plan = pending;
      pending = null;
      if (!plan || revision !== plan.version)
        throw Error("Scene changed. Request a fresh plan.");
      if (!plan.actions.length) return { ok: true };
      if (
        plan.actions.length === 1 &&
        ["play", "stop"].includes(plan.actions[0].op)
      ) {
        return run(plan.actions[0].op, {});
      }
      scene.batch(plan.actions, plan.replace);
      dirty = true;
      revision++;
      return { ok: true };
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
        message: t("Discard unsaved changes?"),
        buttons: [t("Cancel"), t("Discard")],
        defaultId: 0, cancelId: 0,
      }) !== 1
    )
      return;
    if (op === "new") {
      const next=new Project(core,undefined,platformerTemplate); studio.close(); studio=next;scene=studio.active;
      revision++;
      file = "";
      dirty = false;
      return true;
    }
    const filters = [{ name: t("Tersivo project"), extensions: ["tersivo"] }];
    if (op === "open") {
      const f = dialog.showOpenDialogSync(win, { title:t("Open project"), buttonLabel:t("Open"), filters })?.[0];
      if (!f) return;
      if (fs.statSync(f).size > 160000000)
        throw Error("Project exceeds 160 MB");
      const project = JSON.parse(fs.readFileSync(f, "utf8"));
      const next=new Project(core,project,platformerTemplate);
      studio.close();studio=next;scene=studio.active;
      revision++;
      file = f;
    } else {
      const f =
        file ||
        dialog.showSaveDialogSync(win, {
          filters,
          title:t("Save project"), buttonLabel:t("Save"),
          defaultPath: "Studio.tersivo",
        });
      if (!f) return;
      saveProjectDocument(f, studio.serialize());
      file = f;
    }
    dirty = false;
    return true;
  } catch (e) {
    error(e);
    return {error:"Project file operation failed."};
  }
}
app.setAppUserModelId("io.github.rem1xzov.tersivo");
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(async () => {
    setLanguage(detectLanguage(app.getLocale()));
    updateNativeMenu();
    await initialize();
    const factory = (
      await import(pathToFileURL(path.join(__dirname, "esengine.mjs")).href)
    ).default;
    core = await factory({
      wasmBinary: fs.readFileSync(path.join(__dirname, "esengine.wasm")),
    });
    studio = new Project(core,undefined,platformerTemplate); scene=studio.active;
    if (["linux","win32"].includes(process.platform)) {
      // AppImage mount paths are ephemeral. Refresh the bridge at its stable profile path.
      try {
        installPluginBridge(path.join(app.isPackaged ? process.resourcesPath : __dirname, "mcp.js"));
      } catch (e) {
        error("Could not refresh the local MCP bridge: " + e.message);
      }
    }

    const updateMode = !app.isPackaged
      ? "off"
      : process.platform === "win32"
        ? "native"
        : process.platform === "linux"
          ? "manual"
          : "off";
    updates = createUpdates({
      mode: updateMode,
      version: app.getVersion(),
      backend: updateMode === "native" ? autoUpdater : undefined,
      openRelease: (url) => shell.openExternal(url),
      editRevision: () => revision,
      blocked: () => (dirty ? "dirty" : scene.backup ? "playing" : null),
    });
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
        if(studio.tick(Math.min(0.1, (now - last) / 1000))){scene=studio.active;revision++;}
      } catch (e) {
        error(e);
        studio.stop();scene=studio.active;revision++;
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
          const { op, a, peer } = JSON.parse(body);
          if (op === "mcp_handshake") {
            mcpEvidence.observe(peer);
            return res.end(JSON.stringify({ok:true}));
          }
          mcpEvidence.observe(peer, op);
          lastMcp = Date.now();
          res.end(JSON.stringify(op === "project_file" ? requestFile(a) : run(op, a)));
        } catch {
          res.writeHead(400).end();
        }
      });
    });
    if (process.platform === "linux")
      fs.mkdirSync(path.dirname(sessionFile()), {
        recursive: true,
        mode: 0o700,
      });
    server.listen(0, "127.0.0.1", () =>
      fs.writeFileSync(
        process.platform === "linux"
          ? sessionFile()
          : path.join(app.getPath("userData"), "session.json"),
        JSON.stringify({ token, port: server.address().port }),
        { mode: 0o600 },
      ),
    );
    if (updateMode !== "off") {
      const check = () => {
        void updates.check(false);
      };
      const startup = setTimeout(check, 5000);
      const periodic = setInterval(check, 6 * 3600000);
      app.once("before-quit", () => {
        void updates.act("defer");
        clearTimeout(startup);
        clearInterval(periodic);
      });
    }
  });
