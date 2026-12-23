import { initLocale, t, diagnostic } from "./i18n";
import * as T from "three";
import { Game, initialize, hud } from "./simulation";
import { makeNode } from "./visuals";
const data = JSON.parse(document.getElementById("data").textContent);
const label = document.getElementById("hud");
initLocale();
document.title = t("Tersivo Game");
label.textContent = t("Loading…");
globalThis.call = async (op, id) => {
  if (op === "asset") return data.assets[id].data;
  label.textContent = diagnostic(id);
};
async function start() {
  await initialize();
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(45, 1, 0.05, 500),
    renderer = new T.WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  scene.background = new T.Color(0x353c47);
  scene.add(new T.HemisphereLight(0xfffaff, 0xb0c4ef, 1.35));
  document.body.append(renderer.domElement);
  camera.position.set(5, 4, 6);
  camera.lookAt(0, 0.6, 0);
  const nodes = new Map(data.rows.map((o) => [o.id, makeNode(o)]));
  let active = camera;
  for (const o of data.rows) {
    const n = nodes.get(o.id);
    (nodes.get(o.parent) || scene).add(n);
    if (n.isCamera) active = n;
  }
  window.onresize = () => {
    renderer.setSize(innerWidth, innerHeight);
    active.aspect = innerWidth / innerHeight;
    active.updateProjectionMatrix();
  };
  window.onresize();
  let game;
  const reset = () => {
    game?.close();
    game = new Game(structuredClone(data.rows), data.code);
  };
  reset();
  window.onkeydown = (e) => {
    if (e.code === "KeyR") reset();
    else game.keys.add(e.code);
  };
  window.onkeyup = (e) => game.keys.delete(e.code);
  window.onblur = () => game.keys.clear();
  let last = performance.now();
  function draw(now) {
    try {
      game.step(Math.min(0.1, (now - last) / 1000));
      last = now;
      for (const o of game.rows) {
        const n = nodes.get(o.id);
        n.visible = !game.hidden.has(o.id);
        n.position.fromArray(o.p);
        n.rotation.set(...o.r.map(T.MathUtils.degToRad), "YXZ");
        n.scale.fromArray(o.s);
      }
      label.textContent = hud(game.status(), t) + "     " + t("R · Restart");
      renderer.render(scene, active);
      requestAnimationFrame(draw);
    } catch (e) {
      label.textContent = diagnostic(e);
    }
  }
  requestAnimationFrame(draw);
}
start().catch((e) => (label.textContent = diagnostic(e)));
