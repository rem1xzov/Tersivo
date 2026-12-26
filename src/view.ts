import {setupProfiler,profilerViewportFrame,profilerViewportPaused} from "./profiler-panel";
import {applyRows} from "./scene-delta";
import { mountLayout } from "./layout-panel";
import { syncNodeTransform } from "./world-transform";
import {mountWorldUI,syncWorldUI} from "./world-panel";
import { setupScriptEditor } from "./script-editor";
import "./script-editor.css";
import {bindCharacterLook} from "./character-look";
import {positionCharacterCamera,playInputKeys} from "./character3d";
import {chatProjectChanged} from "./chat-ui";
import "./workspace-strings";
import { syncSelection, captureSelection, setupSelectionControls, patchSelection, confirmedTarget, inputTarget, rememberInput, stale, type SelectionTarget } from "./selection-ui";
import "./selection.css";
import { addKitButton,studioInspector,builtinThumbnail } from "./studio-assets-panel";
import { SceneFeedback } from "./scene-feedback";
import { syncProjectPanel } from "./project-panel";
import "./editor.css";
import {
  diagnostic,
  liveText,
  localizeStatic,
  onLanguageChange,
  t,
} from "./i18n";
import { renderUpdater } from "./updater-renderer";
import {
  createElement as icon,
  Box,
  Boxes,
  Circle,
  Sun,
  Camera,
  Layers,
  Folder,
  FilePlus,
  FolderOpen,
  Save,
  Undo2,
  Redo2,
  Upload,
  Plug,
  Play,
  Square,
  Move,
  Rotate3D,
  Scaling,
  Focus,
  FileCode,
  Image as Picture,
  Plus,
  Trash2,
  Send,
  Terminal,
  PackageOpen,
  Gamepad2,
  Cuboid,
  Globe,
  Monitor,
  Link,
  Settings2,
} from "lucide";
import { makeNode, disposeNode, pruneResources, tint, stepModel } from "./visuals";
import { reconcileSceneNodes } from "./viewport-cache.mjs";
import { makeCamera2D, stepSprite, sizeCamera2D } from "./render2d";
import {syncCharacterInspector} from "./character-panel";
import { syncComponentPicker } from "./inspector-components";
import "./inspector-components.css";
import { syncComponent2D } from "./component2d-panel";
import { syncTriggerPanel } from "./trigger-panel";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
const $ = (id) => document.getElementById(id);
let drawFrame = 0,
  activeCamera;
function requestDraw() {
  if (drawFrame || document.hidden) return;
  drawFrame = requestAnimationFrame(stamp => {
    drawFrame = 0;
    if (!document.hidden) {
      renderer.render(scene, activeCamera || camera);
      if(state?.playing)profilerViewportFrame(stamp);else profilerViewportPaused();
    }
  });
}
window.onerror = (m) => {
  $("log").textContent = m;
  call("report", String(m));
};
window.onunhandledrejection = (e) => call("report", String(e.reason));
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(45, 1, 0.05, 500),
  game = camera.clone(),
  renderer = new T.WebGLRenderer({ antialias: true });
// Single reusable outline, outside the pickable scene graph. Recompute only
// after a changed selection/revision, never on every stationary editor frame.
const selectionBounds=new T.Box3Helper(new T.Box3(),0x8bc4e3);
selectionBounds.material.transparent=true;selectionBounds.material.opacity=.8;
selectionBounds.material.depthTest=false;selectionBounds.renderOrder=10;selectionBounds.visible=false;
scene.add(selectionBounds);
let outlineKey="";
const feedback=new SceneFeedback(scene);
let feedbackTime=0, feedbackLevel="", feedbackFrame=-1,hasFeedback=false;
$("play").addEventListener("click",()=>{if(state?.objects.some(o=>o.feedback?.sound && o.feedback.sound!=="none"))feedback.unlock();});
const port = $("port");
port.append(renderer.domElement);
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
scene.background = new T.Color(0x30363c);
const grid = new T.GridHelper(60, 60, 0x617078, 0x464e54);
grid.position.y = 0.005;
scene.add(grid, new T.HemisphereLight(0xfffaff, 0xb0c4ef, 1.35));
const edit2d = makeCamera2D(8);
const orbit2d = new OrbitControls(edit2d, renderer.domElement);
orbit2d.enabled = false;
orbit2d.enableRotate = false;
orbit2d.minZoom = 0.15;
orbit2d.maxZoom = 32;
orbit2d.addEventListener("change", requestDraw);
let cameraSignature = "",
  current2d = null;
