import { entityTags } from "./entity-tags";
import { guardForm, saveForm } from "./selection-ui";
import { registerRussian, t, localizeStatic, diagnostic } from "./i18n";
registerRussian({
  "Object tags": "Метки объекта",
  "Separate with commas": "Через запятую",
  "Apply tags": "Применить метки",
  "Use up to 8 unique tags of 1–24 letters, digits, _ or -":
    "До 8 уникальных меток по 1–24 символа из букв, цифр, _ и -",
});
let panel: HTMLDetailsElement,
  current,
  signature = "";
export function syncTags(row, rows, playing) {
  if (!panel) {
    panel = document.createElement("details");
    panel.id = "entity-tags";
    panel.innerHTML =
      '<summary>Object tags</summary><form><input placeholder="Separate with commas" maxlength="208"><div></div><button>Apply tags</button><output></output></form>';
    document.getElementById("extra")!.append(panel);
    localizeStatic(panel);
    const form = panel.querySelector("form")!,
      input = form.querySelector("input")!,
      out = form.querySelector("output")!;
    guardForm(form);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const id = current?.id;
      if (!id) return;
      const parsed = entityTags.safeParse(
        input.value.trim() ? input.value.split(",").map((x) => x.trim()) : [],
      );
      if (!parsed.success) {
        out.textContent = t(
          "Use up to 8 unique tags of 1–24 letters, digits, _ or -",
        );
        return;
      }
      try {
        const result = await saveForm(form, id, { tags: parsed.data });
        if (current?.id === id)
          out.textContent = result?.error
            ? diagnostic(result.error)
            : t("Saved");
      } catch (e) {
        out.textContent = diagnostic(e.message);
      }
    };
  }
  current = row;
  panel.hidden = !row || playing;
  if (panel.hidden) {
    signature = "";
    return;
  }
  const input = panel.querySelector("input")!,
    next = JSON.stringify([row.id, row.tags]);
  if (signature !== next) {
    signature = next;
    input.value = (row.tags ?? []).join(", ");
    panel.querySelector("output")!.textContent = "";
  }
  const counts = new Map<string, number>();
  for (const o of rows)
    for (const tag of o.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  const box = panel.querySelector("div")!;
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 16);
  const key = JSON.stringify(top);
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  box.replaceChildren(
    ...top.map(([tag, n]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = tag + " · " + n;
      b.onclick = () => {
        const a = input.value
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
        input.value = (
          a.includes(tag) ? a.filter((x) => x !== tag) : [...a, tag]
        ).join(", ");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      return b;
    }),
  );
}
