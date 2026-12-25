import { anchors, type GameWidget, type UiCommand } from "./game-ui";
import { language, registerRussian, t } from "./i18n";
registerRussian({
  "Game interface": "Интерфейс игры",
  Health: "Здоровье",
  Inventory: "Инвентарь",
  Objective: "Цель",
  Journal: "Журнал",
  Interact: "Взаимодействовать",
  Empty: "Пусто",
  "Not available": "Недоступно",
  "No objective": "Нет задания",
  "Return to game": "Вернуться в игру",
});
/* Self-contained styles: the HTML export runs as one file with no network. */
const css = `
.game-widgets{position:absolute;inset:0;pointer-events:none;z-index:2;overflow:hidden;font:500 clamp(12px,1.35vw,16px)/1.35 system-ui;color:#f1f5f8;}
body>.game-widgets{position:fixed}
.game-widgets[hidden],.gw-group[hidden]{display:none!important}
.game-widgets [data-id],.gw-close{box-sizing:border-box;min-width:0;max-width:100%;margin:0;padding:7px 10px;border:1px solid #49545c;border-radius:8px;color:#f1f5f8;background:#182127f2;overflow-wrap:anywhere;white-space:normal;text-align:start;font:inherit;}
.gw-group{position:absolute;display:flex;flex-flow:column nowrap;gap:4px;max-width:min(44%,24rem);max-height:47%;overflow:auto;overscroll-behavior:contain}
.gw-group[data-anchor$=left]{left:10px;align-items:flex-start}
.gw-group[data-anchor$=right]{right:10px;align-items:flex-end}
.gw-group[data-anchor^=top]{top:10px}.gw-group[data-anchor^=bottom]{bottom:10px}
.gw-group[data-anchor=center]{left:50%;top:50%;transform:translate(-50%,-50%);align-items:center;text-align:center;max-height:75%}
.game-widgets button{pointer-events:auto;cursor:pointer;min-height:32px;background:#26463f;color:#f0fff8}
.game-widgets button:focus-visible{outline:2px solid #9de8d0}
.game-widgets progress{display:block;width:9rem;max-width:100%;height:.5rem;margin-top:.25rem;accent-color:#7edbbc}
.game-widgets[data-menu=true]{background:#101820dc;pointer-events:auto;z-index:4}
.game-widgets[data-menu=true] .gw-group{pointer-events:auto}
#port:has(.game-widgets:not([hidden])) #hud{top:auto;bottom:2.4rem;max-width:50%}
body:has(>.game-widgets:not([hidden]))>#hud{top:auto;bottom:3.75rem;max-width:48vw;font-size:12px;pointer-events:none}
body:has(>.game-widgets[data-menu=true]:not([hidden]))>#campaign-tools,
body:has(>.game-widgets[data-menu=true]:not([hidden]))>#hud{visibility:hidden}
body:has(>.game-widgets:not([hidden]))>#campaign-tools{right:50%;transform:translateX(50%)}
@media(pointer:coarse){body>.game-widgets:not([data-menu=true]) .gw-group[data-anchor^=bottom]{bottom:max(116px,30dvh)}body>.game-widgets button{min-height:44px}body:has(>.game-widgets:not([hidden]))>#hud{bottom:65px;font-size:11px}}
`;
const defaults = {
  label: "",
  health: "Health",
  inventory: "Inventory",
  objective: "Objective",
  openMenu: "Journal",
  closeMenu: "Return to game",
  interact: "Interact",
};
export function mountGameUI(
  host: HTMLElement,
  onCommand: (cmd: UiCommand) => void,
) {
  if (!document.getElementById("tersivo-game-ui-style")) {
    const s = document.createElement("style");
    s.id = "tersivo-game-ui-style";
    s.textContent = css;
    document.head.append(s);
  }
  const layer = document.createElement("section");
  layer.className = "game-widgets";
  layer.hidden = true;
  host.append(layer);
  let signature = "",
    current: GameWidget[] = [],
    nodeById = new Map<string, HTMLElement>(),
    priorFocus: string | undefined;
  const val = (el: Element, s: string) => {
    if (el.textContent !== s) el.textContent = s;
  };
  function render(
    layout: GameWidget[],
    status: any,
    show: boolean,
    menu = false,
  ) {
    layer.hidden = !show || !layout.length;
    if (layer.hidden) {
      signature = "";
      return;
    }
    const sig = JSON.stringify([layout, menu, language()]);
    if (sig !== signature) {
      const changedMenu =
        layer.dataset.menu !== undefined && layer.dataset.menu !== String(menu);
      if (changedMenu && menu)
        priorFocus = (document.activeElement as HTMLElement)?.dataset?.id;
      layer.replaceChildren();
      nodeById.clear();
      signature = sig;
      current = layout.filter(
        (w) => (w.screen || "hud") === (menu ? "menu" : "hud"),
      );
      layer.dataset.menu = String(menu);
      layer.setAttribute("aria-label", t(menu ? "Journal" : "Game interface"));
      for (const anchor of anchors) {
        const group = document.createElement("div");
        group.className = "gw-group";
        group.dataset.anchor = anchor;
        for (const w of current.filter(
          (w) => (w.anchor || "top-left") === anchor,
        )) {
          const el = document.createElement(
            w.kind === "button" ? "button" : "div",
          );
          el.dataset.id = w.id;
          el.dataset.kind = w.kind;
          if (w.kind === "button") {
            (el as HTMLButtonElement).type = "button";
            el.textContent = w.label || t(defaults[w.action!]);
            el.onclick = () => onCommand({ widget: w.id });
          } else if (w.kind === "health") {
            const line = document.createElement("span"),
              progress = document.createElement("progress");
            progress.setAttribute("aria-label", w.label || t("Health"));
            el.append(line, progress);
          }
          group.append(el);
          nodeById.set(w.id, el);
        }
        // Never allow an authored menu without a way out.
        if (
          menu &&
          anchor === "center" &&
          !current.some((w) => w.action === "closeMenu")
        ) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "gw-close";
          b.textContent = t("Return to game");
          b.onclick = () => onCommand({ dismiss: true });
          group.append(b);
        }
        if (group.childElementCount) layer.append(group);
      }
      if (changedMenu) {
        if (menu)
          layer
            .querySelector<HTMLButtonElement>("button")
            ?.focus({ preventScroll: true });
        else nodeById.get(priorFocus || "")?.focus({ preventScroll: true });
      }
    }
    const data = status?.rpg;
    for (const w of current) {
      if (w.kind === "button") continue;
      const title = w.label || t(defaults[w.kind]),
        el = nodeById.get(w.id)!;
      if (w.kind === "health") {
        const p = el.lastElementChild as HTMLProgressElement;
        const known =
          Number.isFinite(data?.maxHp) &&
          data.maxHp > 0 &&
          Number.isFinite(data?.hp);
        const hp = known ? Math.min(data.maxHp, Math.max(0, data.hp)) : 0;
        val(
          el.firstElementChild!,
          title + ": " + (known ? hp + " / " + data.maxHp : t("Not available")),
        );
        if (known && p.max !== data.maxHp) p.max = data.maxHp;
        if (known && p.value !== hp) p.value = hp;
        p.hidden = !known;
      } else if (w.kind === "inventory") {
        const items = Object.entries(data?.inventory || {})
          .filter(([, n]) => Number(n) > 0)
          .map(([k, n]) => k + " ×" + n);
        val(
          el,
          title +
            ": " +
            (data
              ? items.length
                ? items.join(" · ")
                : t("Empty")
              : t("Not available")),
        );
      } else if (w.kind === "objective")
        val(
          el,
          title +
            ": " +
            (status?.result
              ? t(status.result)
              : data?.quest || status?.objective || t("No objective")),
        );
      else val(el, title);
    }
  }
  return { render, close: () => layer.remove() };
}