function fit2d(o) {
  edit2d.userData.orthoHeight = o.camera2d.height;
  edit2d.position.fromArray(o.p);
  edit2d.zoom = 1;
  sizeCamera2D(edit2d, port.clientWidth / Math.max(1, port.clientHeight));
  edit2d.updateProjectionMatrix();
  orbit2d.target.set(o.p[0], o.p[1], 0);
  orbit2d.update();
}
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.addEventListener("change", requestDraw);
function reset() {
  if (current2d) {
    fit2d(current2d);
    requestDraw();
    return;
  }
  const terrain=state?.objects?.find(o=>o.terrain);
  if(terrain){fitWorld(terrain.p,terrain.terrain.size);return;}
  camera.position.set(5, 4, 6);
  orbit.target.set(0, 0.6, 0);
  orbit.update();
}
function fitWorld(p:number[],size:number){
  // Fit in both viewport dimensions (including the smallest editor layout).
  const aspect=Math.max(.2,port.clientWidth/Math.max(1,port.clientHeight)),vertical=T.MathUtils.degToRad(camera.fov/2);
  const direction=new T.Vector3(.68,.76,.9).normalize(),right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),direction).normalize(),up=new T.Vector3().crossVectors(direction,right);
  let distance=0;
  for(const x of [-size*.5,size*.5])for(const y of [-2,4.5])for(const z of [-size*.5,size*.5]){
    const v=new T.Vector3(x,y-.5,z),toward=v.dot(direction);
    distance=Math.max(distance,toward+Math.abs(v.dot(up))/Math.tan(vertical),toward+Math.abs(v.dot(right))/(Math.tan(vertical)*aspect));
  }
  const center=new T.Vector3(p[0],p[1]+.5,p[2]);
  camera.position.copy(center).add(direction.multiplyScalar(distance*1.14));
  orbit.target.copy(center);orbit.update();requestDraw();
}
$("reset").onclick = reset;
// Default setup precedes the first asynchronous registry snapshot.
camera.position.set(5,4,6);orbit.target.set(0,.6,0);orbit.update();
new ResizeObserver(() => {
  if (!port.clientWidth || !port.clientHeight) return;
  renderer.setSize(port.clientWidth, port.clientHeight, false);
  for (const c of [game, camera]) {
    c.aspect = port.clientWidth / port.clientHeight;
    c.updateProjectionMatrix();
  }
  sizeCamera2D(edit2d, port.clientWidth / port.clientHeight);
  if (activeCamera)
    sizeCamera2D(activeCamera, port.clientWidth / port.clientHeight);
  requestDraw();
}).observe(port);
let selected:number|null = null,
  locationKey="",
  terrainKey="",
  state,
  selectionDirty = false,
  metadataDirty = true,
  nodes = new Map();
let staticRevision = -1,
  librarySig = "",
  treeSig = "",
  oldSelected,
  lastMode;
