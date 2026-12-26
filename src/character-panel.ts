import { motionNames } from "./character3d";
import { guardForm, saveForm } from "./selection-ui";
import { t, diagnostic, registerRussian, language } from "./i18n";
registerRussian({
  "Character controller": "Контроллер персонажа",
  "Follow this player in 3D.": "Камера и управление для 3D-персонажа.",
  "First person": "От первого лица",
  "Third person": "От третьего лица",
  "Camera mode": "Режим камеры",
  "Run multiplier": "Множитель бега",
  "Jump speed": "Скорость прыжка",
  "Eye offset": "Высота глаз",
  "Follow distance": "Дальность камеры",
  "Movement clips": "Клипы движения",
  "Automatic clip": "Автоподбор",
  Idle: "Покой",
  Walk: "Ходьба",
  Run: "Бег",
  Jump: "Прыжок",
  "Compound collider": "Составной коллайдер",
  "Customize physical shapes and offsets.":
    "Настроить формы и смещения коллайдера.",
  Box: "Коробка",
  Capsule: "Капсула",
  "Size XYZ": "Размер XYZ",
  "Offset XYZ": "Смещение XYZ",
  "Add shape": "Добавить форму",
  "Remove shape": "Удалить форму",
  "Remove component": "Убрать компонент",
  "Apply settings": "Применить настройки",
  "3D controller needs a root Player mesh.":
    "Для 3D-контроллера нужен корневой объект с ролью игрока.",
  "A 3D controller needs a root Player mesh.":
    "Для 3D-контроллера нужен корневой объект с ролью игрока.",
  "A 3D collider needs a root physical mesh.":
    "Для 3D-коллайдера нужен корневой физический объект.",
  "WASD · Shift to run · Drag or arrows to look · V to switch view":
    "WASD · Shift: бег · Обзор: перетаскивание или стрелки · V: вид",
  Shape: "Форма",
  "Missing clip": "Клип отсутствует",
  "Remove the 3D controller before enabling a side camera.":
    "Прежде чем включать боковую камеру, уберите 3D-контроллер.",
});
type Field = HTMLInputElement | HTMLSelectElement;
const tag = <K extends keyof HTMLElementTagNameMap>(name: K) =>
  document.createElement(name);
function label(text: string, el: HTMLElement) {
  const l = tag("label");
  l.append(document.createTextNode(t(text)), el);
  return l;
}
function select(
  name: string,
  opts: [string, string][],
  value: string,
): HTMLSelectElement {
  const s = tag("select");
  s.name = name;
  for (const [v, title] of opts) s.add(new Option(title, v));
  s.value = value;
  return s;
}
function number(
  name: string,
  value: number,
  min: number,
  max: number,
  step = "any",
) {
  const inp = tag("input");
  inp.type = "number";
  inp.name = name;
  inp.required = true;
  inp.min = String(min);
  inp.max = String(max);
  inp.step = step;
  inp.value = String(value);
  return inp;
}
const opts = (names: string[]) =>
  names.map((n) => [n.toLowerCase(), t(n)] as [string, string]);
const btn = (text: string, cb: () => void) => {
  const b = tag("button");
  b.type = "button";
  b.textContent = t(text);
  b.onclick = cb;
  return b;
};
let host: HTMLElement,
  seen = "",
  version = 0;
