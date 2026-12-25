import { diagnostic, onLanguageChange, registerRussian, t } from "./i18n";

// A numeric entity ID is unique only inside one level of one project.
export type SelectionTarget = Readonly<{
  projectId: string;
  sceneId: string;
  objectId: number;
  revision: number;
}>;
type Context = Omit<SelectionTarget, "objectId"> & { objectId: number | null };
const get = (id: string) => document.getElementById(id) as any;
registerRussian({
  "Selected object no longer exists.": "Выбранного объекта больше нет.",
  "World transform is outside numeric range":
    "Координаты объекта выходят за допустимые пределы.",
  "Scene changed. Read scene_query again.":
    "Сцена изменилась. Повторите запрос scene_query.",
  "Reference object has no known bounds.":
    "Границы опорного объекта неизвестны.",
  "Selection controls require the editor window.":
    "Управлять выделением можно только из окна редактора.",
  "Wrong selection.": "Выбран другой объект.",

  "Selection or scene changed. Select the object again.":
    "Выделение или сцена изменились. Выберите объект ещё раз.",
  "Invalid object edit.": "Недопустимое изменение объекта.",
  "Selection changed since the request. Request a fresh plan.":
    "После запроса изменилось выделение. Запросите новый план.",
  "A selected request cannot replace a scene.":
    "Запрос для объекта не может заменить всю сцену.",
  "Plan would edit outside the selected object. Nothing was changed.":
    "План затрагивает другие объекты и не применён.",
  "Shares prompt, object and nearby scene metadata":
    "Запрос, объект и сведения об окружении",
  "Selected object": "Выбранный объект",
  "Ask about this object": "Задать вопрос об объекте",
  "Object behavior": "Поведение объекта",
  "Edit object logic": "Изменить логику объекта",
  "Clear selection": "Снять выделение",
  "Choose an object in the scene or hierarchy.":
    "Выберите объект на сцене или в иерархии.",
  "Only this object and listed direct children. Behaviour and asset edits require review.":
    "Только этот объект и показанные прямые потомки. Изменения логики и ресурсов требуют подтверждения.",
  "Selection changed. Choose the target for this draft.":
    "Выделение изменилось. Подтвердите объект для этого запроса.",
  "Use this object": "Привязать к этому объекту",
  "Describe a change to this object": "Опишите изменение этого объекта",
  "Your selection is no longer current. Select the object again.":
    "Выделение устарело. Выберите объект ещё раз.",
  "Selected: {scene} / {name} · #{id}": "Выбрано: {scene} / {name} · №{id}",
  "Position {pos} · Revision {rev}": "Положение: {pos} · Ревизия {rev}",
  "Stop playback before editing an object.":
    "Остановите игру, чтобы редактировать объект.",
  "Object changed. Review a new plan before applying.":
    "Объект изменился. Перед применением получите новый план.",
  "Edit the script of this object. Changes are checked before saving.":
    "Измените скрипт этого объекта. Перед сохранением изменения проверяются.",
});
export const staleKey =
  "Your selection is no longer current. Select the object again.";
export const stale = () => ({ error: staleKey });
const scopeKey = (c: Context | null) =>
  c && JSON.stringify([c.projectId, c.sceneId, c.objectId]);
const fullKey = (c: Context | null) =>
  c && JSON.stringify([c.projectId, c.sceneId, c.objectId, c.revision]);
let ctx: Context | null = null,
  row: any = null,
  sceneName = "",
  playing = false,
  ready: Promise<boolean> = Promise.resolve(false),
  issue = "",
  draftKey: string | null = null;
let scopeEnabled = false;
const listeners = new Set<() => void>();
export const onSelection = (fn: () => void) => listeners.add(fn);
export const captureSelection = (): SelectionTarget | null =>
  ctx && row && !playing ? { ...ctx, objectId: row.id } : null;
