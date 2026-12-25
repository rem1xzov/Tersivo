import { registerRussian, t } from "./i18n";
registerRussian({
  "WASD · Shift to run · Drag or arrows to look · V to switch view":"WASD · Shift: бег · Обзор: перетаскивание или стрелки · V: вид",
  "Run":"Бег","Switch view":"Сменить вид","Interact":"Взаимодействовать",
  "Touch controls": "Сенсорное управление",
  "Move left": "Влево",
  "Move right": "Вправо",
  "Move forward": "Вперёд",
  "Move back": "Назад",
  Jump: "Прыжок",
  "Restart level": "Начать уровень заново",
  "Use the arrows and Jump": "Стрелки для движения, кнопка для прыжка",
});
export const mobileInput = () =>
  navigator.maxTouchPoints > 0 || matchMedia("(pointer:coarse)").matches;
export function bindTouch(
  keys: () => Set<string> | undefined,
  restart: () => void,
) {
  if (!mobileInput()) return null;
  const css = document.createElement("style");
  css.textContent = `
 html,body{width:100%;height:100%;overflow:hidden;margin:0}body {position:fixed;inset:0;touch-action:none;overscroll-behavior:none;}body>canvas{display:block;position:absolute;inset:0;width:100%!important;height:100%!important;z-index:-1}
 #touch-pad{position:fixed;inset:auto max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));z-index:3;display:flex;align-items:end;justify-content:space-between;pointer-events:none;user-select:none;-webkit-user-select:none}
 #touch-pad button{pointer-events:auto;touch-action:none;min-width:48px;min-height:48px;border:1px solid #bfd4dc88;border-radius:14px;color:#f0fff9;background:#152733d9;font:600 19px system-ui;line-height:1;box-sizing:border-box}
 #touch-pad button[data-down]{background:#86d3b2;color:#123629}
 #touch-pad[hidden],#touch-pad button[hidden]{display:none} #touch-actions{max-width:48vw;flex-wrap:wrap;justify-content:end}
 #touch-arrows{display:grid;grid-template-columns:repeat(3,clamp(48px,8vmin,64px));grid-template-areas:". w ." "a s d";gap:3px}
 #touch-arrows button[data-code="KeyA"]{grid-area:a}#touch-arrows button[data-code="KeyD"]{grid-area:d}
 #touch-arrows button[data-code="KeyW"]{grid-area:w}#touch-arrows button[data-code="KeyS"]{grid-area:s}
 #touch-arrows.planar{grid-template-columns:repeat(2,clamp(48px,8vmin,64px));grid-template-areas:"a d"}
 #touch-actions{display:flex;gap:6px;align-items:flex-end} #touch-actions button{padding:0 .7rem;font-size:15px}
 #hud{top:max(5px,env(safe-area-inset-top));left:max(5px,env(safe-area-inset-left));max-width:62vw;padding:5px 8px;pointer-events:none;font-size:12px}
 #campaign-tools{left:auto;top:max(4px,env(safe-area-inset-top));right:max(4px,env(safe-area-inset-right));bottom:auto}
 #campaign-tools button{min-height:44px;font-size:12px;padding:4px 8px}#campaign-menu>div{max-height:85dvh;overflow-y:auto}
 `;
  document.head.append(css);
  const pad = document.createElement("nav");
  pad.id = "touch-pad";
  pad.setAttribute("aria-label", t("Touch controls"));
  const arrows = document.createElement("div"),
    actions = document.createElement("div");
  arrows.id = "touch-arrows";
  actions.id = "touch-actions";
  pad.append(arrows, actions);
  document.body.append(pad);
  // A tap's down and up can both occur between two frames. Latch actions so
  // a quick tap survives until the sim sees it; never latch a cancelled touch.
  const pending=new Set<string>(), oneShot=new Set(["Space","KeyV","KeyE"]);
  function step(apply:()=>void){
    const target=keys();
    if(!target){pending.clear();apply();return;}
    const added=[...pending].filter(code=>!target.has(code));
    pending.clear();
    for(const code of added)target.add(code);
    try{apply();}finally{for(const code of added)target.delete(code);}
  }
  const held = new Map<number, { code: string; button: HTMLButtonElement }>();
  const release = (pointer: number) => {
    const x = held.get(pointer);
    if (!x) return;
    held.delete(pointer);
    if (![...held.values()].some((y) => y.code === x.code)) {
      keys()?.delete(x.code);
      delete x.button.dataset.down;
    }
  };
  const reset = () => {
    pending.clear();
    for (const id of [...held.keys()]) release(id);
  };
  const controls = [
    ["KeyA", "Move left", "◀"],
    ["KeyD", "Move right", "▶"],
    ["KeyW", "Move forward", "▲"],
    ["KeyS", "Move back", "▼"],
    ["Space", "Jump", t("Jump")],
    ["ShiftLeft","Run","⇧"], ["KeyV","Switch view","◉"],["KeyE","Interact","E"],
  ];
  for (const [code, label, text] of controls) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.code = code;
    b.setAttribute("aria-label", t(label));
    b.textContent = text;
    (["Space","ShiftLeft","KeyV","KeyE"].includes(code) ? actions : arrows).append(b);
    b.addEventListener("pointerdown", (e) => {
      if (!keys() || e.button !== 0) return;
      e.preventDefault();
      release(e.pointerId);
      held.set(e.pointerId, { code, button: b });
      b.setPointerCapture(e.pointerId);
      b.dataset.down = "";
      if(oneShot.has(code))pending.add(code);
      keys()?.add(code);
    });
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
      b.addEventListener(name, (e: PointerEvent) => {
        if(name!=="pointerup" && held.has(e.pointerId))pending.delete(code);
        release(e.pointerId);
      });
    b.oncontextmenu = (e) => e.preventDefault();
  }
  const r = document.createElement("button");
  r.type = "button";
  r.id = "touch-restart";
  r.setAttribute("aria-label", t("Restart level"));
  r.textContent = "↻";
  r.onclick = () => {
    reset();
    restart();
  };
  actions.append(r);
  window.addEventListener("blur", reset);
  document.addEventListener("visibilitychange", reset);
  let state = "";
  return {
    step, reset,
    sync(planar: boolean, show: boolean, character=false, rpg=false) {
      const next = [planar,show,character,rpg].join(":");
      if (state === next) return;
      state = next;
      reset();
      pad.hidden = !show;
      for(const code of ["ShiftLeft","KeyV","KeyE"]) actions.querySelector<HTMLButtonElement>('[data-code="'+code+'"]')!.hidden=code==="KeyE"?!rpg:!character;
      arrows.classList.toggle("planar", planar);
      for (const code of ["KeyW", "KeyS"])
        arrows.querySelector<HTMLButtonElement>(
          '[data-code="' + code + '"]',
        )!.hidden = planar;
    },
  };
}