const treeButtons = new Map();
function selectId(id) {
  if (selected === id) return;
  selected = id;
  selectionDirty = true;
  if(state)syncSelection(state,selected,staticRevision);
  // A just-created ID may not be in our last asynchronous snapshot yet.
  wake();
}
setupSelectionControls(()=>selectId(null));
async function userPatch(target:SelectionTarget|null,patch){
  const result=await patchSelection(target,patch);
  if(result?.error) { selectionDirty=true; liveText($("selectionError"),()=>diagnostic(result.error)); }
  else liveText($("selectionError"),()=>"");
  wake();return result;
}
$("right").addEventListener("focusin",e=>{if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement) rememberInput(e.target);});
async function edit(op, a?) {
  try {
    return await call(op, a);
  } finally {
    wake();
  }
}
for (const op of ["new", "open", "save", "play", "stop"])
  $(op).onclick = async () => {
    await edit(op);
  };
const layoutPanel = mountLayout(a => edit("apply_batch", a));
mountWorldUI(a=>edit("apply_batch",a),(p,size,id)=>{selectId(id);fitWorld(p,size);});
$("add").onclick = async () => {
  const result = await edit("create", { kind: $("kind").value });
  if (result.id) selectId(result.id);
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
      const target=inputTarget(e.target), row=state.objects.find((o) => o.id===target?.objectId);
      if(!row)return; const v=row[key].slice();
      v[i] = Number(e.target.value);
      userPatch(target,{[key]:v});
    };
}
localizeStatic($("fields"));
onLanguageChange(() => {
  librarySig = treeSig = "";
  metadataDirty = selectionDirty = true;
  if (state) refresh();
});
let loadedGeneration;
function refresh() {
  const { objects, playing } = state;
  chatProjectChanged(JSON.stringify([state.campaign?.id,state.project]));
  current2d = objects.find((o) => o.camera2d) || null;
  const sig = current2d
    ? JSON.stringify([current2d.id, current2d.p, current2d.camera2d])
    : "";
  if (sig !== cameraSignature) {
    cameraSignature = sig;
    if (current2d) fit2d(current2d);
  }
  if(loadedGeneration!==state.documentGeneration){
    loadedGeneration=state.documentGeneration;
    pruneResources([]);librarySig="";metadataDirty=true;
  }
  const nextLocation = JSON.stringify([state.documentGeneration,state.campaign?.id,state.campaign?.current]);
  const changedLocation=!!locationKey&&locationKey!==nextLocation;
  if(changedLocation || selected!=null&&!objects.some(o=>o.id===selected)){
    selected=null;selectionDirty=true;oldSelected=undefined;treeSig="";
    if(changedLocation){ syncTriggerPanel(null,false);syncComponent2D(null,false); }
  }
  if(!playing){
    const land=objects.find(o=>o.terrain),nextTerrain=land?JSON.stringify([nextLocation,land.id]):"";
    // Agent/MCP world generation should frame the new terrain just like manual generation.
    if(land&&nextTerrain!==terrainKey)fitWorld(land.p,land.terrain.size);
    terrainKey=nextTerrain;
  }
  locationKey=nextLocation;
  syncProjectPanel(state,selected);
  syncWorldUI(state,objects.find(o=>o.id===selected));
  syncSelection(state,selected,staticRevision);
  if (dragging && !playing) {
    requestDraw();
    return;
  }
  if (playing)
    $("hint").textContent = t(
      current2d ? "A/D · Space to jump" : state.game?.character ? "WASD · Shift to run · Drag or arrows to look · V to switch view" : "WASD · Move    Space · Jump",
    );
  else
    $("hint").textContent = t(
      current2d
        ? "Right drag to pan · Wheel to zoom"
        : "Drag to orbit · Right drag to pan · Wheel to zoom",
    );
  const status = state.game;
  $("hud").textContent = status
    ? [
        status.total ? status.score + " / " + status.total : "",
        ...(status.readouts || []),
        status.objective,
        t(status.result || ""),
      ]
        .filter(Boolean)
        .join("    ")
    : "";
  $("exportGame").disabled = playing;
  $("native").textContent =
    "C++ / WASM    ·    " + t("Entities: {count}", { count: state.count });
  $("undo").disabled = playing || !(state.undo || state.projectReview?.canUndo);
  $("redo").disabled = playing || !(state.redo || state.projectReview?.canRedo);
  $("remove").disabled = playing || !selected;

  if (metadataDirty || selectionDirty || lastMode !== playing) {
    const modeChanged = lastMode !== playing;
    lastMode = playing;
    if (metadataDirty) {
      hasFeedback=objects.some(o=>o.feedback);
      reconcileSceneNodes(
        objects,
        nodes,
        scene,
        (row) => makeNode(row, () => {
          requestDraw();
          if(state && selected===row.id){const selectedRow=state.objects.find(r=>r.id===selected);studioInspector(selectedRow,nodes.get(selected),state.playing);syncCharacterInspector(selectedRow,state.playing,nodes.get(selected)?.userData.clipNames);}
        }),
        disposeNode,state.documentGeneration,
      );
      pruneResources(state.assets);
    }
    const assetSig = JSON.stringify(state.assets);
    if (assetSig !== librarySig || modeChanged) renderLibrary();
    if (assetSig !== librarySig) {
      $("texture").replaceChildren(new Option(t("Default"), ""));
      for (const a of state.assets)
        if (a.type === "Texture") $("texture").add(new Option(a.name, a.id));
      librarySig = assetSig;
    }
    const sig = metadataDirty
      ? JSON.stringify(objects.map((o) => [o.id, o.kind, o.name, o.parent]))
      : treeSig;
    if (sig !== treeSig) {
      const fragment = document.createDocumentFragment(),
        children = new Map();
      treeButtons.clear();
      for (const o of objects) {
        const key = o.parent || 0;
        if (!children.has(key)) children.set(key, []);
        children.get(key).push(o);
      }
      function branch(id, depth) {
        for (const o of children.get(id) || []) {
          const b = document.createElement("button");
          const name = document.createElement("span"),
            id = document.createElement("small");
          name.className = "tree-name";
          name.textContent = o.name || t(o.kind);
          id.className = "tree-id";
          id.textContent = "#" + o.id;
          b.append(icon(icons[o.kind]), name, id);
          b.style.paddingLeft = 14 + depth * 14 + "px";
          b.onclick = () => { if (!layoutPanel.pick(o.id)) selectId(o.id); };
          treeButtons.set(o.id, b);
          fragment.append(b);
          branch(o.id, depth + 1);
        }
      }
      branch(0, 0);
      $("tree").replaceChildren(fragment);
      filterHierarchy();
    }
    if (sig !== treeSig || selected !== oldSelected) {
      treeButtons.get(oldSelected)?.classList.remove("active");
      treeButtons.get(selected)?.classList.add("active");
      const fragment = document.createDocumentFragment();
      fragment.append(new Option(t("Scene root"), ""));
      for (const o of objects)
        if (o.id !== selected)
          fragment.append(
            new Option((o.name || t(o.kind)) + " #" + o.id, o.id),
          );
      $("parent").replaceChildren(fragment);
    }
    layoutPanel.sync(state, staticRevision, treeButtons, changedLocation);
    treeSig = sig;
    oldSelected = selected;
    metadataDirty = selectionDirty = false;
    if ($("right").dataset.id !== String(selected)) {
      document.querySelector("#right>section").scrollTop = 0;
      $("right").dataset.id = String(selected);
    }
    const o = objects.find((o) => o.id === selected);
    studioInspector(o,nodes.get(selected),playing);
    syncTriggerPanel(o, playing);
    syncComponent2D(o, playing);
    syncComponentPicker(o, objects, playing, userPatch);
    syncCharacterInspector(o,playing,nodes.get(o?.id)?.userData.clipNames);
    $("extra").hidden = !o;
    if (o) {
      $("surface").hidden = !!o.terrain || ["Group", "Camera"].includes(o.kind);
      $("materials").hidden = o.kind === "Light";
      $("lighting").hidden = o.kind !== "Light";
      $("physical").hidden = !!o.terrain || o.body === "Off";
      $("speedLabel").hidden = o.role !== "Player";
      $("editScript").disabled = playing || !!o.terrain;
      $("editScript").replaceChildren(
        icon(FileCode),
        t(o.script ? "Edit script" : "Add TypeScript"),
      );
      const props = {
        role: o.role,
        speed: o.speed,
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
        input.disabled = playing || !!o.terrain && ["parent","body","role"].includes(key);
        input.onchange = async () => {
          const value =
            input.type === "number"
              ? Number(input.value)
              : key === "parent"
                ? Number(input.value) || null
                : key === "texture"
                  ? input.value || null
                  : input.value;
          const target=inputTarget(input);
          const result = await userPatch(target?.objectId===o.id?target:null,{[key]:value});
          if (result.error) {
            selectionDirty = true;
            wake();
          }
        };
      }
    }
    $("load").disabled = $("import").disabled = playing;
  }
  let active = current2d ? edit2d : camera;
  const hidden = new Set(status?.hidden);
  for (const o of objects) {
    const n = nodes.get(o.id) || game;
    n.visible = !hidden.has(o.id);
    syncNodeTransform(n, o);
    if (o.kind==="Model") stepModel(n,playing?(status?.time??state.frame/60):0,playing && status?.character?.id===o.id?status.character.motion:undefined);
    if (o.sprite2d)
      stepSprite(
        n,
        o.sprite2d,
        playing ? (status?.time ?? state.frame / 60) : 0,
      );
    if (n.isCamera && playing && (!current2d || o.camera2d)) {
      if (!sizeCamera2D(n, camera.aspect) && n.aspect !== camera.aspect) {
        n.aspect = camera.aspect;
        n.updateProjectionMatrix();
      }
      active = n;
    }
    if (o.id === selected) {
      $("title").textContent = t(o.kind) + "　#" + o.id;
      for (const key of ["p", "r", "s"])
        o[key].forEach((value, i) => {
          const el = $(key + i);
          el.disabled = playing || !!o.terrain && key!=="p";
          if (document.activeElement !== el) el.value = +value.toFixed(3);
        });
    }
  }
  if(playing && status?.character){
    const actor=objects.find(o=>o.id===status.character.id);
    if(actor?.character3d){
      positionCharacterCamera(game,actor,status.character); active=game;
      if(status.character.view==="first" && nodes.has(actor.id))nodes.get(actor.id).visible=false;
    }
  }
  if(playing && hasFeedback){
    const level=state.campaign?.preview||"";
    if(level!==feedbackLevel || state.frame<feedbackFrame){feedback.reset(false);feedbackTime=0;}
    feedbackLevel=level;feedbackFrame=state.frame;
    const time=performance.now()/1000;feedback.sample(objects,hidden,status?.result||"");feedback.step(feedbackTime?time-feedbackTime:0);feedbackTime=time;
  } else if(feedbackTime){feedback.reset();feedbackTime=0;}
  $("fields").hidden =
    !nodes.has(selected) && !objects.some((o) => o.id === selected);
  if ($("fields").hidden) $("title").textContent = t("Select an object");
  $("project").textContent =
    (state.project === "Untitled" ? t("Untitled") : state.project) +
    (state.dirty ? " *" : "");
  $("log").textContent =
    [
      ...state.errors.map(diagnostic),
      state.collisions.length
        ? t("Contacts: {pairs}", {
            pairs: state.collisions.map((pair) => pair.join(" ↔ ")).join(", "),
          })
        : "",
    ]
      .filter(Boolean)
      .join("\n") ||
    t("Ready") +
      "   /   " +
      t("Entities: {count}", { count: objects.length }) +
      "   /   WebGL 2";
  $("mode").textContent = playing
    ? t("Game · Frame {frame}", { frame: state.frame })
    : t(current2d ? "Side view" : "Perspective");
  for (const id of ["play", "new", "open", "save", "add"])
    $(id).disabled = playing;
  if (!playing) keys.clear();
  $("stop").disabled = !playing;
  $("consoleTab").classList.toggle("error", !!state.errors.length);
  $("consoleTab").title = state.errors.length
    ? diagnostic(state.errors.at(-1))
    : t("Console");
  grid.visible = !playing && !objects.some(o=>o.terrain);
  grid.rotation.x = current2d ? Math.PI / 2 : 0;
  grid.position.y = current2d ? 0 : 0.005;
  grid.position.z = current2d ? -0.05 : 0;
  orbit.enabled = !current2d && active === camera;
  orbit2d.enabled = !!current2d && !playing;
  gizmo.camera = active;
  gizmo.showZ = !current2d;
  const target = nodes.get(selected);
  const boundaryKey=JSON.stringify([locationKey,selected,staticRevision,playing]);
  if(boundaryKey!==outlineKey){
    outlineKey=boundaryKey;
    selectionBounds.visible=false;
    if(!playing&&target&&!target.isCamera&&!target.isLight){
      target.updateWorldMatrix(true,true);
      selectionBounds.box.setFromObject(target);
      selectionBounds.visible=!selectionBounds.box.isEmpty();
    }
  }
  if (playing || !target || target.isCamera || target.isLight) {
    if (gizmo.object) gizmo.detach();
  } else {
    const land=objects.find(o=>o.id===selected)?.terrain;
    if(land&&gizmo.mode!=="translate"){gizmo.setMode("translate");for(const mode of ["translate","rotate","scale"])$(mode).classList.toggle("active",mode==="translate");}
    if(gizmo.object!==target)gizmo.attach(target);
  }
  for(const mode of ["rotate","scale"])$(mode).disabled=!playing&&!!objects.find(o=>o.id===selected)?.terrain;
  activeCamera = active;
  workspaceState(playing,objects.find(o=>o.id===selected)?.name||"");
  requestDraw();
}
// At rest, the main process only answers with a revision token, never scene
// rows. Playback remains frame paced; a hidden window requests no snapshots.
let token,
  timer,
  pollFrame = 0,
  pendingRead = false,
  missedWake = false;
