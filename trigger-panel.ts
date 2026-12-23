import {guardForm,saveForm} from "./selection-ui";
import { diagnostic, liveText, localizeStatic, t } from "./i18n";
import {
  addResourceFields,
  readResourceFields,
  resourceFields,
  syncDoor,
} from "./components-panel";
// The form's unsaved values survive viewport frames and unrelated scene edits.
let pane: HTMLDetailsElement,
  signature = "",
  target = 0,
  busy = false;
function mount() {
  pane = document.createElement("details");
  pane.id = "trigger-panel";
  // This is static markup; user-provided strings are assigned only as field values.
  pane.innerHTML = `<summary>Gameplay trigger</summary>
    <form><label>When<select name="when"><option value="enter">Player enters</option><option value="leave">Player leaves</option></select></label>
    <label>Radius<input name="radius" type="number" min=".1" max="100" step="any" value="1" required></label>
    <label>Requires flag<input name="require" maxlength="32" placeholder="Optional" pattern="[a-zA-Z][a-zA-Z0-9_]{0,31}"></label>
    <label>Set flag<input name="set" maxlength="32" placeholder="e.g. have_key" pattern="[a-zA-Z][a-zA-Z0-9_]{0,31}"></label>
    <label>Objective<input name="message" maxlength="120" placeholder="Text shown to the player"></label>
    <label>Outcome<select name="finish"><option value="">Continue playing</option><option value="win">Win</option><option value="lose">Lose</option></select></label>
    <label>Frequency<select name="once"><option value="true">Once per run</option><option value="false">Every crossing</option></select></label>
    <button type="submit">Apply trigger</button> <button type="button" class="remove">Remove</button>
    <output role="status" aria-live="polite"></output></form>`;
  document.getElementById("extra")!.append(pane);
  localizeStatic(pane);
  const form = pane.querySelector("form")!;
  addResourceFields(form);
  guardForm(form);
  async function write(remove: boolean) {
    if (busy || !target) return;
    const id = target;
    const data = Object.fromEntries(new FormData(form));
    let resources = {};
    if (!remove)
      try {
        resources = readResourceFields(data);
      } catch (e) {
        liveText(form.querySelector("output")!, () => diagnostic(e.message || e));
        return;
      }
    const { when, radius, once, ...optional } = data;
    const trigger = remove
      ? null
      : {
          ...resources,
          when,
          radius: Number(radius),
          once: once === "true",
          ...Object.fromEntries(
            Object.entries(optional).filter(([, v]) => v !== ""),
          ),
        };
    busy = true;
    try {
      const result = await saveForm(form,id,{trigger});
      if (target === id)
        liveText(form.querySelector("output")!, () =>
          result?.error
            ? diagnostic(result.error)
            : t(remove ? "Removed" : "Saved"),
        );
    } catch (e) {
      if (target === id)
        liveText(form.querySelector("output")!, () => diagnostic(e));
    } finally {
      busy = false;
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    void write(false);
  };
  (form.querySelector(".remove") as HTMLButtonElement).onclick = () =>
    void write(true);
}
export function syncTriggerPanel(row: any, playing: boolean) {
  if (!pane) mount();
  syncDoor(row, playing);
  pane.hidden =
    !row ||
    !!row.parent ||
    !["Cube", "Sphere", "Floor", "Model"].includes(row.kind) ||
    row.role === "Player";
  if (pane.hidden) {
    target = 0;
    signature = "";
    pane.open = false;
    return;
  }
  const next = JSON.stringify([row.id, row.trigger, playing]);
  if (next === signature) return;
  if (row.id !== target) {
    pane.open = !!row.trigger;
    liveText(pane.querySelector("output")!, () => "");
  }
  target = row.id;
  signature = next;
  const values = {
    when: "enter",
    radius: 1,
    require: "",
    set: "",
    message: "",
    finish: "",
    once: true,
    ...row.trigger,
    ...resourceFields(row.trigger),
  };
  for (const [k, v] of Object.entries(values)) {
    const field = pane.querySelector(
      '[name="' + k + '"]',
    ) as HTMLInputElement | null;
    if (field) field.value = String(v);
  }
  for (const field of pane.querySelectorAll("input,select,button"))
    (field as HTMLInputElement).disabled = playing;
  (pane.querySelector(".remove") as HTMLButtonElement).disabled =
    playing || !row.trigger;
}
