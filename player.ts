import { initLocale, t, diagnostic } from "./i18n";
import * as T from "three";
import { Game, initialize, hud } from "./simulation";
import { makeNode, disposeNode } from "./visuals";
import { sizeCamera2D, stepSprite } from "./render2d";
import { createCampaignUI } from "./campaign-ui";
const data = JSON.parse(document.getElementById("data")!.textContent!),
  label = document.getElementById("hud")!;
initLocale();
document.title = data.title === "Tersivo Game" ? t(data.title) : data.title;
label.textContent = t("Loading…");
globalThis.call = async (op, id) => {
  if (op === "asset") return data.assets[id].data;
  label.textContent = diagnostic(id);
};
async function start() {
  await initialize();
  const world = new T.Scene(),
    camera = new T.PerspectiveCamera(45, 1, 0.05, 500),
    renderer = new T.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  world.background = new T.Color(0x353c47);
  world.add(new T.HemisphereLight(0xfffaff, 0xb0c4ef, 1.35));
  document.body.append(renderer.domElement);
  camera.position.set(5, 4, 6);
  camera.lookAt(0, 0.6, 0);
  const levels = new Map(data.levels.map((l) => [l.id, l])),
    nodes = new Map();
  let active: any = camera,
    level: any,
    game: Game | null = null,
    last = performance.now();
  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    const aspect = innerWidth / Math.max(1, innerHeight);
    if (!sizeCamera2D(active, aspect)) {
      active.aspect = aspect;
      active.updateProjectionMatrix();
    }
  }
  function unload() {
    game?.close();
    game = null;
    for (const n of nodes.values()) disposeNode(n);
    nodes.clear();
    active = camera;
  }
  function enter(id: string) {
    unload();
    level = levels.get(id);
    game = new Game(structuredClone(level.rows), level.code);
    let two: any = null;
    for (const o of level.rows) {
      const n = makeNode(o);
      n.userData.editorId = o.id;
      nodes.set(o.id, n);
    }
    for (const o of level.rows) {
      const n = nodes.get(o.id);
      (nodes.get(o.parent) || world).add(n);
      if (n.isCamera) {
        active = n;
        if (o.camera2d) two = n;
      }
    }
    if (two) active = two;
    resize();
    ui.setLevel(level);
    last = performance.now();
  }
  const ui = createCampaignUI(data, enter, () => {
    game?.keys.clear();
    last = performance.now();
  });
  window.onresize = resize;
  resize();
  if (data.menu) {
    ui.show(false);
    label.textContent = "";
  } else enter(data.start);
  window.onkeydown = (e) => {
    if (e.code === "Escape" && game && (data.menu || data.levels.length > 1)) {
      if (e.repeat) return;
      if (ui.paused) {
        ui.hide();
        last = performance.now();
      } else {
        game.keys.clear();
        ui.show(true);
      }
      return;
    }
    if (
      !game ||
      ui.paused ||
      (e.target instanceof HTMLButtonElement &&
        (e.code === "Space" || e.code === "Enter"))
    )
      return;
    if (e.code === "KeyR" && !e.repeat) enter(level.id);
    else game.keys.add(e.code);
  };
  window.onkeyup = (e) => game?.keys.delete(e.code);
  window.onblur = () => game?.keys.clear();
  function draw(now: number) {
    try {
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      if (game && !ui.paused) {
        game.step(dt);
        if (game.result === "You win" && level.next) enter(level.next);
        for (const o of game.rows) {
          const n = nodes.get(o.id);
          n.visible = !game.hidden.has(o.id);
          n.position.fromArray(o.p);
          n.rotation.set(...o.r.map(T.MathUtils.degToRad), "YXZ");
          n.scale.fromArray(o.s);
          if (o.sprite2d) stepSprite(n, o.sprite2d, game.time);
        }
        label.textContent =
          (data.levels.length > 1 ? level.name + "   ·   " : "") +
          hud(game.status(), t) +
          "     " +
          t("R · Restart");
        renderer.render(world, active);
      }
      requestAnimationFrame(draw);
    } catch (e) {
      label.textContent = diagnostic(e);
      unload();
      ui.close();
    }
  }
  requestAnimationFrame(draw);
}
start().catch((e) => (label.textContent = diagnostic(e)));
