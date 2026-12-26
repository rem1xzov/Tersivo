import {syncTimelinePanel} from "./timeline-panel";
import {canAnimate,defaultTimeline} from "./timeline";
import {syncMeshPanel} from "./mesh-panel";
import {enclosingBoxCollider} from "./mesh-recipe";
import { canSpin,defaultSpin } from "./spin";
import {syncTags} from "./tag-panel";
import { syncSpinPanel } from "./spin-panel";
import { rpgChoices,syncRpgPanel } from "./rpg-panel";
import {
  captureSelection,
  sameTarget,
  onSelection,
  type SelectionTarget,
} from "./selection-ui";
import {
  t,
  localizeStatic,
  registerRussian,
  onLanguageChange,
  diagnostic,
  liveText,
} from "./i18n";
registerRussian({
  "Add Component": "Добавить компонент",
  "Object components": "Компоненты объекта",
  "No components available for this object.":
    "Для этого объекта нет доступных компонентов.",
  "Start with a collectible role.": "Начальная роль: подбираемый предмет.",
  "Add a static collider.": "Добавить статический коллайдер.",
  "Set a flag when the player enters.": "Установить флаг при входе игрока.",
  "Uses static physics; opens on a flag.":
    "Статический коллайдер; открывается по флагу.",
  "Play particles and a sound on a game event.":
    "Частицы и звук при игровом событии.",
  "Switch this level to an orthographic side view.":
    "Переключить уровень на ортографический вид сбоку.",
  "Render this cube as a flat sprite.": "Показывать куб как плоский спрайт.",
  "Static grid at Z 0, unit scale, no rotation.":
    "Статическая сетка: Z = 0, масштаб 1, без поворота.",
});
type Choice = {
  id: string;
  label: string;
  hint: string;
  patch: Record<string, unknown>;
};
export function availableComponents(o: any, rows: any[]): Choice[] {
  if (!o || o.terrain) return [];
  const c: Choice[] = [];
  const add = (
    id: string,
    label: string,
    hint: string,
    patch: Record<string, unknown>,
  ) => c.push({ id, label, hint, patch });
  const mesh = ["Cube", "Sphere", "Floor", "Model"].includes(o.kind),
    root = !o.parent,
    ordinary = !o.role || o.role === "None";
  const hasView = rows.some((r) => r.camera2d);
  const start = Math.max(-100000, Math.min(100000, o.r?.[1] ?? 0));
  if(!o.timeline && canAnimate(o))add("timeline","Property timeline","Animate properties with states and keyframes.",{timeline:defaultTimeline("r.y",start,start+(start>99955?-45:45))});
  if(!o.timeline && !o.spin && canSpin(o,hasView)) add("spin","Spin","Rotate this mesh during play.",{spin:defaultSpin()});
  if(root && !hasView && ["Cube","Sphere","Model"].includes(o.kind) && !o.character3d && !o.tilemap2d && !o.sprite2d && !o.door && !o.trigger && !o.script && !o.feedback && (ordinary || o.role==="Player") && !rows.some(r=>r.id!==o.id && r.role==="Player"))
    add("character3d","Character controller","Follow this player in 3D.",{role:"Player",character3d:{view:"third"}});
  if(root && mesh && !o.tilemap2d && !o.collider3d && (o.role==="Player" || (o.body && o.body!=="Off")))
    add("collider3d","Compound collider","Customize physical shapes and offsets.",{collider3d:{parts:[{shape:o.role==="Player"?"capsule":o.kind==="Sphere"?"sphere":"box",size:[1,1,1]}]}});
  if (
    root &&
    mesh &&
    o.kind !== "Floor" &&
    ordinary &&
    !o.door &&
    !o.tilemap2d &&
    !o.script
  )
    add("role", "Game role", "Start with a collectible role.", {
      role: "Pickup",
    });
  if (root && mesh && (!o.body || o.body === "Off") && !o.script)
    add("body", "Physics", "Add a static collider.", { body: "Static" });
  if (root && mesh && o.role !== "Player" && !o.trigger)
    add("trigger", "Gameplay trigger", "Set a flag when the player enters.", {
      trigger: { when: "enter", radius: 1, once: true, set: "trigger_" + o.id },
    });
  if (
    root &&
    ordinary &&
    ["Cube", "Sphere", "Model"].includes(o.kind) &&
    !o.door &&
    !o.script &&
    !o.tilemap2d &&
    o.body !== "Dynamic"
  )
    add("door", "Door component", "Uses static physics; opens on a flag.", {
      body: "Static",
      door: { flag: "have_key" },
    });
  if (root && mesh && !o.feedback)
    add(
      "feedback",
      "Event effects",
      "Play particles and a sound on a game event.",
      {
        feedback: {
          event: o.role === "Pickup" ? "collect" : "win",
          particles: "sparks",
          sound: "chime",
          volume: 0.45,
        },
      },
    );
  if (root && o.kind === "Camera" && !hasView && !rows.some(r=>r.character3d))
    add(
      "camera",
      "Side camera",
      "Switch this level to an orthographic side view.",
      {
        camera2d: { height: 8 },
        r: [0, 0, 0],
        p: [o.p[0], o.p[1], o.p[2] > 0.1 ? o.p[2] : 10],
      },
    );
  if (hasView && o.kind === "Cube" && !o.sprite2d && !o.tilemap2d) {
    add("sprite", "Sprite atlas", "Render this cube as a flat sprite.", {
      sprite2d: { columns: 1, rows: 1, frames: 1, fps: 6 },
    });
    if (
      root &&
      ordinary &&
      !o.script &&
      !o.door &&
      o.body !== "Dynamic" &&
      rows.filter((r) => r.tilemap2d).length < 8
    )
      add(
        "tiles",
        "Tile grid",
        "Static grid at Z 0, unit scale, no rotation.",
        {
          tilemap2d: { cells: ["....", "####"], size: 1 },
          body: "Static",
          r: [0, 0, 0],
          s: [1, 1, 1],
          p: [o.p[0], o.p[1], 0],
        },
      );
  }
  c.push(...rpgChoices(o,rows));
  const allowed = o.timeline ? c.filter(choice=>canAnimate({...o,...choice.patch})) : c;
  if(o.mesh && !o.collider3d) {
    // All inspector actions which enable physics use the same visible, editable
    // starting proxy. Agent commands must supply their own collider explicitly.
    const box=enclosingBoxCollider(o.mesh);
    return allowed.flatMap(choice=>{
      if(!["Static","Dynamic"].includes(choice.patch.body as string) && choice.patch.role!=="Player") return [choice];
      return box?[{...choice,hint:"Add and edit an enclosing box, not a triangle collider.",patch:{...choice.patch,collider3d:box}}]:[];
    });
  }
  return allowed;
}
let host: HTMLElement,
  button: HTMLButtonElement,
  options: HTMLElement,
  notice: HTMLElement;
