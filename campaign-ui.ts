import { registerRussian, t } from "./i18n";
registerRussian({
  "Start game": "Начать игру",
  "Continue level": "Продолжить уровень",
  "Return to game": "Вернуться в игру",
  "Pause menu": "Меню паузы",
  "Sound on": "Включить звук",
  "Sound off": "Выключить звук",
  "Progress is saved at the start of each level on this device.":
    "Прогресс сохраняется в начале каждого уровня на этом устройстве.",
  "Local saving is unavailable in this browser.":
    "Локальное сохранение в этом браузере недоступно.",
});
export function createCampaignUI(
  data: any,
  onStart: (id: string) => void,
  onResume: () => void,
) {
  const ids = new Set(data.levels.map((l) => l.id)),
    key = "tersivo.campaign:" + data.id;
  let checkpoint: string | null = null,
    storage = true;
  try {
    const saved = localStorage.getItem(key);
    if (saved && ids.has(saved)) checkpoint = saved;
  } catch {
    storage = false;
  }
  const overlay = document.createElement("section");
  overlay.id = "campaign-menu";
  overlay.setAttribute("aria-label", t("Pause menu"));
  const sheet = document.createElement("div"),
    title = document.createElement("h1"),
    description = document.createElement("p");
  title.textContent =
    data.title === "Tersivo Game" ? t(data.title) : data.title;
  sheet.append(title);
  overlay.append(sheet);
  document.body.append(overlay);
  const button = (parent: Element, txt: string, fn: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = t(txt);
    b.onclick = fn;
    parent.append(b);
    return b;
  };
  const resume = button(sheet, "Return to game", () => {
    hide();
    onResume();
  });
  resume.id = "game-resume";
  const start = button(sheet, "Start game", () => {
    hide();
    onStart(data.start);
  });
  start.id = "game-start";
  const cont = button(sheet, "Continue level", () => {
    if (checkpoint) {
      hide();
      onStart(checkpoint);
    }
  });
  cont.id = "game-continue";
  sheet.append(description);
  const tools = document.createElement("div");
  tools.id = "campaign-tools";
  document.body.append(tools);
  let live = false,
    muted = false,
    audio: HTMLAudioElement | null = null,
    audioId = "",
    generation = 0;
  const pause = button(tools, "Pause menu", () => show(live));
  pause.id = "game-pause";
  const toggle = button(tools, "Sound off", () => {
    muted = !muted;
    paintSound();
    if (muted) audio?.pause();
    else playback();
  });
  toggle.id = "game-audio";
  const paintSound = () => {
    toggle.textContent = t(muted ? "Sound on" : "Sound off");
    toggle.setAttribute("aria-pressed", String(!muted));
  };
  const playback = () => {
    if (!audio || muted || !overlay.hidden) return;
    const own = audio,
      serial = ++generation;
    own.play().catch(() => {
      if (audio === own && serial === generation && !overlay.hidden) return;
      if (audio === own && serial === generation) {
        muted = true;
        paintSound();
      }
    });
  };
  const save = (id: string) => {
    checkpoint = id;
    if (storage)
      try {
        localStorage.setItem(key, id);
      } catch {
        storage = false;
      }
  };
  function show(isLive: boolean) {
    live = isLive;
    overlay.hidden = false;
    resume.hidden = !isLive;
    cont.hidden = !checkpoint || isLive;
    description.textContent = t(
      storage
        ? "Progress is saved at the start of each level on this device."
        : "Local saving is unavailable in this browser.",
    );
    pause.hidden = true;
    ++generation;
    audio?.pause();
    (isLive ? resume : checkpoint ? cont : start).focus();
  }
  function hide() {
    overlay.hidden = true;
    pause.hidden = !data.menu && data.levels.length < 2;
    playback();
  }
  function setLevel(l: any) {
    live = true;
    save(l.id);
    if (audioId !== l.music) {
      ++generation;
      audio?.pause();
      audio = null;
      audioId = l.music;
      const src = data.assets[l.music]?.data;
      if (src && /^data:audio\/wav;base64,/.test(src)) {
        audio = new Audio(src);
        audio.loop = true;
        audio.volume = 0.35;
      }
    }
    toggle.hidden = !audio && !l.rows?.some(o=>o.feedback?.sound && o.feedback.sound!=="none");
    paintSound();
    playback();
  }
  function close() {
    audio?.pause();
    audio = null;
    overlay.remove();
    tools.remove();
  }
  overlay.hidden = true;
  resume.hidden = cont.hidden = toggle.hidden = true;
  pause.hidden = !data.menu && data.levels.length < 2;
  return {
    show,
    hide,
    setLevel,
    close,
    get muted(){return muted;},
    get paused() {
      return !overlay.hidden;
    },
  };
}
