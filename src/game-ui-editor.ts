import {editTimeline} from "./timeline-panel";
import {defaultTimeline} from "./timeline";
import { anchors, gameUILayout, kinds, type GameWidget } from "./game-ui";
import { mountGameUI } from "./game-ui-render";
import {
  t,
  registerRussian,
  localizeStatic,
  onLanguageChange,
  diagnostic,
} from "./i18n";
import "./game-ui-editor.css";
registerRussian({
  "Game interface": "Интерфейс игры",
  "Edit game interface": "Редактор интерфейса игры",
  "Interface preview": "Предпросмотр интерфейса",
  "Example values": "Демонстрационные данные",
  Widgets: "Виджеты",
  "New widget": "Новый виджет",
  "Widget type": "Тип виджета",
  "Widget text": "Текст виджета",
  "Game screen": "Экран игры",
  Anchor: "Привязка",
  "Button action": "Действие кнопки",
  HUD: "HUD",
  "In-game menu": "Внутриигровое меню",
  "Text label": "Надпись",
  "Game button": "Кнопка",
  "Open menu": "Открыть меню",
  "Close menu": "Закрыть меню",
  "Top left": "Сверху слева",
  "Top right": "Сверху справа",
  "Bottom left": "Снизу слева",
  "Bottom right": "Снизу справа",
  Center: "По центру",
  "Remove widget": "Удалить виджет",
  "Add widget": "Добавить виджет",
  "Save interface": "Сохранить интерфейс",
  "No widgets yet": "Виджетов пока нет",
  Widget: "Виджет",
  "Show HUD": "Показать HUD",
  "Show menu": "Показать меню",
  "Preview only": "Только предпросмотр",
  "Layout changed. Reopen the editor.":
    "Интерфейс изменился. Откройте редактор заново.",
  "Invalid game UI control for this screen.":
    "Этот элемент недоступен на выбранном экране.",
  "Label text is required.": "Введите текст надписи.",
  "Move up": "Поднять",
  "Move down": "Опустить",
  "16 widgets maximum.": "Не больше 16 виджетов.",
});
const names = {
  hud: "HUD",
  menu: "In-game menu",
  health: "Health",
  inventory: "Inventory",
  objective: "Objective",
  button: "Game button",
  label: "Text label",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  interact: "Interact",
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-right": "Bottom right",
  center: "Center",
};
const el = <K extends keyof HTMLElementTagNameMap>(tag: K) =>
  document.createElement(tag);
let active: any,
  dialog: HTMLDialogElement,
  launch: HTMLButtonElement,
  sceneOverlay: ReturnType<typeof mountGameUI> | undefined,
  demo: ReturnType<typeof mountGameUI>;
let draft: GameWidget[] = [],
  base = "",
  projectId = "",
  current = "",
  demoMenu = false,
  busy = false;
const by = <E extends HTMLElement>(id: string) =>
  dialog.querySelector<E>("#gw-" + id)!;