function cancelPoll() {
  clearTimeout(timer);
  if (pollFrame) cancelAnimationFrame(pollFrame);
  pollFrame = 0;
}
function wake() {
  if (document.hidden) return;
  if (pendingRead) {
    missedWake = true;
    return;
  }
  cancelPoll();
  timer = setTimeout(loop, 0);
}
async function loop() {
  pollFrame = 0;
  if (document.hidden || pendingRead) return;
  pendingRead = true;
  try {
    const reply = await call("viewState", token);
    if (reply.error) throw Error(reply.error);
    if (reply.snapshot) {
      if(reply.snapshot.delta){
        if(!state || state.revision!==reply.snapshot.baseRevision){token=undefined;wake();return;}
        try {reply.snapshot.objects=applyRows(state.objects,reply.snapshot.delta);}
        catch {token=undefined;wake();return;}
        delete reply.snapshot.delta;
      }
      metadataDirty ||= (state?.game?.rpg?.revision||0)!==(reply.snapshot.game?.rpg?.revision||0);
      state = reply.snapshot;
      token = reply.token;
      metadataDirty ||= staticRevision !== reply.revision;
      staticRevision = reply.revision;
      $("win").hidden = state.platform === "linux";
    }
    if (state) renderUpdater(reply.updateStatus, state.dirty, state.playing);
    if (state && (reply.snapshot || selectionDirty || metadataDirty)) refresh();
  } catch (e) {
    $("log").textContent = diagnostic(e);
  } finally {
    pendingRead = false;
    if (!document.hidden) {
      if (missedWake) {
        missedWake = false;
        wake();
      } else if (state?.playing) pollFrame = requestAnimationFrame(loop);
      else timer = setTimeout(loop, 160);
    }
  }
}
document.addEventListener("visibilitychange", () => {
  cancelPoll();
  if (!document.hidden) {
    requestDraw();
    wake();
  }
});
document.addEventListener("click", wake);
window.addEventListener("focus", wake);
import "./panels";
import { TransformControls } from "three/addons/controls/TransformControls.js";
const gizmo = new TransformControls(camera, renderer.domElement);
scene.add(gizmo.getHelper());
gizmo.addEventListener("change", requestDraw);
gizmo.setSize(0.85);
let dragging = false, dragTarget:SelectionTarget|null=null;
gizmo.addEventListener("dragging-changed", (e) => {
  dragging = e.value;
  if(dragging) dragTarget=captureSelection();
  orbit.enabled = !current2d && !dragging;
  orbit2d.enabled = !!current2d && !dragging;
  if (!dragging && gizmo.object) {
    const n = gizmo.object;
    userPatch(dragTarget,{
      p: n.position.toArray(),
      s: n.scale.toArray(),
      r: [n.rotation.x, n.rotation.y, n.rotation.z].map(T.MathUtils.radToDeg),
    });
  }
});
const modes = ["translate", "rotate", "scale"];
for (const mode of modes)
  $(mode).onclick = () => {
    if(state?.objects.find(o=>o.id===selected)?.terrain && mode!=="translate")return;
    gizmo.setMode(mode);
    modes.forEach((x) => $(x).classList.toggle("active", x === mode));
  };
