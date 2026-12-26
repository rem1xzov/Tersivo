import {syncGameUI} from "./game-ui-editor";
import { syncProjectReview } from "./project-review";
import "./project-panel.css";
import {
  registerRussian,
  localizeStatic,
  t,
  diagnostic,
  onLanguageChange,
} from "./i18n";
registerRussian({
  "Asset usage":"Использование ресурсов",
  "More references":"Следующие ссылки",
  "Library / export / references":"Библиотека / экспорт / ссылки",
  "Project levels": "Уровни проекта",
  "Active level": "Текущий уровень",
  "New level or prefab name": "Название уровня или префаба",
  "Add 3D": "Добавить 3D",
  "Add 2D": "Добавить 2D",
  "Rename level": "Переименовать уровень",
  "Set starting level": "Сделать начальным",
  "On victory": "При победе",
  "End game": "Завершить игру",
  "Starting level: {name}": "Начальный уровень: {name}",
  "Save linked": "Связать и сохранить",
  "Place linked": "Вставить со связью",
  "Publish from selection": "Обновить из выбранного",
  "Linked roots here: {ids}": "Связанные корни здесь: {ids}",
  "Publish source fields to all linked instances. Local changes are kept.": "Обновить все связанные экземпляры с сохранением локальных правок.",
  "Select a linked root of this prefab.": "Выберите связанный корень этого префаба.",
  "Prefab structure changed. Save a new prefab.": "Структура изменилась. Сохраните новый префаб.",
  "Cannot duplicate the player.": "Нельзя скопировать игрока.",
  "A copy can contain at most 128 objects.": "Можно скопировать до 128 объектов за раз.",
  "Project revision changed.": "Проект изменился. Повторите действие.",
  "Saved prefabs": "Префабы проекта",
  "Save selection": "Сохранить объект",
  "Place prefab": "Вставить префаб",
  "Game menu": "Меню игры",
  "Game title": "Название игры",
  "Enable start menu": "Показывать меню",
  "Apply menu": "Сохранить меню",
  "Level music": "Музыка уровня",
  "No music": "Без музыки",
  "Import level music": "Импорт музыки уровня",
  "Preview sound": "Послушать",
  "Choose a prefab": "Выберите префаб",
  "Choose WAV": "Выбрать WAV",
  Saved: "Сохранено",
  "Stop sound": "Остановить звук",
  "Name the level or prefab first.":
    "Сначала введите название уровня или префаба.",
});
let panel: HTMLDetailsElement,
  active: any,
  selected: number,
  sig = "",
  lastLevel = "",
  lang = 0;
let audio: HTMLAudioElement | null = null,
  seq = 0,
  audioKey = "",
  manual = false;
