import {
  type Channel,
  type Timeline,
  type Track,
  type Guard,
  sceneChannels,
  uiChannels,
  sceneTimeline,
  uiTimeline,
  defaultTimeline,
  sampleTrack,
  limitsFor,
} from "./timeline";
import { playInputKeys } from "./character3d";
import {
  t,
  registerRussian,
  diagnostic,
  onLanguageChange,
  localizeStatic,
} from "./i18n";
import { captureSelection, patchSelection } from "./selection-ui";
import "./timeline.css";
registerRussian({
  "Property timeline": "Анимация свойств",
  "Animate properties with states and keyframes.":
    "Настройте состояния, переходы и ключевые кадры.",
  "Edit timeline": "Редактировать анимацию",
  "Timeline editor": "Редактор анимации",
  States: "Состояния",
  "Add state": "Добавить состояние",
  "Remove state": "Удалить состояние",
  "Set initial": "Назначить начальным",
  Initial: "Начальное",
  "Duration (s)": "Длительность (с)",
  Loop: "Цикл",
  Property: "Свойство",
  Interpolation: "Интерполяция",
  Track: "Дорожка",
  "Add track": "Добавить дорожку",
  "Remove track": "Удалить дорожку",
  Keys: "Кадры",
  "Time (s)": "Время (с)",
  Value: "Значение",
  "Set key": "Записать кадр",
  "Delete key": "Удалить кадр",
  Transitions: "Переходы",
  Destination: "Назначение",
  Condition: "Условие",
  "Key or flag": "Клавиша или флаг",
  "Blend (s)": "Смешивание (с)",
  "Add transition": "Добавить переход",
  "Reset timeline": "Убрать анимацию",
  "State name": "Имя состояния",
  Step: "Ступени",
  Linear: "Линейно",
  Smooth: "Плавно",
  "End of state": "Конец состояния",
  "Flag set": "Флаг установлен",
  "Key held": "Клавиша нажата",
  "Key released": "Клавиша отпущена",
  "Missing or invalid timeline value.": "Недопустимое значение анимации.",
  "Time cursor": "Курсор времени",
  "Timeline curve": "Кривая анимации",
  "Invalid timeline key time or value.":
    "Время или значение кадра недопустимо.",
  "Invalid or duplicate timeline transition.":
    "Недопустимый или повторный переход.",
  "Invalid timeline state name or initial state.":
    "Проверьте имена и начальное состояние.",
  "Unsupported timeline property.": "Это свойство не поддерживается.",
  "Duplicate timeline property.": "Свойство повторяется.",
  "Timeline key budget exceeded.": "Превышен лимит ключевых кадров.",
  "Timeline needs an object without a competing controller or physics.":
    "Для анимации нужен объект без физики или другого управления.",
  "Choose a distinct destination and a valid guard.":
    "Укажите другое состояние и корректное условие.",
  "Add a key at or after 0s, within this state.":
    "Кадр должен лежать в пределах состояния.",
  "No outgoing transitions": "Нет исходящих переходов",
  "Property value at cursor": "Значение свойства в выбранный момент",
  "Track preview": "Предпросмотр дорожки",
  "Max 12 states / 256 keys": "До 12 состояний и 256 кадров",
  "Save timeline": "Сохранить анимацию",
  "Playback state": "Состояние воспроизведения",
});
const $ = <K extends keyof HTMLElementTagNameMap>(tag: K) =>
  document.createElement(tag);