export const sameTarget = (
  a: SelectionTarget | null,
  b: SelectionTarget | null,
) => !!a && !!b && fullKey(a) === fullKey(b);
function draw() {
  if (!get("selectionContext")) return;
  const target = captureSelection(),
    chip = get("selectionName"),
    meta = get("selectionMeta"),
    scoped = get("task")?.value === "selected";
  const text = target
    ? t("Selected: {scene} / {name} · #{id}", {
        scene: sceneName,
        name: row.name || t(row.kind),
        id: target.objectId,
      })
    : t(
        playing
          ? "Stop playback before editing an object."
          : "Choose an object in the scene or hierarchy.",
      );
  chip.textContent = text;
  chip.title = text;
  meta.textContent = target
    ? t("Position {pos} · Revision {rev}", {
        pos:
          row.p?.map((n: number) => Math.round(n * 100) / 100).join(", ") ||
          "?",
        rev: target.revision,
      })
    : "";
  chip.title += meta.textContent ? "\n" + meta.textContent : "";
  get("selectionClear").disabled = !ctx?.objectId;
  const mismatch =
    scoped &&
    Boolean(get("prompt")?.value.trim()) &&
    draftKey !== scopeKey(ctx);
  get("selectionRebind").hidden = !mismatch || !target;
  const notice = get("selectionNotice");
  notice.textContent = issue
    ? diagnostic(issue)
    : mismatch
      ? t("Selection changed. Choose the target for this draft.")
      : scoped && target
        ? t("Only this object and listed direct children. Behaviour and asset edits require review.")
        : "";
  notice.hidden = !notice.textContent;
  get("selectionContext").dataset.scoped = String(scoped);
  get("objectAsk").disabled = !target;
}
export function syncSelection(state: any, id: number | null, revision: number) {
  const c = state?.campaign;
  const canBind =
    c &&
    typeof c.id === "string" &&
    typeof c.current === "string" &&
    Number.isInteger(revision);
  playing = !!state?.playing;
  row =
    !playing && id != null
      ? state?.objects?.find((o: any) => o.id === id) || null
      : null;
  sceneName =
    c?.levels?.find((l: any) => l.id === c.current)?.name || c?.current || "";
  const next = canBind
    ? {
        projectId: c.id,
        sceneId: c.current,
        objectId: row?.id ?? null,
        revision,
      }
    : null;
  if (fullKey(next) === fullKey(ctx)) return;
  ctx = next;
  issue = "";
  if (next) {
    const stamp = fullKey(next);
    ready = Promise.resolve()
      .then(() => (window as any).call("selectionUpdate", next))
      .then((r) => {
        if (r?.error) throw Error(r.error);
        return true;
      })
      .catch((e) => {
        if (fullKey(ctx) === stamp) {
          issue = String(e.message || e);
          draw();
        }
        return false;
      });
  } else ready = Promise.resolve(false);
  listeners.forEach((fn) => fn());
  draw();
}
export async function confirmedTarget(target: SelectionTarget | null) {
  if (!target || !sameTarget(target, captureSelection())) return false;
  const ack = await ready;
  return !!ack && sameTarget(target, captureSelection());
}
export async function patchSelection(
  target: SelectionTarget | null,
  patch: Record<string, unknown>,
) {
  if (!(await confirmedTarget(target))) return stale();
  return (window as any).call("selectionSet", { target, patch });
}
export function scopeReady() {
  const target = captureSelection();
  return draftKey === scopeKey(ctx) ? target : null;
}
export function resetSelectionDraft() {
  draftKey = null;
  draw();
}
export function refreshSelectionMode() {
  const enabled = get("task")?.value === "selected";
  if (enabled && !scopeEnabled) draftKey = scopeKey(ctx);
  scopeEnabled = enabled;
  draw();
}
export function setupSelectionControls(clear: () => void) {
  get("selectionClear").onclick = clear;
  get("selectionRebind").onclick = () => {
    draftKey = scopeKey(ctx);
    draw();
    get("prompt").focus();
  };
  get("objectAsk").onclick = () => {
    if (!captureSelection()) return;
    if (get("task").disabled) return;
    const wasScoped = get("task").value === "selected",
      hasText = !!get("prompt").value.trim();
    get("task").value = "selected";
    get("task").dispatchEvent(new Event("change"));
    if (!wasScoped || !hasText) draftKey = scopeKey(ctx);
    draw();
    get("prompt").focus();
  };
  get("prompt").addEventListener("input", () => {
    if (
      get("task").value === "selected" &&
      (!get("prompt").value.trim() || draftKey === null)
    )
      draftKey = scopeKey(ctx);
    draw();
  });
  onLanguageChange(draw);
  draw();
}
const inputTargets = new WeakMap<Element, SelectionTarget | null>();
export function rememberInput(el: Element) {
  inputTargets.set(el, captureSelection());
}
export function inputTarget(el: Element): SelectionTarget | null {
  const captured = inputTargets.has(el)
    ? inputTargets.get(el)!
    : captureSelection();
  inputTargets.delete(el);
  return captured;
}
const drafts = new WeakMap<HTMLFormElement, SelectionTarget | null>();
export function guardForm(form: HTMLFormElement) {
  form.addEventListener("input", () => {
    if (
      !drafts.has(form) ||
      scopeKey(drafts.get(form) ?? null) !== scopeKey(ctx)
    )
      drafts.set(form, captureSelection());
  });
}
export async function saveForm(
  form: HTMLFormElement,
  id: number,
  patch: Record<string, unknown>,
) {
  const target = drafts.has(form) ? drafts.get(form)! : captureSelection();
  drafts.delete(form);
  return target?.objectId === id ? patchSelection(target, patch) : stale();
}