onLanguageChange(() => {
  lang++;
  sig = "";
});
function halt() {
  ++seq;
  audio?.pause();
  audio = null;
  audioKey = "";
  manual = false;
}
function message(s: string) {
  panel.querySelector("output")!.textContent = s;
}
async function sound(id: string, manualPlay: boolean) {
  halt();
  if (!id) return;
  audioKey = id;
  manual = manualPlay;
  const n = seq;
  try {
    const src = await window.call("asset", id);
    if (
      n !== seq ||
      typeof src !== "string" ||
      !src.startsWith("data:audio/wav;base64,")
    )
      return;
    audio = new Audio(src);
    audio.volume = 0.35;
    audio.loop = !manualPlay;
    audio.onended = () => {
      if (n === seq) halt();
    };
    await audio.play();
  } catch {
    if (n === seq && manualPlay)
      message(t("Preview sound") + ": " + t("No music"));
  }
}
function mount() {
  panel = document.createElement("details");
  panel.id = "project-levels";
  panel.innerHTML = `<summary>Project levels</summary><div class="project-controls">
 <label>Active level<select id="pj-level"></select></label><small id="pj-starting"></small>
 <input id="pj-name" maxlength="64" placeholder="New level or prefab name">
 <div><button id="pj-add">Add 3D</button><button id="pj-2d">Add 2D</button><button id="pj-rename">Rename level</button></div>
 <button id="pj-start">Set starting level</button><label>On victory<select id="pj-next"></select></label>
 <label>Saved prefabs<select id="pj-prefab"></select></label><div><button id="pj-save-prefab">Save selection</button><button id="pj-place">Place prefab</button></div>
 <div><button id="pj-link-save">Save linked</button><button id="pj-link-place">Place linked</button></div>
 <small id="pj-links"></small>
 <button id="pj-publish" title="Publish source fields to all linked instances. Local changes are kept.">Publish from selection</button>
 <label>Level music<select id="pj-music"></select></label><div><button id="pj-audio">Choose WAV</button><button id="pj-listen">Preview sound</button></div>
 <button id="pj-usage">Asset usage</button><small id="pj-report" style="white-space:pre-wrap;overflow-wrap:anywhere"></small><button id="pj-more" hidden>More references</button>
 <fieldset><legend>Game menu</legend><input id="pj-title" maxlength="64" placeholder="Game title"><label class="inline"><input id="pj-menu" type="checkbox">Enable start menu</label><button id="pj-menu-save">Apply menu</button></fieldset>
 <output role="status" aria-live="polite"></output></div>`;
  document.getElementById("tree")!.before(panel);
  localizeStatic(panel);
  const val = (id: string) =>
    panel.querySelector<HTMLInputElement>("#" + id)!.value;
  const edit = async (op: string, args: any = {}) => {
    const r = await window.call("project_edit", { op, ...args });
    message(r?.error ? diagnostic(r.error) : t("Saved"));
  };
  const bind = (id: string, fn: () => any, event = "click") =>
    panel.querySelector("#" + id)!.addEventListener(event, () => {
      Promise.resolve()
        .then(fn)
        .catch((e) => message(diagnostic(e)));
    });
  const report=panel.querySelector<HTMLElement>("#pj-report")!,more=panel.querySelector<HTMLButtonElement>("#pj-more")!;
  let offset=0,request=0;
  async function usage(start:number){
    const seq=++request,revision=active.revision;
    const r=await window.call("project_graph",{revision,dependencies:{offset:start,limit:6}});
    if(seq!==request||revision!==active.revision)return;
    if(r.error)return message(diagnostic(r.error));
    const d=r.dependencies;
    report.textContent=t("Library / export / references")+" "+[d.library,d.exported,d.total].join(" / ")+"\n"+d.references.map(x=>{
      const scope=(x.level?active.campaign.levels:active.campaign.prefabs).find(l=>l.id===(x.level??x.prefab));
      return (scope?.name??x.level??x.prefab)+(x.object?" #"+x.object:"")+" · "+x.field+" → "+(active.assets.find(a=>a.id===x.id)?.name??x.id);
    }).join("\n");
    more.hidden=d.nextOffset===null;offset=d.nextOffset;
  }
  bind("pj-usage",()=>usage(0));bind("pj-more",()=>usage(offset));
  const named = (op: string, extra: any) => {
    const name = val("pj-name").trim();
    if (!name) return message(t("Name the level or prefab first."));
    return edit(op, { ...extra, name });
  };
  bind(
    "pj-level",
    () => edit("switchScene", { id: val("pj-level") }),
    "change",
  );
  bind("pj-add", () => named("addScene", { mode: "3d" }));
  bind("pj-2d", () => named("addScene", { mode: "2d" }));
  bind("pj-rename", () =>
    named("renameScene", { id: active.campaign.current }),
  );
  bind("pj-start", () => edit("startScene", { id: active.campaign.current }));
  bind(
    "pj-next",
    () =>
      edit("linkWin", {
        id: active.campaign.current,
        to: val("pj-next") || null,
      }),
    "change",
  );
  bind("pj-save-prefab", () => named("prefabSave", { entityId: selected }));
  bind("pj-place", () => edit("prefabPlace", { id: val("pj-prefab") }));
  const transact = async (action:any) => {
    const r=await window.call("projectLocal",{revision:active.revision,action:{level:active.campaign.current,...action}});
    message(r?.status==="committed" ? t("Saved") : diagnostic(r?.error ?? r?.status));
  };
  bind("pj-link-save",()=>{
    const name=val("pj-name").trim();
    if(!name)return message(t("Name the level or prefab first."));
    return transact({op:"savePrefab",name,entityId:selected,linked:true,as:"$source"});
  });
  bind("pj-link-place",()=>transact({op:"placePrefab",prefab:val("pj-prefab"),linked:true}));
  bind("pj-publish",()=>transact({op:"updatePrefab",prefab:val("pj-prefab"),entityId:selected}));
  bind("pj-prefab",()=>syncLinks(),"change");
  bind("pj-menu-save", () =>
    edit("menu", {
      enabled: panel.querySelector<HTMLInputElement>("#pj-menu")!.checked,
      title: val("pj-title"),
    }),
  );
  bind(
    "pj-music",
    () =>
      edit("music", {
        id: active.campaign.current,
        asset: val("pj-music") || null,
      }),
    "change",
  );
  bind("pj-audio", async () => {
    const r = await window.call("importAudio");
    if (r?.error) message(diagnostic(r.error));
    else if (r?.ok) message(t("Saved"));
  });
  bind("pj-listen", () => (manual ? halt() : sound(val("pj-music"), true)));
}
function options(id: string, items: any[], value: string, empty?: string) {
  const sel = panel.querySelector<HTMLSelectElement>("#" + id)!;
  sel.replaceChildren(
    ...(empty ? [new Option(t(empty), "")] : []),
    ...items.map((x) => new Option(x.name, x.id)),
  );
  sel.value = value;
  if (sel.selectedIndex < 0 && sel.options.length) sel.selectedIndex = 0;
}
function syncLinks(){
  const prefab=active.campaign.prefabs.find(p=>p.id===panel.querySelector<HTMLSelectElement>("#pj-prefab")!.value);
  const roots=prefab?.roots ?? [];
  panel.querySelector("#pj-links")!.textContent=prefab ? t("Linked roots here: {ids}",{ids:roots.map(id=>"#"+id).join(", ")||"—"}) : "";
  panel.querySelector<HTMLButtonElement>("#pj-link-save")!.disabled=active.playing || !selected;
  panel.querySelector<HTMLButtonElement>("#pj-link-place")!.disabled=active.playing || !prefab;
  panel.querySelector<HTMLButtonElement>("#pj-publish")!.disabled=active.playing || !roots.includes(selected);
}
export function syncProjectPanel(state: any, entity: number) {
  if (!state.campaign || !document.getElementById("tree")) return;
  if (!panel) mount();
  syncGameUI(panel,state);
  syncProjectReview(panel,state.projectReview,state.revision,state.playing);
  if(active?.revision!==state.revision){
    panel.querySelector("#pj-report")!.textContent="";
    panel.querySelector<HTMLElement>("#pj-more")!.hidden=true;
    if(active?.documentGeneration!==state.documentGeneration)halt();
  }
  active = state;
  selected = entity;
  const c = state.campaign,
    id = c.preview || c.current,
    l = c.levels.find((x) => x.id === id);
  if (!l) return;
  if (state.playing) {
    if (l.music && (audioKey !== l.music || manual)) void sound(l.music, false);
    else if (!l.music && audioKey) halt();
  } else if (!manual && audioKey) halt();
  const sounds = state.assets.filter((x) => x.type === "Audio");
  const next = JSON.stringify([
    c,
    state.playing,
    entity,
    sounds.map((x) => x.id),
    lang,
  ]);
  if (next === sig) return;
  sig = next;
  options("pj-level", c.levels, id);
  options("pj-next", c.levels, l.next || "", "End game");
  const pre = panel.querySelector<HTMLSelectElement>("#pj-prefab")!;
  options("pj-prefab", c.prefabs, pre.value || c.prefabs[0]?.id || "");
  options("pj-music", sounds, l.music || "", "No music");
  const title = panel.querySelector<HTMLInputElement>("#pj-title")!;
  if (document.activeElement !== title) title.value = c.title;
  panel.querySelector<HTMLInputElement>("#pj-menu")!.checked = c.menu;
  panel.querySelector("#pj-starting")!.textContent = t(
    "Starting level: {name}",
    { name: c.levels.find((x) => x.id === c.start)?.name || c.start },
  );
  for (const el of panel.querySelectorAll<HTMLInputElement>(
    "button,input,select",
  ))
    el.disabled = state.playing;
  panel.querySelector<HTMLButtonElement>("#pj-place")!.disabled =
    state.playing || !c.prefabs.length;
  panel.querySelector<HTMLButtonElement>("#pj-save-prefab")!.disabled =
    state.playing || !entity;
  panel.querySelector<HTMLButtonElement>("#pj-listen")!.disabled =
    state.playing || !l.music;
  syncLinks();
  if (id !== lastLevel) {
    lastLevel = id;
    message("");
    if (manual) halt();
  }
}
