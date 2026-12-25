import {
  t,
  registerRussian,
  localizeStatic,
  language,
  diagnostic,
  onLanguageChange,
} from "./i18n";
import { guardForm, saveForm } from "./selection-ui";
import { terrainSchema } from "./world-terrain";
import "./world-panel.css";
registerRussian({
  "World generator": "Генератор мира",
  "Generate world": "Создать мир",
  "World seed": "Сид мира",
  Biome: "Биом",
  Temperate: "Умеренный",
  Boreal: "Северный",
  Arid: "Засушливый",
  "World size": "Размер мира",
  Relief: "Рельеф",
  Lake: "Озеро",
  Roads: "Дороги",
  Trees: "Деревья",
  Buildings: "Постройки",
  "Origin XYZ": "Центр XYZ",
  Terrain: "Ландшафт",
  "Apply terrain settings": "Настроить ландшафт",
  "Choose a 3D level without existing terrain.":
    "Выберите 3D-уровень без ландшафта.",
  "Replace untouched starter floor and cube": "Заменить исходные пол и куб",
  "Each generated tree and building can be moved or removed. Water is visual; the ground has real collision.":
    "Каждое дерево и здание можно перемещать и удалять. Вода визуальная, рельеф имеет реальные столкновения.",
  "The world is added to the current level. Move other objects out of its footprint before generating.":
    "Мир добавится к текущему уровню. Перед созданием уберите другие объекты из его области.",
  "Ground and overlays change; existing model positions are unchanged.":
    "Меняются почва и покрытия; позиции существующих моделей остаются неизменными.",
  "Generated world: {count} new objects.":
    "Мир создан: {count} новых объектов.",
  "Scene changed. Reopen world generator.":
    "Сцена изменилась. Откройте генератор мира ещё раз.",
  "Only one terrain is supported per 3D level.":
    "На одном 3D-уровне допустим только один ландшафт.",
  "Terrain needs a static root Floor with unit scale, zero rotation and no role, script or other collider.":
    "Для ландшафта нужен корневой статический пол без вращения, масштабирования, роли, скрипта или других коллайдеров.",
  "Requested vegetation does not fit. Reduce trees/buildings or enlarge the world.":
    "Растительность не помещается. Уменьшите число объектов или увеличьте размер мира.",
});
const fields = `<label>World seed<input name="seed" type="number" min="0" max="4294967295" step="1" required></label>
 <label>World size<select name="size">${Array.from({ length: 9 }, (_, i) => `<option value="${16 + i * 4}">${16 + i * 4} × ${16 + i * 4}</option>`).join("")}</select></label>
 <label>Biome<select name="biome"><option value="temperate">Temperate</option><option value="boreal">Boreal</option><option value="arid">Arid</option></select></label>
 <label>Relief<input name="relief" type="number" min="0" max="4" step="0.1" required></label><div class="world-checks"><label><input name="water" type="checkbox"> Lake</label><label><input name="roads" type="checkbox"> Roads</label></div>`;