export function syncCharacterInspector(
  row: any,
  playing: boolean,
  names: string[] = [],
) {
  if (!host) {
    host = tag("section");
    host.id = "character-3d-components";
    document.getElementById("extra")!.append(host);
  }
  const sig = JSON.stringify([
    language(),
    row?.id,
    row?.character3d,
    row?.collider3d,
    playing,
    names,
  ]);
  if (seen === sig) return;
  seen = sig;
  version++;
  host.replaceChildren();
  host.hidden = !row?.character3d && !row?.collider3d;
  if (host.hidden) return;
  function panel(key: string, title: string) {
    const details = tag("details"),
      summary = tag("summary"),
      form = tag("form"),
      fields = tag("fieldset"),
      out = tag("output");
    details.id = key + "-component";
    details.open = true;
    summary.textContent = t(title);
    details.append(summary, form);
    form.append(fields);
    host.append(details);
    guardForm(form);
    fields.disabled = playing;
    out.setAttribute("role", "status");
    const save = (get: () => any) => {
      const saveVersion = version;
      const write = async (v: any) => {
        if (playing || version !== saveVersion) return;
        fields.disabled = true;
        try {
          const r = await saveForm(form, row.id, { [key]: v });
          if (version === saveVersion)
            out.textContent = r?.error ? diagnostic(r.error) : t("Saved");
        } catch (e) {
          if (version === saveVersion) out.textContent = diagnostic(e);
        } finally {
          if (version === saveVersion) fields.disabled = playing;
        }
      };
      const apply = tag("button");
      apply.type = "submit";
      apply.textContent = t("Apply settings");
      fields.append(
        apply,
        btn("Remove component", () => void write(null)),
        out,
      );
      form.onsubmit = (e) => {
        e.preventDefault();
        if (form.reportValidity()) void write(get());
      };
    };
    return { fields, form, save };
  }
  if (row.character3d) {
    const c = row.character3d,
      { fields, form, save } = panel("character3d", "Character controller");
    fields.append(
      label(
        "Camera mode",
        select(
          "view",
          [
            ["first", t("First person")],
            ["third", t("Third person")],
          ],
          c.view,
        ),
      ),
    );
    for (const [key, name, def, min, max] of [
      ["runMultiplier", "Run multiplier", 1.7, 1, 4],
      ["jumpSpeed", "Jump speed", 5, 1, 15],
      ["eyeHeight", "Eye offset", 0.65, 0.05, 8],
      ["distance", "Follow distance", 4, 0.5, 24],
    ] as const)
      fields.append(label(name, number(key, c[key] ?? def, min, max)));
    if (row.kind === "Model" && !row.mesh) {
      const section = tag("details"),
        caption = tag("summary");
      caption.textContent = t("Movement clips");
      section.append(caption);
      fields.append(section);
      for (const m of motionNames) {
        const clips: [string, string][] = [
          ["", t("Automatic clip")],
          ...names.map((n, i) => [String(i), n] as [string, string]),
        ];
        if (c.clips?.[m] !== undefined && !names[c.clips[m]])
          clips.push([
            String(c.clips[m]),
            t("Missing clip") + " #" + c.clips[m],
          ]);
        section.append(
          label(
            m[0].toUpperCase() + m.slice(1),
            select(m, clips, String(c.clips?.[m] ?? "")),
          ),
        );
      }
    }
    const val = (n: string) =>
      (form.elements.namedItem(n) as Field | null)?.value;
    save(() => ({
      ...c,
      view: val("view"),
      runMultiplier: Number(val("runMultiplier")),
      jumpSpeed: Number(val("jumpSpeed")),
      eyeHeight: Number(val("eyeHeight")),
      distance: Number(val("distance")),
      ...(row.kind === "Model" && !row.mesh
        ? {
            clips: Object.fromEntries(
              motionNames
                .filter((m) => val(m) !== "" && val(m) != null)
                .map((m) => [m, Number(val(m))]),
            ),
          }
        : {}),
    }));
  }
  if (row.collider3d) {
    const { fields, form, save } = panel("collider3d", "Compound collider"),
      parts = tag("div");
    fields.append(parts);
    const add = btn("Add shape", () => {
      if (parts.children.length < 8) {
        append({ shape: "box", size: [1, 1, 1] });
        stamp();
      }
    });
    const stamp = () =>
      form.dispatchEvent(new Event("input", { bubbles: true }));
    const update = () => {
      add.disabled = parts.children.length >= 8;
      parts
        .querySelectorAll<HTMLButtonElement>("button")
        .forEach((b) => (b.disabled = parts.children.length <= 1));
    };
    const append = (p: any) => {
      const part = tag("div");
      part.className = "collider-part";
      parts.append(part);
      part.append(
        label(
          "Shape",
          select("shape", opts(["Box", "Sphere", "Capsule"]), p.shape),
        ),
      );
      for (const field of ["size", "offset"]) {
        const line = tag("div");
        line.className = "collider-axis";
        const name = tag("span");
        name.textContent = t(field === "size" ? "Size XYZ" : "Offset XYZ");
        line.append(name);
        for (let i = 0; i < 3; i++) {
          const n = number(
            field,
            p[field]?.[i] ?? 0,
            field === "size" ? 0.01 : -100,
            100,
          );
          n.setAttribute(
            "aria-label",
            t(field === "size" ? "Size XYZ" : "Offset XYZ") + " " + "XYZ"[i],
          );
          line.append(n);
        }
        part.append(line);
      }
      part.append(
        btn("Remove shape", () => {
          if (parts.children.length > 1) {
            part.remove();
            update();
            stamp();
          }
        }),
      );
      update();
    };
    row.collider3d.parts.forEach(append);
    fields.append(add);
    save(() => ({
      parts: [...parts.children].map((p) => ({
        shape: p.querySelector("select")!.value,
        size: [...p.querySelectorAll<HTMLInputElement>('[name="size"]')].map(
          (n) => n.valueAsNumber,
        ),
        offset: [
          ...p.querySelectorAll<HTMLInputElement>('[name="offset"]'),
        ].map((n) => n.valueAsNumber),
      })),
    }));
  }
}
