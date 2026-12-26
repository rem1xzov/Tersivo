import fs from "node:fs/promises";
import path from "node:path";
import { Game } from "./simulation";
import { exportAndroid } from "./android-export";
import { compile } from "./compile";
export async function exportGame(parent, target, scene, doc?) {
  const shape = doc || {
    id: "standalone",
    title: "Tersivo Game",
    menu: false,
    start: "single",
    levels: [
      {
        id: "single",
        name: "Level 1",
        next: null,
        music: null,
        objects: scene.rows(),
      },
    ],
    assets: scene.assets,
  };
  const used = new Set();
  const levels = shape.levels.map(
    ({ id, name, next, music, objects: rows }) => {
      const code = compile(rows),
        trial = new Game(structuredClone(rows), code);
      try {
        trial.setUiTimelines(shape.ui||[]);
        trial.step(1 / 60);
      } finally {
        trial.close();
      }
      for (const o of rows) {
        used.add(o.texture);
        used.add(o.asset);
      }
      used.add(music);
      return { id, name, next, music, rows, code };
    },
  );
  // Project.serialize returns the live document. Freeze all payload bytes
  // before yielding to editor commands, including the Android title.
  const {id: projectId, title: projectTitle} = shape;
  const assets = Object.fromEntries(
    Object.entries(shape.assets).filter(([id]) => used.has(id)),
  );
  const data = JSON.stringify({
    id: shape.id,
    title: shape.title,
    menu: shape.menu,
    ui: shape.ui || [],
    start: shape.start,
    levels,
    assets,
  }).replaceAll("<", "\\u003c");
  const dir = await fs.mkdtemp(path.join(parent, "Tersivo-Game-"));
  const win = target === "win";
  const android = target === "android-project" || target === "android-apk";
  const root = android ? path.join(dir,"app","src","main","assets","game") : win ? path.join(dir, "resources", "app") : dir;
  await fs.mkdir(root, { recursive: true });
  const script = await fs.readFile(path.join(__dirname, "player.js"), "utf8");
  const html =
    '<!doctype html><meta charset="utf-8"><title>Tersivo Game</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>[hidden]{display:none!important}#campaign-menu{position:fixed;inset:0;display:grid;place-items:center;z-index:5;background:#0b141ee6;color:#e3f0ef;font:16px system-ui}#campaign-menu>div{max-width:28rem;padding:2rem}#campaign-menu h1{font-size:clamp(2rem,7vw,3.8rem);line-height:1.04;margin:0 0 1.5rem}#campaign-menu button,#campaign-tools button{border:1px solid #87bdb8;background:#183535;color:white;padding:.65rem .95rem;border-radius:.5rem;cursor:pointer;margin:.25rem}#campaign-menu p{font-size:.875rem;opacity:.8}#campaign-tools{position:fixed;bottom:1rem;right:1rem;z-index:4}body{margin:0;background:#20232b;overflow:hidden}#hud{position:absolute;top:16px;left:16px;padding:12px;background:#13232ee8;color:white;font:16px system-ui;white-space:pre-wrap}</style><div id="hud">Loading…</div><script type="application/json" id="data">' +
    data +
    "</script><script>" +
    script.replace(/<\/script/gi, "<\\/script") +
    "</script>";
  await fs.writeFile(path.join(root, "index.html"), html);
  for (const name of ["Dependencies.txt", "THREE-LICENSE", "LICENSE", "NOTICE"])
    await fs.copyFile(path.join(__dirname, name), path.join(dir, name));
  await fs.copyFile(
    path.join(__dirname, "../LICENSE"),
    path.join(dir, "Tersivo-LICENSE"),
  );
  if (android) return exportAndroid(dir,target,projectId,projectTitle);
  if (win) {
    const base = path.dirname(process.execPath);
    await fs.copyFile(process.execPath, path.join(dir, "Game.exe"));
    for (const name of await fs.readdir(base))
      if (
        /^(locales|LICENSE|LICENSE[.]electron[.]txt|LICENSES[.]chromium[.]html|[\w.-]+\.(dll|pak|bin|dat)|vk_swiftshader_icd.json)$/i.test(
          name,
        )
      )
        await fs.cp(path.join(base, name), path.join(dir, name), {
          recursive: true,
        });
    await fs.copyFile(
      path.join(__dirname, "logo.png"),
      path.join(root, "logo.png"),
    );
    await fs.writeFile(
      path.join(root, "package.json"),
      JSON.stringify({ name: "tersivo-game", main: "main.js" }),
    );
    await fs.writeFile(
      path.join(root, "main.js"),
      `const {app,BrowserWindow}=require("electron")
 let win
 app.whenReady().then(()=>{win=new BrowserWindow({width:1152,height:720,icon:__dirname+"/logo.png",autoHideMenuBar:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}})
 win.webContents.setWindowOpenHandler(()=>({action:"deny"}))
 win.webContents.on("will-navigate",e=>e.preventDefault())
 win.loadFile(__dirname+"/index.html")})`,
    );
  }
  return { dir, entry: path.join(dir, win ? "Game.exe" : "index.html") };
}