const values = (form: HTMLFormElement) => {
  const n = (name: string) =>
    Number((form.elements.namedItem(name) as HTMLInputElement).value);
  const has = (name: string) =>
    (form.elements.namedItem(name) as HTMLInputElement).checked;
  return {
    seed: n("seed"),
    size: n("size"),
    relief: n("relief"),
    biome: (form.elements.namedItem("biome") as HTMLSelectElement).value,
    water: has("water"),
    roads: has("roads"),
  };
};
const setFields = (form: HTMLFormElement, v: any) => {
  for (const name of ["seed", "size", "relief", "biome", "water", "roads"]) {
    const i = form.elements.namedItem(name) as HTMLInputElement;
    if (i.type === "checkbox") i.checked = !!v[name];
    else i.value = String(v[name]);
  }
};
const $ = (id: string) => document.getElementById(id)!;
function stockObject(
  r: any,
  k: string,
  p: number[],
  s: number[],
  rot: number[],
) {
  // Reject edited optional fields too: this option never discards customised geometry.
  const eq = (a: number[], b: number[]) =>
    a?.length === 3 && a.every((n, i) => Math.abs(n - b[i]) < 1e-6);
  const spec = {
    kind: k,
    name: k,
    role: "None",
    body: k === "Floor" ? "Static" : "Off",
    parent: null,
    script: "",
    mass: 1,
    speed: 4,
    bounce: 0.2,
    light: "Directional",
    intensity: 2.4,
  };
  return (
    eq(r.p, p) &&
    eq(r.s, s) &&
    eq(r.r, rot) &&
    Object.entries(spec).every(([key, v]) => r[key] === v) &&
    Object.keys(r).every(
      (key) =>
        key === "id" ||
        ["p", "r", "s"].includes(key) ||
        Object.hasOwn(spec, key) ||
        r[key] === undefined ||
        r[key] === null,
    )
  );
}
function untouchedStarter(rows: any[]) {
  const floor = rows.find((o) =>
    stockObject(o, "Floor", [0, -0.1, 0], [9, 0.2, 9], [0, 0, 0]),
  );
  const cube = rows.find((o) =>
    stockObject(o, "Cube", [0, 0.75, 0], [1.5, 1.5, 1.5], [0, 0, 0]),
  );
  if (
    rows.length === 4 &&
    floor &&
    cube &&
    rows.some((r) => r.kind === "Camera") &&
    rows.some((r) => r.kind === "Light")
  )
    return [floor.id, cube.id];
  return [];
}
let dialog: HTMLDialogElement,
  button: HTMLButtonElement,
  inspector: HTMLDetailsElement,
  info: any,
  sig = "",
  prepare: (a: any) => Promise<any>,
  success: (p: number[], size: number, id: number) => void;
