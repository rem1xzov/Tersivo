import {
  t,
  registerRussian,
  diagnostic,
  liveText,
  localizeStatic,
} from "./i18n";
import {
  captureSelection,
  sameTarget,
  guardForm,
  saveForm,
} from "./selection-ui";
import { meshSchema, recipeSummary } from "./mesh-recipe";

registerRussian({
  "Procedural mesh": "Процедурная модель",
  "Geometry recipe (JSON)": "Геометрия (JSON)",
  "{parts} parts · up to {triangles} triangles":
    "Деталей: {parts} · до {triangles} треугольников",
  "Collision uses only authored collider parts.":
    "Столкновения задаются отдельным коллайдером.",
  "Invalid geometry recipe.": "Некорректное описание геометрии.",
  "Add and edit an enclosing box, not a triangle collider.":
    "Добавить и настроить охватывающий бокс, а не коллайдер по треугольникам.",
  "A physical procedural model requires explicit collider3d parts; visible geometry does not create collision.":
    "Столкновения процедурной модели задаются явно через collider3d, отдельно от геометрии.",
  "Procedural geometry requires a Model with no imported asset, clip, or alternate visual component.":
    "Для процедурной геометрии нужна модель без импортированного ресурса, клипа и других визуальных компонентов.",
  "Procedural scene geometry budget exceeded.":
    "Превышен лимит процедурной геометрии сцены.",
});
let pane: HTMLDetailsElement,
  form: HTMLFormElement,
  source: HTMLTextAreaElement,
  summary: HTMLElement,
  status: HTMLOutputElement;
let signature = "",
  current = 0,
  busy = false;
function mount() {
  pane = document.createElement("details");
  pane.id = "proceduralGeometry";
  pane.innerHTML =
    '<summary>Procedural mesh</summary><p></p><form><label>Geometry recipe (JSON)<textarea name="recipe" spellcheck="false" rows="8" maxlength="32768"></textarea></label><small>Collision uses only authored collider parts.</small><button type="submit">Apply</button><output role="status" aria-live="polite"></output></form>';
  document.getElementById("extra")!.append(pane);
  localizeStatic(pane);
  form = pane.querySelector("form")!;
  source = form.querySelector("textarea")!;
  summary = pane.querySelector("p")!;
  status = form.querySelector("output")!;
  guardForm(form);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const target = captureSelection();
    if (!target || target.objectId !== current || busy || source.disabled)
      return;
    let mesh;
    try {
      mesh = meshSchema.parse(JSON.parse(source.value));
    } catch {
      liveText(status, () => t("Invalid geometry recipe."));
      return;
    }
    busy = true;
    try {
      const result = await saveForm(form, current, { mesh });
      if (sameTarget(target, captureSelection()))
        liveText(status, () =>
          result?.error ? diagnostic(result.error) : t("Saved"),
        );
    } catch (error) {
      if (sameTarget(target, captureSelection()))
        liveText(status, () => diagnostic(error));
    } finally {
      busy = false;
    }
  };
}
export function syncMeshPanel(row: any, playing: boolean) {
  if (!pane) mount();
  pane.hidden = !row?.mesh;
  if (pane.hidden) {
    current = 0;
    signature = "";
    pane.open = false;
    return;
  }
  const next = JSON.stringify([row.id, row.mesh, playing]);
  if (signature === next) return;
  liveText(status, () => "");
  current = row.id;
  signature = next;
  source.value = JSON.stringify(row.mesh, null, 2);
  source.disabled = playing;
  form.querySelector("button")!.disabled = playing;
  const { parts, trianglesMax } = recipeSummary(row.mesh);
  liveText(summary, () =>
    t("{parts} parts · up to {triangles} triangles", {
      parts,
      triangles: trianglesMax,
    }),
  );
}