let openTarget: SelectionTarget | null = null,
  choices: Choice[] = [],
  sending = false;
let commit: (
  target: SelectionTarget,
  patch: Record<string, unknown>,
) => Promise<any>;
function close() {
  openTarget = null;
  options.hidden = true;
  button.setAttribute("aria-expanded", "false");
}
function renderOptions() {
  if (!openTarget) return;
  options.replaceChildren();
  for (const choice of choices) {
    const b = document.createElement("button"),
      name = document.createElement("strong"),
      help = document.createElement("small");
    b.type = "button";
    b.dataset.component = choice.id;
    b.disabled = sending;
    name.textContent = t(choice.label);
    help.textContent = t(choice.hint);
    b.append(name, help);
    b.onclick = async () => {
      const scope = openTarget;
      if (sending || !sameTarget(scope, captureSelection())) {
        close();
        return;
      }
      sending = true;
      close();
      button.disabled = true;
      try {
        const r = await commit(scope!, choice.patch);
        if (r?.error) liveText(notice, () => diagnostic(r.error));
      } catch (e) {
        liveText(notice, () => diagnostic(e instanceof Error ? e.message : e));
      } finally {
        sending = false;
        button.disabled = !captureSelection() || !choices.length;
      }
    };
    options.append(b);
  }
}
function mount() {
  host = document.createElement("div");
  host.id = "component-picker";
  host.innerHTML =
    '<button id="add-component" type="button" aria-controls="component-options" aria-expanded="false"><span aria-hidden="true">＋</span> Add Component</button><div id="component-options" role="group" aria-label="Object components" hidden></div><output role="status" aria-live="polite"></output>';
  // Keep the action before intrinsic fields so users needn't scroll to discover it.
  const extra = document.getElementById("extra")!;
  extra.insertBefore(
    host,
    document.getElementById("behaviorPanel") ?? extra.firstChild,
  );
  button = host.querySelector("button")!;
  options = host.querySelector("#component-options")!;
  notice = host.querySelector("output")!;
  localizeStatic(host);
  button.onclick = () => {
    if (openTarget) {
      close();
      return;
    }
    openTarget = captureSelection();
    if (!openTarget || !choices.length) return;
    options.hidden = false;
    button.setAttribute("aria-expanded", "true");
    renderOptions();
    options.querySelector("button")?.focus();
  };
  host.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && openTarget) {
      event.preventDefault();
      event.stopPropagation();
      close();
      button.focus();
    }
  });
  document.addEventListener("pointerdown", (event) => {
    if (openTarget && !host.contains(event.target as Node)) close();
  });
  onSelection(() => {
    close();
    liveText(notice, () => "");
  });
  onLanguageChange(renderOptions);
}
export function syncComponentPicker(
  row: any,
  rows: any[],
  playing: boolean,
  write: typeof commit,
) {
  if (!host) mount();
  syncRpgPanel(row,playing);
  syncTags(row,rows,playing);
  syncSpinPanel(row,rows,playing);
  syncTimelinePanel(row,playing);
  syncMeshPanel(row,playing);
  commit = write;
  choices = availableComponents(row, rows);
  host.hidden = !row;
  button.disabled = playing || sending || !choices.length;
  button.title = choices.length
    ? ""
    : t("No components available for this object.");
  if (openTarget && !sameTarget(openTarget, captureSelection())) close();
  const role = document.getElementById("role")?.closest("label");
  const body = document.getElementById("body")?.closest("label");
  if (role) role.hidden = !row?.role || row.role === "None";
  if (body) body.hidden = !row?.body || row.body === "Off";
}
