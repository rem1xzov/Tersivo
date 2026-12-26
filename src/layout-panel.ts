import { diagnostic, onLanguageChange, registerRussian, t } from "./i18n";
import { layoutEdits } from "./layout";

registerRussian({
  "Arrange siblings": "Расстановка",
  "Pick objects in the hierarchy. First is the anchor.": "Выберите объекты в дереве. Первый — опорный.",
  "Align": "Выровнять",
  "Distribute": "Равномерно",
  "Choose objects with the same parent.": "Выберите объекты с общим родителем.",
  "Move the endpoints apart first.": "Сначала раздвиньте крайние объекты.",
  "Objects already arranged.": "Объекты уже расставлены.",
  "Up to 25 objects.": "Не больше 25 объектов.",
  "Local axis": "Локальная ось",
  "Clear picks": "Сбросить выбор",
});

export function mountLayout(apply) {
  const panel = document.createElement("details");
  panel.id = "arrange";
  panel.innerHTML = `<summary></summary><div><select><option>X</option><option>Y</option><option>Z</option></select>
    <button id="alignOrigins"></button><button id="spaceOrigins"></button></div>
    <button id="clearPicks"></button><output aria-live="polite"></output>`;
  document.getElementById("tree")!.before(panel);
  const axis = panel.querySelector("select")!;
  const [align, space, clear] = panel.querySelectorAll("button");
  const ids = new Set<number>();
  let snapshot, revision, buttons = new Map(), busy = false, error = "";
  function render() {
    panel.querySelector("summary")!.textContent = t("Arrange siblings");
    axis.setAttribute("aria-label",t("Local axis"));
    align.textContent = t("Align");
    space.textContent = t("Distribute");
    clear.textContent = t("Clear picks") + " · " + ids.size;
    clear.hidden = !ids.size;
    align.disabled = busy || ids.size < 2;
    space.disabled = busy || ids.size < 3;
    panel.querySelector("output")!.textContent = error ? diagnostic(t(error)) :
      ids.size ? [...ids].map(id => "#" + id).join(" · ") : t("Pick objects in the hierarchy. First is the anchor.");
    for (const [id,b] of buttons) {
      if(panel.open) b.setAttribute("aria-pressed",String(ids.has(id)));
      else b.removeAttribute("aria-pressed");
    }
  }
  function reset() { ids.clear(); error = ""; render(); }
  panel.ontoggle = reset;
  clear.onclick = reset;
  onLanguageChange(render);
  async function arrange(mode: "align" | "distribute") {
    const action = { op: "layout" as const, mode, ids: [...ids], axis: axis.value.toLowerCase() as "x"|"y"|"z" };
    busy = true;
    error = "";
    render();
    try {
      if (!layoutEdits(snapshot.objects, action).length) throw Error("Objects already arranged.");
      const result = await apply({ revision, actions: [action] });
      if (result?.error) error = result.error;
    } catch (e) { error = e.message; }
    finally { busy = false; render(); }
  }
  align.onclick = () => arrange("align");
  space.onclick = () => arrange("distribute");
  render();
  return {
    sync(state, rev, tree, changed) {
      snapshot = state;
      revision = rev;
      panel.dataset.revision = String(rev);
      buttons = tree;
      panel.hidden = state.playing;
      if (changed || state.playing || [...ids].some(id => !tree.has(id))) {
        panel.open = false;
        reset();
      } else if (panel.open) render();
    },
    pick(id: number) {
      if (!panel.open || panel.hidden) return false;
      if (busy) return true;
      error = "";
      if (!ids.delete(id)) {
        if (ids.size === 25) error = "Up to 25 objects.";
        else ids.add(id);
      }
      render();
      return true;
    },
  };
}