export function mountWorldUI(apply: typeof prepare, fit: typeof success) {
  prepare = apply;
  success = fit;
  button = document.createElement("button");
  button.id = "worldGeneratorOpen";
  button.type = "button";
  button.textContent = "World generator";
  $("import").after(button);
  dialog = document.createElement("dialog");
  dialog.id = "worldGenerator";
  dialog.setAttribute("aria-labelledby", "worldGeneratorTitle");
  dialog.innerHTML = `<form><h2 id="worldGeneratorTitle">World generator</h2><p>Each generated tree and building can be moved or removed. Water is visual; the ground has real collision.</p><div class="world-fields">${fields}
 <label>Trees<input name="trees" type="number" min="0" max="18" step="1" value="10" required></label><label>Buildings<input name="buildings" type="number" min="0" max="3" step="1" value="2" required></label></div>
 <label>Origin XYZ <div class="world-axis">${["x", "y", "z"].map((name) => `<input aria-label="${name.toUpperCase()}" name="${name}" type="number" min="-10000" max="10000" value="0" step="any" required>`).join("")}</div></label>
 <div class="world-checks" id="worldStarter"><label><input name="starter" type="checkbox" checked> Replace untouched starter floor and cube</label></div><p id="worldOverlap">The world is added to the current level. Move other objects out of its footprint before generating.</p>
 <output aria-live="polite" role="status"></output><div class="dialog-actions"><button type="button" id="cancelWorld">Cancel</button><button type="submit">Generate world</button></div></form>`;
  document.body.append(dialog);
  localizeStatic(button);
  localizeStatic(dialog);
  const form = dialog.querySelector("form")!;
  setFields(form, {
    seed: 42,
    size: 24,
    biome: "temperate",
    relief: 1.6,
    water: true,
    roads: true,
  });
  let started: any,
    starter: number[] = [];
  button.onclick = () => {
    if (!info || button.disabled) return;
    started = {
      revision: info.revision,
      project: info.campaign?.id,
      level: info.campaign?.current,
    };
    starter = untouchedStarter(info.objects);
    $("worldStarter").hidden = !starter.length;
    $("worldOverlap").hidden = !!starter.length;
    (form.elements.namedItem("starter") as HTMLInputElement).checked =
      !!starter.length;
    form.querySelector("output")!.textContent = "";
    dialog.showModal();
  };
  $("cancelWorld").onclick = () => dialog.close();
  dialog.addEventListener("cancel", (e) => {
    if (form.querySelector('button[type="submit"]')!.disabled)
      e.preventDefault();
  });
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const output = form.querySelector("output")!,
      submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    if (
      !started ||
      !info ||
      info.playing ||
      info.revision !== started.revision ||
      info.campaign?.id !== started.project ||
      info.campaign?.current !== started.level
    ) {
      output.textContent = t("Scene changed. Reopen world generator.");
      return;
    }
    const input = (key: string) =>
      form.elements.namedItem(key) as HTMLInputElement;
    const n = (key: string) => input(key).valueAsNumber;
    const p = [n("x"), n("y"), n("z")],
      v = { ...values(form), trees: n("trees"), buildings: n("buildings") };
    const replace = input("starter").checked && starter.length;
    const actions: any[] = [
      ...(replace ? starter.map((id) => ({ op: "delete", id })) : []),
      { op: "world", ...v, p },
    ];
    const camera = info.objects.find((o) => !o.parent && o.kind === "Camera");
    // Reframe the authored camera only when replacing the untouched startup scene.
    if (
      replace &&
      camera &&
      stockObject(camera, "Camera", [6, 5, 8], [1, 1, 1], [-24, 37, 0])
    ) {
      actions.push({
        op: "set",
        id: camera.id,
        p: [p[0], p[1] + v.size * 0.79, p[2] + v.size * 0.9],
        r: [-41, 0, 0],
      });
    }
    submit.disabled = ($("cancelWorld") as HTMLButtonElement).disabled = true;
    try {
      const r = await prepare({ revision: started.revision, actions });
      if (r?.error) throw Error(r.error);
      const id = r?.results?.find((x) => x.op === "create")?.id;
      if (!id) throw Error("No objects created");
      dialog.close();
      success(p, v.size, id);
    } catch (e) {
      output.textContent = diagnostic(e);
    } finally {
      submit.disabled = ($("cancelWorld") as HTMLButtonElement).disabled =
        false;
    }
  };
  (form.elements.namedItem("starter") as HTMLInputElement).onchange = (e) => {
    $("worldOverlap").hidden = (e.target as HTMLInputElement).checked;
  };
  inspector = document.createElement("details");
  inspector.id = "terrainInspector";
  inspector.open = true;
  inspector.hidden = true;
  $("extra").append(inspector);
  onLanguageChange(() => {
    if (info)
      button.title = button.disabled
        ? t("Choose a 3D level without existing terrain.")
        : t("World generator");
  });
}
export function syncWorldUI(state: any, row: any) {
  if (!button) return;
  info = state;
  button.disabled =
    state.playing || state.objects.some((o) => o.terrain || o.camera2d);
  button.title = button.disabled
    ? t("Choose a 3D level without existing terrain.")
    : t("World generator");
  const key = JSON.stringify([
    language(),
    row?.id,
    row?.terrain,
    state.playing,
  ]);
  if (key === sig) return;
  sig = key;
  inspector.hidden = !row?.terrain;
  inspector.replaceChildren();
  if (inspector.hidden) return;
  inspector.innerHTML = `<summary>Terrain</summary><form><fieldset><div class="world-fields">${fields}</div><p>Ground and overlays change; existing model positions are unchanged.</p><button type="submit">Apply terrain settings</button><output aria-live="polite" role="status"></output></fieldset></form>`;
  const form = inspector.querySelector("form")!,
    fieldset = form.querySelector("fieldset")!;
  localizeStatic(inspector);
  guardForm(form);
  setFields(form, row.terrain);
  fieldset.disabled = state.playing;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const stamp = sig,
      out = form.querySelector("output")!;
    fieldset.disabled = true;
    try {
      const terrain = terrainSchema.parse({ ...row.terrain, ...values(form) }),
        r = await saveForm(form, row.id, { terrain });
      if (stamp === sig)
        out.textContent = r?.error ? diagnostic(r.error) : t("Saved");
    } catch (e) {
      if (stamp === sig) out.textContent = diagnostic(e);
    } finally {
      if (stamp === sig) fieldset.disabled = state.playing;
    }
  };
}
