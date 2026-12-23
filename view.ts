import { makeNode, dispose, tint } from "./visuals";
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
  camera.position.set(5, 4, 6);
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
const symbols = {
  Model: "⬡",
  Group: "▤",
  Cube: "◇",
  Floor: "▱",
  Camera: "▣",
  Light: "☼",
  Sphere: "○",
};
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
  if (dragging && !playing) {
    renderer.render(scene, camera);
    return;
  }
  if (!objects.some((o) => o.id === selected)) selected = objects[0]?.id;
  $("native").textContent = "C++ / WASM    ·    " + state.count + " entities";
  $("undo").disabled = playing || !state.undo;
  $("redo").disabled = playing || !state.redo;
  $("remove").disabled = playing || !selected;

  const sig = JSON.stringify([
    objects.map(({ p, r, s, ...o }) => o),
    state.assets,
    selected,
    playing,
  ]);
  if (signature !== sig) {
    signature = sig;
    gizmo.detach();
    dispose(nodes, state.assets);
    $("tree").replaceChildren();
    $("parent").replaceChildren(new Option("Scene root", ""));
    $("texture").replaceChildren(new Option("Default", ""));
    for (const a of state.assets)
      if (a.type === "Texture") $("texture").add(new Option(a.name, a.id));
    for (const o of objects) {
      const n = makeNode(o);
      n.userData.editorId = o.id;
      nodes.set(o.id, n);
      if (o.id !== selected)
        $("parent").add(new Option((o.name || o.kind) + " #" + o.id, o.id));
    }
    const children = new Map();
    for (const o of objects) {
      const key = o.parent || 0;
      if (!children.has(key)) children.set(key, []);
      children.get(key).push(o);
    }
    function branch(id, depth) {
      for (const o of children.get(id) || []) {
        const b = document.createElement("button");
        const icon = document.createElement("b");
        icon.textContent = symbols[o.kind];
        b.append(icon, (o.name || o.kind) + "  " + o.id);
        b.style.paddingLeft = 14 + depth * 14 + "px";
        b.className = o.id === selected ? "active" : "";
        b.onclick = () => (selected = o.id);
        $("tree").append(b);
        (nodes.get(id) || scene).add(nodes.get(o.id));
        branch(o.id, depth + 1);
      }
    }
    branch(0, 0);
    const o = objects.find((o) => o.id === selected);
    $("extra").hidden = !o;
    if (o) {
      $("surface").hidden = ["Group", "Camera"].includes(o.kind);
      $("materials").hidden = o.kind === "Light";
      $("lighting").hidden = o.kind !== "Light";
      $("physical").hidden = o.body === "Off";
      const props = {
        name: o.name,
        parent: o.parent || "",
        color: tint(o),
        texture: o.texture || "",
        roughness: o.roughness ?? 0.65,
        metalness: o.metalness ?? 0,
        light: o.light,
        intensity: o.intensity,
        body: o.body,
        mass: o.mass,
        bounce: o.bounce,
      };
      for (const [key, value] of Object.entries(props)) {
        const input = $(key);
        input.value = value;
        input.disabled = playing;
        input.onchange = async () => {
          const value =
            input.type === "number"
              ? Number(input.value)
              : key === "parent"
                ? Number(input.value) || null
                : key === "texture"
                  ? input.value || null
                  : input.value;
          const result = await call("set", { id: o.id, [key]: value });
          if (result.error) signature = "";
        };
      }
    }
    $("load").disabled = $("import").disabled = playing;
  }
  let active = camera;
  for (const o of objects) {
    const n = nodes.get(o.id) || game;
    n.position.fromArray(o.p);
    n.rotation.set(...o.r.map(T.MathUtils.degToRad), "YXZ");
    n.scale.fromArray(o.s);
    if (n.isCamera && playing) {
      n.aspect = camera.aspect;
      n.updateProjectionMatrix();
      active = n;
    }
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
    [
      ...state.errors,
      state.collisions.length
        ? "Contacts: " +
          state.collisions.map((pair) => pair.join(" ↔ ")).join(", ")
        : "",
      state.update,
    ]
      .filter(Boolean)
      .join("\n") ||
    "Ready   /   " + objects.length + " entities   /   WebGL 2";
  $("mode").textContent = playing
    ? "Game    ·    Frame " + state.frame
    : "Perspective";
  for (const id of ["play", "new", "open", "save", "add"])
    $(id).disabled = playing;
  $("stop").disabled = !playing;
  grid.visible = !playing;
  orbit.enabled = active === camera;
  const target = nodes.get(selected);
  if (playing || !target || target.isCamera || target.isLight) gizmo.detach();
  else if (gizmo.object !== target) gizmo.attach(target);
  renderer.render(scene, active);
}
async function loop() {
  state = await call("state");
  refresh();
  requestAnimationFrame(loop);
}
loop();
import "./panels";
import { TransformControls } from "three/addons/controls/TransformControls.js";
const gizmo = new TransformControls(camera, renderer.domElement);
scene.add(gizmo.getHelper());
gizmo.setSize(0.85);
let dragging = false;
gizmo.addEventListener("dragging-changed", (e) => {
  dragging = e.value;
  orbit.enabled = !dragging;
  if (!dragging && gizmo.object) {
    const n = gizmo.object;
    call("set", {
      id: selected,
      p: n.position.toArray(),
      s: n.scale.toArray(),
      r: [n.rotation.x, n.rotation.y, n.rotation.z].map(T.MathUtils.radToDeg),
    });
  }
});
const modes = ["translate", "rotate", "scale"];
for (const mode of modes)
  $(mode).onclick = () => {
    gizmo.setMode(mode);
    modes.forEach((x) => $(x).classList.toggle("active", x === mode));
  };
for (const op of ["undo", "redo"]) $(op).onclick = () => call(op);
$("remove").onclick = () => call("delete", { id: selected });
let start;
port.addEventListener(
  "pointerdown",
  (e) => (start = [e.clientX, e.clientY, gizmo.axis]),
);
port.addEventListener("pointerup", (e) => {
  if (
    !start ||
    state.playing ||
    start[2] ||
    dragging ||
    e.button !== 0 ||
    Math.hypot(start[0] - e.clientX, start[1] - e.clientY) > 3
  )
    return;
  const b = port.getBoundingClientRect(),
    ray = new T.Raycaster();
  ray.setFromCamera(
    new T.Vector2(
      (2 * (e.clientX - b.left)) / b.width - 1,
      1 - (2 * (e.clientY - b.top)) / b.height,
    ),
    camera,
  );
  const hit = ray.intersectObjects(
    [...nodes.values()].filter((n) => n.parent === scene),
  )[0];
  if (hit) {
    let n = hit.object;
    while (n && !n.userData.editorId) n = n.parent;
    if (n) selected = n.userData.editorId;
  }
});
window.addEventListener("keydown", (e) => {
  if (
    document.querySelector("dialog[open]") ||
    e.target.matches("input,textarea,select")
  )
    return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey) {
    const op = { s: "save", z: e.shiftKey ? "redo" : "undo", y: "redo" }[k];
    if (op) {
      e.preventDefault();
      $(op).click();
    }
    return;
  }
  if (k === "f" && nodes.has(selected)) {
    nodes.get(selected).getWorldPosition(orbit.target);
    orbit.update();
  }
  const op = { w: "translate", e: "rotate", r: "scale", delete: "remove" }[k];
  if (op) $(op).click();
});

for (const key of ["import", "load"])
  $(key).onclick = async () => {
    const r = await call("import", key === "load" ? { id: selected } : {});
    if (r?.id) selected = r.id;
    if (r?.error) call("report", r.error);
  };