for (const op of ["undo", "redo"]) $(op).onclick = () => {
  const project=state?.projectReview;
  if(op==="undo" && project?.canUndo)return edit("projectRollback",{revision:state.revision});
  if(op==="redo" && project?.canRedo)return edit("projectRedo",{revision:state.revision});
  return edit(op);
};
$("remove").onclick = async () => {
  const target=captureSelection();
  if(!await confirmedTarget(target))return;
  const r=await edit("delete",{id:target.objectId,target});
  if(r?.error)liveText($("selectionError"),()=>diagnostic(r.error));
};
bindCharacterLook(renderer.domElement,()=>!!state?.playing && !!state?.game?.character && !state?.campaign?.uiMenu,(yaw,pitch)=>{void call("characterLook",{yaw,pitch});});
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
    activeCamera || camera,
  );
  const hit = ray.intersectObjects(
    [...nodes.values()].filter((n) => n.parent === scene),
  )[0];
  if (hit) {
    let n = hit.object;
    while (n && !n.userData.editorId) n = n.parent;
    if (n) selectId(n.userData.editorId);
  } else selectId(null);
});
window.addEventListener("keydown", (e) => {
  if (
    document.querySelector("dialog[open]") ||
    e.target.matches("input,textarea,select")
  )
    return;
  if (state.playing && state.campaign?.uiMenu) {
    keys.clear();
    if(e.code==="Escape"&&!e.repeat){e.preventDefault();void call("gameUIInput",{dismiss:true});}
    return;
  }
  if (state.playing && e.target instanceof Element && e.target.closest(".game-widgets button") &&
      (e.code==="Space"||e.code==="Enter")) return;
  if (state.playing) {
    if (playInputKeys.includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) {
        keys.add(e.code);
        call("input", { keys: [...keys] });
      }
    }
    return;
  }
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
    if (current2d) {
      const p = nodes.get(selected).getWorldPosition(new T.Vector3());
      edit2d.position.set(p.x, p.y, edit2d.position.z);
      orbit2d.target.set(p.x, p.y, 0);
      orbit2d.update();
    } else {
      nodes.get(selected).getWorldPosition(orbit.target);
      orbit.update();
    }
  }
  const op = { w: "translate", e: "rotate", r: "scale", delete: "remove" }[k];
  if (op) $(op).click();
});

