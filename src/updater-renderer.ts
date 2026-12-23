import { language, onLanguageChange, registerRussian, t } from "./i18n";
registerRussian({
  "Update and restart": "Обновить и перезапустить",
  "Install later": "Установить позже",
  "Restart follows when ready.": "После загрузки редактор перезапустится.",
  "Check for updates": "Проверить обновления",
  "Check again": "Проверить ещё раз",
  "Download update": "Скачать обновление",
  "Restart and install": "Перезапустить и установить",
  "Open release": "Открыть релиз",
  "Installed: {version}": "Установлена версия {version}",
  "Checking for updates…": "Проверяем обновления…",
  "You have the latest version ({version}).":
    "Установлена последняя версия ({version}).",
  "Tersivo {version} is available.": "Доступна Tersivo {version}.",
  "Tersivo {version} is available. Download the Linux build from GitHub.":
    "Доступна Tersivo {version}. Скачайте сборку для Linux с GitHub.",
  "Downloading {version}: {percent}%": "Загрузка {version}: {percent}%",
  "Update {version} is ready.": "Обновление {version} готово.",
  "Save your project before installing.": "Перед установкой сохраните проект.",
  "Stop playback before installing.": "Перед установкой остановите игру.",
  "Restarting Tersivo…": "Перезапускаем Tersivo…",
  "Update failed. Check your connection and try again.":
    "Не удалось обновить приложение. Проверьте подключение и повторите попытку.",
  "Updates are available in installed builds.":
    "Обновления доступны в установленной версии.",
  "Could not open the release in your browser.":
    "Не удалось открыть релиз в браузере.",
});
let last: any,
  lastDirty = false,
  lastPlaying = false,
  signature = "",
  localReason = "";
let panelStatus: HTMLElement, panelAction: HTMLButtonElement;
const el = (id: string) => document.getElementById(id);
function render() {
  const s = last,
    check = el("updateCheck") as HTMLButtonElement,
    bar = el("updateBar"),
    status = el("updateStatus"),
    button = el("updateAction") as HTMLButtonElement,
    progress = el("updateProgress") as HTMLProgressElement;
  if (!s || !check || !bar || !status || !button || !progress) return;
  const sig = [
    language(),
    s.phase,
    s.mode,
    s.version,
    s.current,
    s.percent,
    s.restartOnReady,
    s.manual,
    lastDirty,
    lastPlaying,
    localReason,
  ].join("/");
  if (sig === signature) return;
  signature = sig;
  if (!panelStatus) {
    panelStatus = document.createElement("p");
    panelStatus.setAttribute("role", "status");
    panelAction = document.createElement("button");
    panelAction.type = "button";
    check.after(panelStatus, panelAction);
    check.onclick = () => void click("check");
  }
  let msg = t("Installed: {version}", { version: s.current }),
    label = "",
    action = "",
    block = false;
  const v = { version: s.version };
  switch (s.phase) {
    case "disabled":
      msg = t("Updates are available in installed builds.");
      break;
    case "checking":
      msg = t("Checking for updates…");
      break;
    case "current":
      msg = t("You have the latest version ({version}).", {
        version: s.current,
      });
      break;
    case "available":
      if (s.mode === "manual") {
        msg = t(
          "Tersivo {version} is available. Download the Linux build from GitHub.",
          v,
        );
        label = t("Open release");
        action = "open";
      } else {
        msg = t("Tersivo {version} is available.", v);
        const canRestart = !lastDirty && !lastPlaying;
        label = t(canRestart ? "Update and restart" : "Download update");
        action = canRestart ? "update" : "download";
      }
      break;
    case "downloading":
      msg = t("Downloading {version}: {percent}%", {
        ...v,
        percent: s.percent,
      });
      if (s.restartOnReady) {
        msg += " " + t("Restart follows when ready.");
        label = t("Install later");
        action = "defer";
      }
      break;
    case "ready":
      msg = t("Update {version} is ready.", v);
      label = t("Restart and install");
      action = "install";
      if (lastDirty || lastPlaying) {
        block = true;
        msg +=
          " " +
          t(
            lastDirty
              ? "Save your project before installing."
              : "Stop playback before installing.",
          );
      }
      break;
    case "installing":
      msg = t("Restarting Tersivo…");
      break;
    case "error":
      msg = t("Update failed. Check your connection and try again.");
      if (s.mode === "manual") {
        label = t("Open release");
        action = "open";
      } else {
        label = t("Check again");
        action = "check";
      }
      break;
  }
  if (localReason === "browser")
    msg = t("Could not open the release in your browser.");
  else if (localReason === "failed")
    msg = t("Update failed. Check your connection and try again.");
  status.textContent = panelStatus.textContent = msg;
  bar.hidden =
    !["available", "downloading", "ready", "installing"].includes(s.phase) &&
    !(s.phase === "error" && s.manual);
  progress.hidden = s.phase !== "downloading";
  if (!progress.hidden) progress.value = s.percent;
  check.textContent = t("Check for updates");
  check.disabled = [
    "checking",
    "disabled",
    "downloading",
    "ready",
    "installing",
  ].includes(s.phase);
  for (const b of [panelAction, button]) {
    b.hidden = !action;
    b.disabled = block || !action;
    b.textContent = label;
    b.onclick = action ? () => void click(action) : null;
  }
}
// Text in an open script or form may not be dirty in the main process yet.
// An edit after consent cancels the queued restart, without cancelling the download.
let watchDraft = false;
document.addEventListener(
  "input",
  () => {
    if (watchDraft) {
      watchDraft = false;
      void click("defer");
    }
  },
  true,
);
async function click(action: string) {
  if (action === "update") watchDraft = true;
  if (action === "defer") watchDraft = false;
  localReason = "";
  try {
    const result = await (window as any).call("updater", action);
    if (result?.phase) {
      last = result;
      localReason = result.reason || "";
    } else localReason = "failed";
  } catch {
    localReason = "failed";
  }
  if (action === "update") watchDraft = false;
  signature = "";
  render();
}
onLanguageChange(() => render());
export function renderUpdater(s: any, dirty: boolean, playing: boolean) {
  if (!s) return;
  last = s;
  lastDirty = dirty;
  lastPlaying = playing;
  render();
}
