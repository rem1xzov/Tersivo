import fs from "node:fs/promises";
import path from "node:path";
import { Game } from "./simulation";
import { compile } from "./compile";
export async function exportGame(parent, target, scene) {
  const rows = scene.rows(),
    code = compile(rows);
  const trial = new Game(structuredClone(rows), code);
  try {
    trial.step(1 / 60);
  } finally {
    trial.close();
  }
  const dir = await fs.mkdtemp(path.join(parent, "Tersivo-Game-"));
  const win = target === "win";
  const root = win ? path.join(dir, "resources", "app") : dir;
  await fs.mkdir(root, { recursive: true });
  const script = await fs.readFile(path.join(__dirname, "player.js"), "utf8");
  const used = new Set(rows.flatMap((o) => [o.texture, o.asset]));
  const assets = Object.fromEntries(
    Object.entries(scene.assets).filter(([id]) => used.has(id)),
  );
  const data = JSON.stringify({ rows, code, assets }).replaceAll(
    "<",
    "\\u003c",
  );
  const html =
    '<!doctype html><meta charset="utf-8"><title>Tersivo Game</title><style>body{margin:0;background:#20232b;overflow:hidden}#hud{position:absolute;top:16px;left:16px;padding:12px;background:#13232ee8;color:white;font:16px system-ui;white-space:pre-wrap}</style><div id="hud">Loading…</div><script type="application/json" id="data">' +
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