for (const key of ["import", "load"])
  $(key).onclick = async () => {
    const target=key==="load"?captureSelection():null;
    if(key==="load"&&!await confirmedTarget(target))return;
    const r = await edit("import", target ? {id:target.objectId,target} : {});
    if (r?.id) selectId(r.id);
    if (r?.error) call("report", r.error);
  };

const keys = new Set();
window.addEventListener("keyup", (e) => {
  if (keys.delete(e.code)) call("input", { keys: [...keys] });
});
window.addEventListener("blur", () => {
  keys.clear();
  if (state?.playing) call("input", { keys: [] });
});
const icons = {
  Cube: Box,
  Floor: Layers,
  Sphere: Circle,
  Model: Cuboid,
  Light: Sun,
  Camera,
  Group: Folder,
};
for (const [id, glyph] of Object.entries({
  new: FilePlus,
  open: FolderOpen,
  save: Save,
  undo: Undo2,
  redo: Redo2,
  exportGame: Upload,
  mcp: Plug,
  play: Play,
  stop: Square,
  import: PackageOpen,
  add: Plus,
  translate: Move,
  rotate: Rotate3D,
  scale: Scaling,
  reset: Focus,
  remove: Trash2,
  load: Picture,
  libraryTab: Boxes,
  consoleTab: Terminal,
  web: Globe,
  win: Monitor,
  test: Link,
}))
  $(id).prepend(icon(glyph));