const select = (key: string) => by<HTMLSelectElement>(key);
const chosen = () => draft.find((w) => w.id === current);
const option = (key: string) => new Option(t(names[key]), key);
function preview() {
  const o = chosen(),
    disabled = busy || !o;
  by<HTMLFieldSetElement>("fields").disabled = disabled;
  by<HTMLButtonElement>("save").disabled = busy;
  by<HTMLButtonElement>("add").disabled = busy || draft.length >= 16;
  by<HTMLButtonElement>("up").disabled = disabled || draft.indexOf(o!) <= 0;
  by<HTMLButtonElement>("down").disabled =
    disabled || draft.indexOf(o!) >= draft.length - 1;
  by<HTMLButtonElement>("delete").disabled = disabled;
  by<HTMLButtonElement>("demoHUD").setAttribute(
    "aria-pressed",
    String(!demoMenu),
  );
  by<HTMLButtonElement>("demoMenu").setAttribute(
    "aria-pressed",
    String(demoMenu),
  );
  demo.render(
    draft,
    {
      rpg: {
        hp: 72,
        maxHp: 100,
        inventory: { Prism: 2 },
        quest: "Mosslight Post",
      },
    },
    true,
    demoMenu,
  );
}
function display() {
  select("list").replaceChildren(
    ...draft.map(
      (w, i) =>
        new Option(
          i +
            1 +
            ". " +
            (w.label || t(names[w.kind])) +
            " · " +
            t(names[w.screen]),
          w.id,
        ),
    ),
  );
  if (!draft.length) select("list").append(new Option(t("No widgets yet"), ""));
  select("list").value = current;
  const w = chosen();
  for (const [id, vs] of [
    ["kind", kinds],
    ["screen", ["hud", "menu"]],
    ["anchor", anchors],
  ] as const)
    select(id).replaceChildren(...vs.map(option));
  const actions =
    w?.screen === "menu" ? ["closeMenu"] : ["openMenu", "interact"];
  select("action").replaceChildren(...actions.map(option));
  for (const id of ["kind", "anchor", "screen", "action"])
    select(id).value = w?.[id] || select(id).options[0]?.value;
  by<HTMLInputElement>("label").value = w?.label || "";
  select("action").closest("label")!.hidden = w?.kind !== "button";
  preview();
}
function mount(host: HTMLElement) {
  launch = el("button");
  launch.id = "game-ui-edit";
  launch.type = "button";
  launch.textContent = "Edit game interface";
  const controls = host.querySelector(".project-controls") || host;
  controls.querySelector("output")?.before(launch);
  localizeStatic(launch);
  dialog = el("dialog");
  dialog.id = "game-ui-designer";
  dialog.setAttribute("aria-labelledby", "gw-title");
  dialog.innerHTML = `<header><strong id="gw-title">Game interface</strong><button type="button" id="gw-close" aria-label="Close">×</button></header>
   <div class="gw-designer-body"><div class="gw-list-tools"><label>Widgets<select size="5" id="gw-list"></select></label><div><button id="gw-add" type="button">Add widget</button><button id="gw-delete" type="button">Remove widget</button></div><div><button id="gw-up" type="button">Move up</button><button id="gw-down" type="button">Move down</button></div>
   <fieldset id="gw-fields"><label>Widget type<select id="gw-kind"></select></label><label>Widget text<input id="gw-label" maxlength="80"></label><label>Game screen<select id="gw-screen"></select></label><label>Anchor<select id="gw-anchor"></select></label><label>Button action<select id="gw-action"></select></label><button id="gw-timeline" type="button">Edit timeline</button></fieldset></div>
   <div class="gw-sample"><strong>Interface preview</strong><small>Example values</small><div><button id="gw-demoHUD" type="button">Show HUD</button><button id="gw-demoMenu" type="button">Show menu</button></div><div id="gw-preview"></div></div></div>
   <footer><output id="gw-out" role="status"></output><button type="button" id="gw-save">Save interface</button></footer>`;
  document.body.append(dialog);
  localizeStatic(dialog);
  demo = mountGameUI(by("preview"), (cmd) => {
    if ("dismiss" in cmd) demoMenu = false;
    else {
      const w = draft.find((x) => x.id === cmd.widget);
      if (w?.action === "openMenu") demoMenu = true;
      else if (w?.action === "closeMenu") demoMenu = false;
      else by("out").textContent = t("Preview only");
    }
    preview();
  });
  const click = (id: string, fn: () => void) => {
    by<HTMLButtonElement>(id).onclick = fn;
  };
  launch.onclick = () => {
    if (!active?.campaign || active.playing) return;
    projectId = active.campaign.id;
    base = JSON.stringify(active.campaign.ui || []);
    draft = JSON.parse(base);
    current = draft[0]?.id || "";
    demoMenu = false;
    by("out").textContent = "";
    display();
    dialog.showModal();
  };
  select("list").onchange = () => {
    current = select("list").value;
    demoMenu = chosen()?.screen === "menu";
    display();
  };
  click("add", () => {
    if (draft.length >= 16) return;
    let n = 1;
    while (draft.some((w) => w.id === "widget-" + n)) n++;
    current = "widget-" + n;
    draft.push({
      id: current,
      kind: "label",
      label: t("Widget") + " " + n,
      screen: demoMenu ? "menu" : "hud",
      anchor: "top-left",
    });
    display();
    by<HTMLInputElement>("label").focus();
  });
  click("delete", () => {
    const index = draft.findIndex((w) => w.id === current);
    if (index < 0) return;
    draft.splice(index, 1);
    current = draft[Math.min(index, draft.length - 1)]?.id || "";
    display();
  });
  for (const [id, offset] of [
    ["up", -1],
    ["down", 1],
  ] as const)
    click(id, () => {
      const i = draft.findIndex((w) => w.id === current),
        j = i + offset;
      if (i < 0 || j < 0 || j >= draft.length) return;
      [draft[i], draft[j]] = [draft[j], draft[i]];
      display();
    });
  by<HTMLInputElement>("label").oninput = () => {
    const w = chosen();
    if (!w) return;
    w.label = by<HTMLInputElement>("label").value;
    const i = draft.indexOf(w);
    select("list").options[i].text =
      i + 1 + ". " + (w.label || t(names[w.kind])) + " · " + t(names[w.screen]);
    preview();
  };
  for (const id of ["kind", "screen", "anchor", "action"])
    select(id).onchange = () => {
      const w = chosen();
      if (!w) return;
      w[id] = select(id).value;
      if (w.kind !== "button") delete w.action;
      else if (w.screen === "menu") w.action = "closeMenu";
      else if (!w.action || w.action === "closeMenu") w.action = "openMenu";
      demoMenu = w.screen === "menu";
      display();
    };
  click("timeline",()=>{
    const w=chosen();if(!w)return;
    editTimeline(w.timeline??defaultTimeline("ui.opacity",0,1),"ui",async next=>{
      if(!dialog.open || !draft.includes(w))throw Error("Layout changed. Reopen the editor.");
      if(next)w.timeline=next;else delete w.timeline;preview();
    });
  });
  click("demoHUD", () => {
    demoMenu = false;
    preview();
  });
  click("demoMenu", () => {
    demoMenu = true;
    preview();
  });
  click("close", () => dialog.close());
  click("save", async () => {
    if (busy) return;
    if (draft.some((w) => w.kind === "label" && !w.label?.trim())) {
      by("out").textContent = t("Label text is required.");
      return;
    }
    const r = gameUILayout.safeParse(draft);
    if (!r.success) {
      by("out").textContent = t("Invalid game UI control for this screen.");
      return;
    }
    busy = true;
    preview();
    try {
      const answer = await window.call("project_edit", {
        op: "setGameUI",
        widgets: r.data,
        base: JSON.parse(base),
        projectId,
      });
      if (answer?.error) throw Error(answer.error);
      dialog.close();
    } catch (e) {
      by("out").textContent = String(e).includes("Layout changed")
        ? t("Layout changed. Reopen the editor.")
        : diagnostic(e);
    } finally {
      busy = false;
      preview();
    }
  });
  onLanguageChange(() => {
    if (dialog?.open) display();
  });
}
export function syncGameUI(host: HTMLElement, state: any) {
  if (!launch) mount(host);
  if (dialog.open && (projectId !== state.campaign?.id || state.playing))
    dialog.close();
  active = state;
  launch.disabled = state.playing;
  const port = document.getElementById("port");
  if (!port) return;
  if (!sceneOverlay)
    sceneOverlay = mountGameUI(port, (cmd) => {
      void window.call("gameUIInput", cmd);
    });
  sceneOverlay.render(
    state.campaign.ui || [],
    state.game,
    state.playing,
    !!state.campaign.uiMenu,
  );
}