const labels: Record<string, string> = {
  linear: "Linear",
  smooth: "Smooth",
  step: "Step",
  end: "End of state",
  held: "Key held",
  released: "Key released",
  flag: "Flag set",
};
const displayChannel = (p: string) => (p.startsWith("ui.") ? p.slice(3) : p);
type Mode = "scene" | "ui";
let dialog: HTMLDialogElement | undefined;
let redraw: (() => void) | undefined;
onLanguageChange(() => {
  if (dialog?.open) redraw?.();
});
export function closeTimelineEditor() {
  dialog?.close();
}
export function editTimeline(
  value: Timeline,
  mode: Mode,
  save: (next: Timeline | null) => Promise<void>,
) {
  dialog?.close();
  dialog?.remove();
  const d = $("dialog");
  dialog = d;
  d.className = "tl-dialog";
  d.id = "timeline-editor";
  d.setAttribute("aria-label", "Timeline editor");
  document.body.append(d);
  const g = structuredClone(value),
    channels = mode === "scene" ? sceneChannels : uiChannels;
  let stateName = g.initial,
    trackName: Channel = g.states.find((x) => x.name === stateName)!.tracks[0]
      .property,
    cursor = 0,
    pending = false;
  d.innerHTML = `<header><strong>Timeline editor</strong><small>Max 12 states / 256 keys</small></header>
   <div class="tl-body"><section><h3>States</h3><div id="tl-states" class="tl-buttons"></div><label>State name<input id="tl-name" maxlength="32" autocomplete="off"></label>
   <div class="tl-buttons"><button id="tl-add-state">Add state</button><button id="tl-remove-state">Remove state</button><button id="tl-initial">Set initial</button></div>
   <label>Duration (s)<input id="tl-duration" type="number" min=".01" max="120" step="any"></label><label><input id="tl-loop" type="checkbox"> Loop</label>
   <h3>Transitions</h3><div id="tl-edges"></div><label>Destination<select id="tl-to"></select></label><label>Condition<select id="tl-when"></select></label>
   <label>Key or flag<input id="tl-arg" list="tl-keynames" maxlength="32"><datalist id="tl-keynames"></datalist></label>
   <label>Blend (s)<input id="tl-blend" type="number" min="0" max="10" value="0.15" step="0.05"></label><button id="tl-add-edge">Add transition</button></section>
   <section><h3>Keys</h3><label>Track<select id="tl-track"></select></label><div class="tl-buttons"><select id="tl-new-track" aria-label="Property"></select><button id="tl-add-track">Add track</button><button id="tl-remove-track">Remove track</button></div>
   <label>Interpolation<select id="tl-interp"></select></label>
   <svg id="tl-curve" role="img" aria-label="Timeline curve" viewBox="0 0 400 112" preserveAspectRatio="none"></svg>
   <label>Time cursor<input id="tl-cursor" type="range" min="0" step=".001"></label><output id="tl-sample" aria-label="Property value at cursor"></output>
   <div class="tl-buttons" id="tl-keys"></div><div class="tl-buttons"><label>Time (s)<input id="tl-time" type="number" min="0" step="any"></label><label>Value<input id="tl-value" type="number" step="any"></label></div>
   <div class="tl-buttons"><button id="tl-key">Set key</button><button id="tl-drop-key">Delete key</button></div></section></div>
   <footer><output id="tl-error" role="status"></output><button id="tl-clear">Reset timeline</button><button id="tl-cancel">Cancel</button><button id="tl-save">Save timeline</button></footer>`;
  localizeStatic(d);
  const el = <T extends HTMLElement>(id: string) =>
    d.querySelector<T>("#tl-" + id)!;
  const input = (id: string) => el<HTMLInputElement>(id),
    select = (id: string) => el<HTMLSelectElement>(id),
    btn = (id: string) => el<HTMLButtonElement>(id);
  const fill = (
    id: string,
    a: readonly string[],
    v?: string,
    fmt = (x: string) => t(labels[x] || x),
  ) => {
    const f = select(id);
    f.replaceChildren(...a.map((x) => new Option(fmt(x), x)));
    if (v !== undefined) f.value = v;
  };
  const err = (s: string) => {
    el("error").textContent = diagnostic(s);
  };
  const active = () => g.states.find((x) => x.name === stateName)!;
  const track = () => active().tracks.find((x) => x.property === trackName)!;
  const makeButton = (title: string, fn: () => void) => {
    const b = $("button");
    b.type = "button";
    b.textContent = title;
    b.onclick = fn;
    return b;
  };
  function plot() {
    const keys = track().keys,
      lo = Math.min(...keys.map((k) => k[1])),
      hi = Math.max(...keys.map((k) => k[1]));
    const sx = (tm: number) => 4 + (392 * tm) / active().duration,
      sy = (v: number) => (hi === lo ? 56 : 102 - (92 * (v - lo)) / (hi - lo));
    const svg = d.querySelector("svg")!,
      ns = "http://www.w3.org/2000/svg";
    const mk = (tag: string, attrs: Record<string, string | number>) => {
      const a = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) a.setAttribute(k, String(v));
      return a;
    };
    const pts = Array.from({ length: 151 }, (_, i) => {
      const tm = (active().duration * i) / 150;
      return sx(tm) + "," + sy(sampleTrack(track(), tm));
    }).join(" ");
    svg.replaceChildren(
      mk("polyline", {
        points: pts,
        fill: "none",
        stroke: "currentColor",
        "stroke-width": 2,
      }),
      mk("line", {
        x1: sx(cursor),
        x2: sx(cursor),
        y1: 0,
        y2: 112,
        stroke: "#eee",
        "stroke-dasharray": "3 4",
      }),
      ...keys.map(([tm, v]) =>
        mk("circle", { cx: sx(tm), cy: sy(v), r: 3, fill: "currentColor" }),
      ),
    );
    el("sample").textContent =
      cursor.toFixed(3) +
      " s · " +
      trackName +
      " = " +
      Number(sampleTrack(track(), cursor).toFixed(4));
  }
  function position(n: number) {
    cursor = Math.max(0, Math.min(active().duration, n));
    input("cursor").value = String(cursor);
    input("time").value = String(Number(cursor.toFixed(6)));
    input("value").value = String(
      Number(sampleTrack(track(), cursor).toFixed(6)),
    );
    btn("drop-key").disabled =
      track().keys.length === 1 || !track().keys.some((k) => k[0] === cursor);
    plot();
  }
  function draw() {
    const s = active();
    if (!s.tracks.some((x) => x.property === trackName))
      trackName = s.tracks[0].property;
    const tr = track();
    el("states").replaceChildren(
      ...g.states.map((st) => {
        const b = makeButton(
          (st.name === g.initial ? "● " : "") + st.name,
          () => {
            stateName = st.name;
            cursor = 0;
            draw();
          },
        );
        b.setAttribute("aria-pressed", String(st === s));
        return b;
      }),
    );
    btn("add-state").disabled = g.states.length >= 12;
    btn("remove-state").disabled = g.states.length <= 1;
    btn("initial").disabled = stateName === g.initial;
    input("duration").value = String(s.duration);
    input("loop").checked = s.loop;
    const edges = g.transitions.filter((e) => e.from === stateName);
    el("edges").replaceChildren(
      ...edges.map((e) => {
        const p = $("div");
        p.textContent =
          e.from +
          " → " +
          e.to +
          " · " +
          t(labels[e.when.on]) +
          (e.when.on === "flag"
            ? " " + e.when.flag
            : e.when.on === "end"
              ? ""
              : " " + e.when.key) +
          " · " +
          e.blend +
          " s ";
        const rm = makeButton("×", () => {
          g.transitions.splice(g.transitions.indexOf(e), 1);
          draw();
        });
        rm.setAttribute("aria-label", t("Remove"));
        p.append(rm);
        return p;
      }),
    );
    if (!edges.length) el("edges").textContent = t("No outgoing transitions");
    fill(
      "to",
      g.states.filter((st) => st !== s).map((st) => st.name),
      undefined,
      (x) => x,
    );
    fill(
      "when",
      ["end", "held", "released", "flag"],
      select("when").value || "end",
    );
    input("arg").disabled = select("when").value === "end";
    el("keynames").replaceChildren(
      ...playInputKeys.map((k) => new Option(k, k)),
    );
    btn("add-edge").disabled =
      g.states.length < 2 || g.transitions.length >= 24;
    fill(
      "track",
      s.tracks.map((x) => x.property),
      tr.property,
      displayChannel,
    );
    const options = channels.filter(
      (p) => !s.tracks.some((t) => t.property === p),
    );
    fill("new-track", options, undefined, displayChannel);
    btn("add-track").disabled = !options.length;
    btn("remove-track").disabled = s.tracks.length === 1;
    fill("interp", ["step", "linear", "smooth"], tr.interpolation);
    input("cursor").max = input("time").max = String(s.duration);
    const [min, max] = limitsFor(tr.property);
    input("value").min = String(min);
    input("value").max = String(max);
    el("keys").replaceChildren(
      ...tr.keys.map(([tm]) => makeButton(tm + " s", () => position(tm))),
    );
    position(cursor);
  }
  redraw = draw;
  input("cursor").oninput = () => position(Number(input("cursor").value));
  // Keep the numeric key editor independent of the scrubber: changing key
  // time must not overwrite a value the author is simultaneously entering.
  input("time").oninput = () => {
    if (input("time").value === "" || !input("time").checkValidity()) return;
    cursor = input("time").valueAsNumber;
    input("cursor").value = String(cursor);
    btn("drop-key").disabled =
      track().keys.length === 1 || !track().keys.some((k) => k[0] === cursor);
    plot();
  };
  btn("add-state").onclick = () => {
    let name = input("name").value.trim();
    if (
      !/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(name) ||
      g.states.some((s) => s.name === name)
    ) {
      err("Invalid timeline state name or initial state.");
      return;
    }
    g.states.push({ ...structuredClone(active()), name });
    stateName = name;
    input("name").value = "";
    cursor = 0;
    draw();
  };
  btn("remove-state").onclick = () => {
    if (g.states.length <= 1) return;
    g.states = g.states.filter((s) => s.name !== stateName);
    g.transitions = g.transitions.filter(
      (e) => e.from !== stateName && e.to !== stateName,
    );
    if (g.initial === stateName) g.initial = g.states[0].name;
    stateName = g.initial;
    cursor = 0;
    draw();
  };
  btn("initial").onclick = () => {
    g.initial = stateName;
    draw();
  };
  input("duration").onchange = () => {
    const v = input("duration").valueAsNumber;
    if (
      !Number.isFinite(v) ||
      v < 0.01 ||
      v > 120 ||
      active().tracks.some((t) => t.keys.some((k) => k[0] > v))
    ) {
      err("Invalid timeline key time or value.");
      input("duration").value = String(active().duration);
      return;
    }
    active().duration = v;
    draw();
  };
  input("loop").onchange = () => (active().loop = input("loop").checked);
  select("when").onchange = () => {
    input("arg").disabled = select("when").value === "end";
    input("arg").value = ["held", "released"].includes(select("when").value)
      ? "KeyE"
      : "";
  };
  btn("add-edge").onclick = () => {
    const on = select("when").value,
      to = select("to").value,
      arg = input("arg").value,
      blend = input("blend").valueAsNumber;
    const when = (
      on === "end"
        ? { on }
        : on === "flag"
          ? { on, flag: arg }
          : { on, key: arg }
    ) as Guard;
    const next = { from: stateName, to, when, blend };
    if (
      !(mode === "scene" ? sceneTimeline : uiTimeline).safeParse({
        ...g,
        transitions: [...g.transitions, next],
      }).success
    ) {
      err("Choose a distinct destination and a valid guard.");
      return;
    }
    g.transitions.push(next);
    draw();
  };
  select("track").onchange = () => {
    trackName = select("track").value as Channel;
    draw();
  };
  select("interp").onchange = () => {
    track().interpolation = select("interp").value as Track["interpolation"];
    position(cursor);
  };
  btn("add-track").onclick = () => {
    const p = select("new-track").value as Channel;
    if (!p) return;
    trackName = p;
    active().tracks.push({
      property: p,
      interpolation: "linear",
      keys: [
        [
          0,
          p.startsWith("s.") || p === "ui.opacity" || p === "ui.scale" ? 1 : 0,
        ],
      ],
    });
    draw();
  };
  btn("remove-track").onclick = () => {
    if (active().tracks.length > 1) {
      active().tracks = active().tracks.filter(
        (tr) => tr.property !== trackName,
      );
      draw();
    }
  };
  btn("key").onclick = () => {
    const at = input("time").valueAsNumber,
      v = input("value").valueAsNumber,
      [lo, hi] = limitsFor(trackName);
    if (
      !Number.isFinite(at) ||
      at < 0 ||
      at > active().duration ||
      !Number.isFinite(v) ||
      v < lo ||
      v > hi
    )
      return err("Invalid timeline key time or value.");
    const tr = track();
    const old = tr.keys.find((k) => k[0] === at);
    if (old) old[1] = v;
    else if (tr.keys.length < 48) {
      tr.keys.push([at, v]);
      tr.keys.sort((a, b) => a[0] - b[0]);
    } else return err("Timeline key budget exceeded.");
    cursor = at;
    draw();
  };
  btn("drop-key").onclick = () => {
    if (track().keys.length > 1)
      track().keys = track().keys.filter((k) => k[0] !== cursor);
    draw();
  };
  const commit = async (clear: boolean) => {
    if (pending) return;
    const res = (mode === "scene" ? sceneTimeline : uiTimeline).safeParse(g);
    if (!clear && !res.success)
      return err(
        res.error.issues[0]?.message || "Missing or invalid timeline value.",
      );
    pending = true;
    d.inert = true;
    try {
      await save(clear ? null : res.data!);
      d.close();
    } catch (e) {
      err(String((e as Error).message || e));
    } finally {
      d.inert = false;
      pending = false;
    }
  };
  btn("save").onclick = () => void commit(false);
  btn("clear").onclick = () => void commit(true);
  btn("cancel").onclick = () => d.close();
  d.onclose = () => {
    d.remove();
    if (dialog === d) {
      dialog = undefined;
      redraw = undefined;
    }
  };
  draw();
  d.showModal();
}
let panel: HTMLElement | undefined, launch: HTMLButtonElement, selected: any;
export function syncTimelinePanel(row: any, playing: boolean) {
  if (!panel) {
    panel = $("section");
    panel.id = "timeline-component";
    launch = $("button");
    launch.id = "timeline-edit";
    launch.type = "button";
    launch.textContent = "Edit timeline";
    panel.append(launch);
    document.getElementById("extra")!.append(panel);
    localizeStatic(panel);
    launch.onclick = () => {
      const target = captureSelection();
      if (!target || target.objectId !== selected?.id || !selected.timeline)
        return;
      editTimeline(selected.timeline, "scene", async (next) => {
        const r = await patchSelection(target, { timeline: next });
        if (r?.error) throw Error(r.error);
      });
    };
  }
  selected = row;
  panel.hidden = !row?.timeline;
  launch.disabled = playing;
}
