import {guardForm,saveForm} from "./selection-ui";
import {
  registerRussian,
  localizeStatic,
  diagnostic,
  liveText,
  t,
} from "./i18n";
registerRussian({
  "A door must be an unparented static mesh without a game role":
    "Для двери нужен корневой статический объект без игровой роли.",
  "At most 16 gameplay counters per scene":
    "В сцене может быть не более 16 игровых счётчиков.",
  "A counter needs a change or minimum":
    "Укажите изменение или требуемый минимум счётчика.",
  "Give the trigger an effect: a flag, objective, outcome, counter change or timer":
    "Задайте эффект триггера: флаг, цель, исход, изменение счётчика или таймер.",
  "Counters and clock": "Счётчики и таймер",
  "Counter ID": "ID счётчика",
  "HUD label": "Подпись в игре",
  "Minimum needed": "Нужно не менее",
  "Add / spend": "Выдать / списать",
  "Timer (sec)": "Таймер (сек.)",
  "Timer label": "Подпись таймера",
  "Door component": "Дверь",
  "Unlock flag": "Флаг открытия",
  "Attach door": "Добавить дверь",
  "Remove door": "Убрать дверь",
  "A door uses static physics and opens once its flag is set.":
    "Дверь использует статическую физику и открывается по флагу.",
  "Enter a counter ID.": "Введите ID счётчика.",
  "Give the counter an amount or a minimum.":
    "Укажите изменение или требуемый минимум.",
  "Set both the clock duration and its label.":
    "Укажите длительность таймера и его подпись.",
  "Door applied": "Дверь настроена",
  "Door removed": "Дверь убрана",
});
export function addResourceFields(form: HTMLFormElement) {
  const block = document.createElement("details");
  block.className = "resources";
  block.innerHTML = `<summary>Counters and clock</summary>
    <label>Counter ID<input name="resKey" maxlength="32" pattern="[a-zA-Z][a-zA-Z0-9_]{0,31}" placeholder="energy"></label>
    <label>HUD label<input name="resLabel" maxlength="32"></label>
    <label>Minimum needed<input name="resMin" type="number" min="0" max="9999" step="1"></label>
    <label>Add / spend<input name="resAdd" type="number" min="-999" max="999" step="1"></label>
    <label>Timer (sec)<input name="resSeconds" type="number" min="1" max="3600" step="1"></label>
    <label>Timer label<input name="resClock" maxlength="32"></label>`;
  form.insertBefore(block, form.querySelector('button[type="submit"]'));
  localizeStatic(block);
}
export function readResourceFields(data: Record<string, any>) {
  const {
    resKey: key,
    resLabel: label,
    resMin: min,
    resAdd: add,
    resSeconds: seconds,
    resClock: clockLabel,
  } = data;
  for (const k of Object.keys(data)) if (k.startsWith("res")) delete data[k];
  if ((label || min || add) && !key) throw Error("Enter a counter ID.");
  if (key && !(Number(add) || Number(min)))
    throw Error("Give the counter an amount or a minimum.");
  if (Boolean(seconds) !== Boolean(clockLabel))
    throw Error("Set both the clock duration and its label.");
  return {
    ...(key
      ? {
          meter: {
            key,
            ...(label ? { label } : {}),
            ...(min ? { min: Number(min) } : {}),
            ...(add ? { add: Number(add) } : {}),
          },
        }
      : {}),
    ...(seconds
      ? { clock: { seconds: Number(seconds), label: clockLabel } }
      : {}),
  };
}
export function resourceFields(trigger: any) {
  return {
    resKey: trigger?.meter?.key || "",
    resLabel: trigger?.meter?.label || "",
    resMin: trigger?.meter?.min ?? "",
    resAdd: trigger?.meter?.add ?? "",
    resSeconds: trigger?.clock?.seconds ?? "",
    resClock: trigger?.clock?.label || "",
  };
}
let door: HTMLDetailsElement,
  target = 0,
  signature = "",
  busy = false;
function mountDoor() {
  door = document.createElement("details");
  door.id = "door-panel";
  door.innerHTML = `<summary>Door component</summary><form><p>A door uses static physics and opens once its flag is set.</p>
    <label>Unlock flag<input name="flag" maxlength="32" required pattern="[a-zA-Z][a-zA-Z0-9_]{0,31}" placeholder="have_key"></label>
    <button type="submit">Attach door</button> <button type="button">Remove door</button>
    <output role="status" aria-live="polite"></output></form>`;
  document.getElementById("extra")!.append(door);
  localizeStatic(door);
  const form = door.querySelector("form")!;
  guardForm(form);
  async function write(remove: boolean) {
    const id = target;
    if (!id || busy) return;
    busy = true;
    try {
      const payload = remove
        ? { id, door: null }
        : {
            id,
            body: "Static",
            door: {
              flag: (form.elements.namedItem("flag") as HTMLInputElement).value,
            },
          };
      const {id:ownId,...patch}=payload;
      const r=await saveForm(form,ownId,patch);
      if (id === target)
        liveText(form.querySelector("output")!, () =>
          r?.error
            ? diagnostic(r.error)
            : t(remove ? "Door removed" : "Door applied"),
        );
    } catch (e) {
      if (id === target)
        liveText(form.querySelector("output")!, () => diagnostic(e));
    } finally {
      busy = false;
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    void write(false);
  };
  form.querySelector<HTMLButtonElement>('button[type="button"]')!.onclick =
    () => void write(true);
}
export function syncDoor(row: any, playing: boolean) {
  if (!door) mountDoor();
  door.hidden =
    !row ||
    !!row.parent ||
    (row.role && row.role !== "None") ||
    !["Cube", "Sphere", "Model"].includes(row.kind) ||
    !!row.script;
  if (door.hidden) {
    target = 0;
    signature = "";
    door.open = false;
    return;
  }
  const sig = JSON.stringify([row.id, row.door, playing]);
  if (signature === sig) return;
  if (row.id !== target) {
    door.open = !!row.door;
    liveText(door.querySelector("output")!, () => "");
  }
  target = row.id;
  signature = sig;
  door.querySelector("input")!.value = row.door?.flag || "";
  for (const f of door.querySelectorAll("input,button"))
    (f as HTMLInputElement).disabled = playing;
  (door.querySelector('button[type="button"]') as HTMLButtonElement).disabled =
    playing || !row.door;
}
