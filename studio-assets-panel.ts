import { guardForm, saveForm, inputTarget, patchSelection } from "./selection-ui";
import { t, localizeStatic, registerRussian, language, liveText, diagnostic } from "./i18n";
import { kitCatalog, materialPresets } from "./studio-catalog";
registerRussian({
  "Animation playback requires an imported model":
    "Для воспроизведения анимации нужна импортированная модель.",
  "Event effects need a root mesh":
    "Для эффектов нужен корневой объект с геометрией.",
  "Field Kit": "Полевой набор",
  "Browse Field Kit": "Открыть полевой набор",
  "Built-in original models · MIT": "Встроенные оригинальные модели · MIT",
  "Objects are embedded in your project and exported offline.":
    "Модели сохраняются в проекте и доступны в экспорте без сети.",
  "Rotating field signal": "Фонарь с вращающимся отражателем",
  "Three-blade wind rotor": "Трёхлопастной ветряк",
  "Wind-animated conifer": "Сосна с анимацией ветра",
  "Reinforced equipment case": "Усиленный полевой кейс",
  "Relay Lantern": "Сигнальный фонарь",
  "Wind Rotor": "Ветряк",
  "Ridge Pine": "Сосна",
  "Field Case": "Полевой кейс",
  "Surface preset": "Пресет материала",
  "Choose preset": "Выбрать пресет",
  Chalk: "Мел",
  Terracotta: "Терракота",
  "Brushed copper": "Шлифованная медь",
  "Sea enamel": "Морская эмаль",
  "Model animation": "Анимация модели",
  "No animation clips": "Нет клипов анимации",
  "Loading clips…": "Загрузка клипов…",
  "Rest pose": "Исходная поза",
  Clip: "Клип",
  "Playback speed": "Скорость",
  "Animation plays in Play mode.": "Анимация видна в режиме игры.",
  "Event effects": "Эффекты события",
  When: "Событие",
  "On collection": "Сбор этого предмета",
  "On level win": "Победа в уровне",
  "On level loss": "Поражение в уровне",
  Particles: "Частицы",
  "Sound cue": "Звуковой эффект",
  Volume: "Громкость",
  None: "Нет",
  Sparks: "Искры",
  Dust: "Пыль",
  Petals: "Лепестки",
  Chime: "Перезвон",
  Thump: "Стук",
  Bell: "Колокол",
  "Apply effects": "Применить эффекты",
  "Remove effects": "Убрать эффекты",
  "Set the Pickup role to use collection effects.":
    "Для эффекта сбора назначьте роль Pickup.",
  "Android project": "Проект Android",
  "Android APK": "APK Android",
  "Android project exports source files. Building an APK here requires Android SDK 35 and JDK 17+; no Gradle download is needed.":
    "Проект Android содержит исходники. Для сборки APK здесь нужны Android SDK 35 и JDK 17+; скачивать Gradle не нужно.",
});
const paths = {
  relay:
    '<path fill="#486069" d="m9 29 6-4h14l6 4-5 4H14z"/><path fill="#cd935b" d="m14 19 6-3h6l6 3-2 8-7 3-8-4z"/><path fill="#83d7c6" d="m19 9 4-2 5 2v10l-5 2-4-3z"/><path fill="#657f82" d="m16 9 7-5 8 5-7 2z"/><path fill="#f3c780" d="m26 13 5 1v6l-5 1z"/>',
  rotor:
    '<path fill="#516772" d="m13 31 8-4 9 3 2 3H12z"/><path stroke="#e4bd8a" stroke-width="3.5" d="M22 30V13"/><g fill="#72aaa4"><path d="m22 13-1-11 4 1 1 9z"/><path d="m24 13 11 5-3 3-9-5z"/><path d="m21 14-8 9-2-4 8-7z"/></g><circle cx="22" cy="13" r="3" fill="#e1a268"/>',
  pine: '<path fill="#9d8163" d="M20 24h4v11h-4z"/><path fill="#446d63" d="M22 10 8 27l14 3 14-4z"/><path fill="#648a77" d="M22 5 11 21l11 3 11-4z"/><path fill="#91ab85" d="m22 1-7 14 7 3 8-3z"/>',
  case: '<path fill="#4a6b71" d="M7 15 24 9l13 5v15l-16 5-14-6z"/><path fill="#6c8c8a" d="m7 15 17-6 13 5-16 6z"/><path fill="#d2a866" d="m11 14 4-1 14 5v13l-3 1V19zM21 10l3-1 13 5-3 1z"/><path fill="none" stroke="#a9bfad" stroke-width="2.5" d="M17 13v-3l7-2 3 2"/>',
};
// Show the same authored illustration for a known Field Kit model inside the project browser.
export function builtinThumbnail(assetId:string) {
  const item=kitCatalog.find(x=>x.id===assetId);
  return item ? thumbnail(item.key) : null;
}
function thumbnail(k) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 44 38");
  s.setAttribute("aria-hidden", "true");
  s.innerHTML = paths[k];
  return s;
}
function showKit(add: (key: string) => Promise<any>) {
  let d = document.getElementById("studioKit") as HTMLDialogElement;
  if (!d) {
    d = document.createElement("dialog");
    d.id = "studioKit";
    document.body.append(d);
  }
  d.replaceChildren();
  const heading = document.createElement("h2");
  heading.textContent = t("Field Kit");
  const subtitle = document.createElement("p");
  subtitle.textContent = t("Built-in original models · MIT");
  const cards = document.createElement("div");
  cards.className = "studio-cards";
  const note = document.createElement("p");
  note.textContent = t(
    "Objects are embedded in your project and exported offline.",
  );
  const closer = document.createElement("button");
  closer.textContent = t("Close");
  closer.onclick = () => d.close();
  d.append(heading, subtitle, cards, note, closer);
  d.setAttribute("aria-label", t("Field Kit"));
  for (const item of kitCatalog) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.asset = item.key;
    const title = document.createElement("strong"),
      sub = document.createElement("small");
    title.textContent = t(item.name);
    sub.textContent = t(item.detail);
    b.append(thumbnail(item.key), title, sub);
    b.onclick = async () => {
      b.disabled = true;
      try {
        const r = await add(item.key);
        if (r?.id) d.close();
        else note.textContent = r?.error || t("Cancelled");
      } finally {
        b.disabled = false;
      }
    };
    cards.append(b);
  }
  d.showModal();
}
export function addKitButton(
  library: HTMLElement,
  playing: boolean,
  add: (key: string) => Promise<any>,
) {
  const b = document.createElement("button");
  b.id = "studioKitOpen";
  const txt = document.createElement("span");
  txt.textContent = t("Field Kit");
  b.title = t("Browse Field Kit");
  b.append(thumbnail("rotor"), txt);
  b.disabled = playing;
  b.onclick = () => showKit(add);
  library.append(b);
}
const $ = (id: string) => document.getElementById(id) as any;
let signature = "";
let current,
  active = false;
