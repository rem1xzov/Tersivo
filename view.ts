import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
const $ = (id) => document.getElementById(id);
window.onerror = (m) => {
  $("log").textContent = m;
  call("report", String(m));
};
window.onunhandledrejection = (e) => call("report", String(e.reason));
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(45, 1, 0.05, 500),
  game = camera.clone(),
  renderer = new T.WebGLRenderer({ antialias: true });
const port = $("port");
port.append(renderer.domElement);
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
scene.background = new T.Color(0x353c47);
const grid = new T.GridHelper(60, 60, 0x758594, 0x505864);
grid.position.y = 0.005;
scene.add(grid, new T.HemisphereLight(0xfffaff, 0xb0c4ef, 1.35));
const orbit = new OrbitControls(camera, renderer.domElement);
function reset() {
  camera.position.set(6, 5, 8);
  orbit.target.set(0, 0.6, 0);
  orbit.update();
}
$("reset").onclick = reset;
reset();
new ResizeObserver(() => {
  renderer.setSize(port.clientWidth, port.clientHeight, false);
  for (const c of [game, camera]) {
    c.aspect = port.clientWidth / port.clientHeight;
    c.updateProjectionMatrix();
  }
}).observe(port);
let selected = 2,
  state,
  signature = "",
  nodes = new Map();
for (const op of ["new", "open", "save", "play", "stop"])
  $(op).onclick = async () => {
    if (await call(op)) signature = "";
  };
$("add").onclick = async () => {
  const result = await call("create", { kind: $("kind").value });
  if (result.id) selected = result.id;
};
const symbols = { Cube: "◇", Floor: "▱", Camera: "▣", Light: "☼", Sphere: "○" };
for (const [key, name] of Object.entries({
  p: "Position",
  r: "Rotation (°)",
  s: "Scale",
})) {
  $("fields").insertAdjacentHTML(
    "beforeend",
    "<label>" +
      name +
      "</label><article>" +
      [..."XYZ"]
        .map(
          (x, i) =>
            "<span>" +
            x +
            "<input type=number step=0.1 id=" +
            key +
            i +
            "></span>",
        )
        .join("") +
      "</article>",
  );
  for (let i = 0; i < 3; i++)
    $(key + i).onchange = (e) => {
      const v = state.objects.find((o) => o.id === selected)[key].slice();
      v[i] = Number(e.target.value);
      call("set", { id: selected, [key]: v });
    };
}
function refresh() {
  const { objects, playing } = state;
  const sig = JSON.stringify([
    objects.map((o) => [o.kind, o.id]),
    selected,
    playing,
  ]);
  if (signature !== sig) {
    signature = sig;
    for (const n of nodes.values()) {
      scene.remove(n);
      n.geometry?.dispose();
      n.material?.dispose();
      n.shadow?.dispose();
    }
    nodes.clear();
    $("tree").replaceChildren();
    for (const o of objects) {
      const b = document.createElement("button");
      b.innerHTML = "<b>" + symbols[o.kind] + "</b>" + o.kind + "　" + o.id;
      b.className = o.id === selected ? "active" : "";
      b.onclick = () => (selected = o.id);
      $("tree").append(b);
      if (o.kind === "Camera") continue;
      const n =
        o.kind === "Light"
          ? new T.DirectionalLight(0xfff0da, 2.4)
          : new T.Mesh(
              o.kind === "Sphere"
                ? new T.SphereGeometry(0.5, 48, 32)
                : new T.BoxGeometry(),
              new T.MeshStandardMaterial({
                color:
                  o.kind === "Floor"
                    ? 0x758294
                    : o.kind === "Sphere"
                      ? 0x67c7b1
                      : 0xef824c,
              }),
            );
      n.castShadow = n.receiveShadow = true;
      if (n.shadow) {
        n.shadow.mapSize.set(2048, 2048);
        n.shadow.normalBias = 0.018;
      }
      nodes.set(o.id, n);
      scene.add(n);
    }
  }
  let active = camera;
  for (const o of objects) {
    const n = nodes.get(o.id) || game;
    n.position.fromArray(o.p);
    n.rotation.set(...o.r.map(T.MathUtils.degToRad), "YXZ");
    n.scale.fromArray(o.s);
    if (n === game && playing) active = game;
    if (o.id === selected) {
      $("title").textContent = o.kind + "　#" + o.id;
      for (const key of ["p", "r", "s"])
        o[key].forEach((value, i) => {
          const el = $(key + i);
          el.disabled = playing;
          if (document.activeElement !== el) el.value = +value.toFixed(3);
        });
    }
  }
  $("fields").hidden =
    !nodes.has(selected) && !objects.some((o) => o.id === selected);
  if ($("fields").hidden) $("title").textContent = "Select an object";
  $("project").textContent = state.project + (state.dirty ? " *" : "");
  $("log").textContent =
    state.errors.join("\n") ||
    "Ready   /   " + objects.length + " entities   /   WebGL 2";
  $("mode").textContent = playing
    ? "Game    ·    Frame " + state.frame
    : "Scene    /    Perspective";
  for (const id of ["play", "new", "open", "save", "add"])
    $(id).disabled = playing;
  $("stop").disabled = !playing;
  grid.visible = !playing;
  orbit.enabled = active === camera;
  renderer.render(scene, active);
}
async function loop() {
  state = await call("state");
  refresh();
  requestAnimationFrame(loop);
}
loop();
