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
  "Copy trees": "Копировать деревья",
  "Shift": "Сдвиг",
  "Set spacing": "Задать шаг",
  "Signed distance": "Расстояние со знаком",
  "Group name": "Имя группы",
  "Group picks": "Сгруппировать",
  "Group 2–24 objects around the first pick": "Сгруппировать 2–24 объекта вокруг первого",
  "Space in pick order from the first object": "Расставить по порядку выбора от первого объекта",
  "Enter a nonzero distance up to 1,000,000.": "Введите ненулевое расстояние до 1 000 000 по модулю.",
  "Clear picks": "Сбросить выбор",
});

export function mountLayout(apply) {
  const panel = document.createElement("details");
  panel.id = "arrange";
  panel.innerHTML = `<summary></summary><div><select><option>X</option><option>Y</option><option>Z</option></select>
    <button id="alignOrigins"></button><button id="spaceOrigins"></button></div>
    <div><input id="layoutAmount" type="number" value="1" step="any">
      <button id="shiftOrigins"></button><button id="stepOrigins"></button></div>
    <div><input id="layoutName" maxlength="64"><button id="groupOrigins"></button></div>
    <button id="clearPicks"></button><button id="copyTrees"></button><output aria-live="polite"></output>`;
  document.getElementById("tree")!.before(panel);
  const axis = panel.querySelector("select")!;
  const [align, space, shift, step, group, clear, copy] = panel.querySelectorAll("button");
  const amount = panel.querySelector<HTMLInputElement>("#layoutAmount")!;
  const name = panel.querySelector<HTMLInputElement>("#layoutName")!;
  const ids = new Set<number>();
  let snapshot, revision, buttons = new Map(), busy = false, error = "";
  function render() {
    panel.querySelector("summary")!.textContent = t("Arrange siblings");
    axis.setAttribute("aria-label",t("Local axis"));
    align.textContent = t("Align");
    space.textContent = t("Distribute");
    shift.textContent = t("Shift");
    step.textContent = t("Set spacing");
    step.title = t("Space in pick order from the first object");
    group.textContent = t("Group picks");
    group.title = t("Group 2–24 objects around the first pick");
    amount.setAttribute("aria-label", t("Signed distance"));
    name.placeholder = t("Group name");
    name.setAttribute("aria-label", name.placeholder);
    copy.textContent=t("Copy trees");
    copy.disabled=busy || !ids.size;
    clear.textContent = t("Clear picks") + " · " + ids.size;
    clear.hidden = !ids.size;
    align.disabled = shift.disabled = step.disabled = busy || ids.size < 2;
    group.disabled = align.disabled || ids.size > 24;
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
  async function arrange(mode: "align" | "distribute" | "shift" | "step" | "group") {
    const base = { op: "layout" as const, ids: [...ids] };
    const direction = axis.value.toLowerCase() as "x"|"y"|"z";
    const action = mode === "group"
      ? { ...base, mode, name: name.value.trim() || t("Group") }
      : mode === "shift" || mode === "step"
        ? { ...base, mode, axis: direction, amount: amount.valueAsNumber }
        : { ...base, mode, axis: direction };
    busy = true;
    error = "";
    render();
    try {
      if ("amount" in action && (!action.amount || Math.abs(action.amount) > 1e6))
        throw Error("Enter a nonzero distance up to 1,000,000.");
      // Group IDs are allocated exclusively by the revision-checked scene.
      if (mode !== "group" && !layoutEdits(snapshot.objects, action).length) throw Error("Objects already arranged.");
      const result = await apply({ revision, actions: [action] });
      if (result?.error) error = result.error;
    } catch (e) { error = e.message; }
    finally { busy = false; render(); }
  }
  copy.onclick=async()=>{
    if(!ids.size || busy)return;
    const offset=[0,0,0];
    offset[axis.selectedIndex]=amount.valueAsNumber;
    busy=true;error="";render();
    try{
      if(!Number.isFinite(amount.valueAsNumber) || Math.abs(amount.valueAsNumber)>1e6)
        throw Error("Enter a nonzero distance up to 1,000,000.");
      const r=await (window as any).call("projectLocal",{revision,action:{
        op:"copyObjects",level:snapshot.campaign.current,ids:[...ids],offset,
      }});
      if(r?.status!=="committed")error=r?.error||r?.status;
    }catch(e){error=e.message;}
    finally{busy=false;render();}
  };
  align.onclick = () => arrange("align");
  shift.onclick = () => arrange("shift");
  step.onclick = () => arrange("step");
  group.onclick = () => arrange("group");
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
        name.value = "";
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