$("ask").replaceChildren(icon(Send), document.createElement("span"));
liveText($("ask").lastElementChild, () => t("Send"));
setupScriptEditor({
  target:captureSelection,
  confirmed:confirmedTarget,
  name:()=>$('selectionName').textContent,
  source:()=>state.objects.find(o=>o.id===selected)?.script||"",
  save:(target,script)=>userPatch(target,{script}),
  stale:()=>stale().error,
});
function renderLibrary() {
  $("library").replaceChildren();
  const tile = (title, glyph, action, assetType="primitives") => {
    const button = document.createElement("button"),
      label = document.createElement("span");
    label.textContent = button.title = title;
    button.dataset.assetType=assetType;
    button.append(icon(glyph), label);
    button.disabled = state.playing;
    button.onclick = action;
    $("library").append(button);
    return button;
  };
  for (const kind of ["Cube", "Sphere", "Floor", "Light", "Camera", "Group"])
    tile(t(kind), icons[kind], async () => {
      const r = await edit("create", { kind });
      if (r.id) selectId(r.id);
    });
  tile(t("Procedural mesh"),Boxes,async()=>{
    const r=await edit("create",{kind:"Model",name:t("Procedural mesh"),
      mesh:{parts:[{shape:"lathe",profile:[[0,-.5],[.5,0],[0,.5]],segments:8}]}});
    if(r.id)selectId(r.id);
  },"models").id="createProceduralMesh";
  addKitButton($("library"),state.playing,async (key)=>{const r=await edit("studioAsset",{key});if(r?.id)selectId(r.id);return r;});
  const gallery=$("studioKitOpen");$("library").insertBefore(gallery,$("library").children[1]||null);
  for (const a of state.assets) {
    if (a.type === "Texture") {
      const button = tile(a.name, Picture, () =>
        userPatch(captureSelection(),{texture:a.id}),
        "textures",
      );
      call("asset", a.id).then((data) => {
        if (button.isConnected) {
          const img = new Image();
          img.src = data;
          button.firstChild.replaceWith(img);
        }
      });
    } else if(a.type==="Model"){
      const button=tile(a.name, Cuboid, async () => {
        const r = await edit("create", {
          kind: "Model",
          asset: a.id,
          name: a.name.slice(0, 64),
        });
        if (r.id) selectId(r.id);
      },"models");
      const thumb=builtinThumbnail(a.id);if(thumb)button.firstChild.replaceWith(thumb);
    }
  }
  updateAssets();
}

import {installWorkspace, updateAssets, filterHierarchy, workspaceState} from "./workspace-shell";
setupProfiler();
installWorkspace();
loop();