function mount() {
  const preset = document.createElement("label");
  preset.id = "studioSurface";
  preset.innerHTML =
    '<span>Surface preset</span><select id="studioPreset"><option value="">Choose preset</option></select>';
  for (const p of materialPresets)
    preset.querySelector("select").append(new Option(p.name, p.name));
  $("materials").prepend(preset);
  localizeStatic(preset);
  const el = document.createElement("div");
  el.id = "studioInspector";
  el.innerHTML =
    '<details id="studioAnimation"><summary>Model animation</summary><p id="studioHint"></p><label>Clip<select id="studioClip"></select></label><label>Playback speed<input id="studioSpeed" type="number" min=".1" max="4" step=".1" value="1"></label></details><details id="studioEvents"><summary>Event effects</summary><form><label>When<select id="studioWhen"><option value="collect">On collection</option><option value="win">On level win</option><option value="lose">On level loss</option></select></label><label>Particles<select id="studioParticles"><option value="none">None</option><option value="sparks">Sparks</option><option value="dust">Dust</option><option value="petals">Petals</option></select></label><label>Sound cue<select id="studioSound"><option value="none">None</option><option value="chime">Chime</option><option value="thump">Thump</option><option value="bell">Bell</option></select></label><label>Volume<input type="range" min="0" max="1" step=".05" id="studioVolume"></label><p id="studioEventHint"></p><button type="submit" id="studioApply">Apply effects</button> <button type="button" id="studioClear">Remove effects</button><output role="status"></output></form></details>';
  $("extra").append(el);
  localizeStatic(el);
  function report(target, result) {
    if(target && current?.id===target.objectId && result?.error && $("selectionError"))
      liveText($("selectionError"),()=>diagnostic(result.error));
  }
  async function setField(input, patch) {
    const target=inputTarget(input);
    if(!target || target.objectId!==current?.id)return;
    try{ report(target,await patchSelection(target,patch)); }
    catch(e){report(target,{error:e});}
  }
  $("studioPreset").onchange = () => {
    const p = materialPresets.find((p) => p.name === $("studioPreset").value);
    if (p && current && !active) {
      const { name, ...fields } = p;
      void setField($("studioPreset"),fields);
      $("studioPreset").value = "";
    }
  };
  const selectClip = (e) => {
    const speed = $("studioSpeed").valueAsNumber;
    if (current && !active && speed >= 0.1 && speed <= 4)
      void setField(e.currentTarget, {
        animation: { clip: Number($("studioClip").value), speed },
      });
  };
  $("studioClip").onchange = $("studioSpeed").onchange = selectClip;
  function eventHint() {
    const blocked =
      $("studioWhen").value === "collect" && current?.role !== "Pickup";
    $("studioEventHint").textContent = blocked
      ? t("Set the Pickup role to use collection effects.")
      : "";
    $("studioApply").disabled = active || blocked;
  }
  $("studioWhen").onchange = eventHint;
  const form=$("studioEvents").querySelector("form");
  guardForm(form);
  async function feedback(remove:boolean) {
    if(!current?.feedback || active)return;
    const id=current.id;
    const patch=remove?{feedback:null}:{feedback:{
      event:$("studioWhen").value, particles:$("studioParticles").value,
      sound:$("studioSound").value, volume:Number($("studioVolume").value)
    }};
    try{
      const result=await saveForm(form,id,patch);
      if(current?.id===id)liveText(form.querySelector("output"),()=>result?.error?diagnostic(result.error):t("Saved"));
    } catch(e) { if(current?.id===id)liveText(form.querySelector("output"),()=>diagnostic(e)); }
  }
  form.onsubmit=e=>{e.preventDefault();void feedback(false);};
  $("studioClear").onclick=()=>void feedback(true);
}
export function studioInspector(row, node, playing) {
  if (!$("studioInspector")) mount();
  current = row;
  active = playing;
  const names = node?.userData.clipNames || [],
    next = JSON.stringify([
      language(),
      row?.id,
      row?.kind,
      row?.role,
      row?.parent,
      row?.animation,
      row?.feedback,
      names,
      playing,
      node?.userData.loaded,
    ]);
  if (signature === next) return;
  signature = next;
  $("studioInspector").hidden = !row;
  if (!row) return;
  $("studioSurface").hidden = !!(row.sprite2d || row.tilemap2d);
  $("studioPreset").disabled = playing;
  $("studioAnimation").hidden = row.kind !== "Model" || (!row.animation && !names.length);
  $("studioClip").replaceChildren(
    new Option(t("Rest pose"), "-1"),
    ...names.map((n, i) => new Option(n, String(i))),
  );
  $("studioClip").value = String(
    row.animation?.clip ?? (names.length ? 0 : -1),
  );
  $("studioSpeed").value = row.animation?.speed ?? 1;
  $("studioClip").disabled = $("studioSpeed").disabled =
    playing || !names.length;
  $("studioHint").textContent = t(
    names.length
      ? "Animation plays in Play mode."
      : node?.userData.loaded
        ? "No animation clips"
        : "Loading clips…",
  );
  const eventPane=$("studioEvents");
  if (row.feedback && (eventPane.hidden || eventPane.dataset.id!==String(row.id))) {
    eventPane.open=true;
    liveText(eventPane.querySelector("output"),()=>"");
  }
  eventPane.dataset.id=String(row.id);
  eventPane.hidden=!row.feedback;
  const f = row.feedback || {
    event: row.role === "Pickup" ? "collect" : "win",
    particles: "sparks",
    sound: "chime",
    volume: 0.45,
  };
  $("studioWhen").value = f.event;
  $("studioParticles").value = f.particles;
  $("studioSound").value = f.sound;
  $("studioVolume").value = f.volume;
  for (const id of [
    "studioWhen",
    "studioParticles",
    "studioSound",
    "studioVolume",
  ])
    $(id).disabled = playing;
  $("studioWhen").onchange();
  $("studioClear").disabled = playing || !row.feedback;
}
