import { diagnostic, onLanguageChange, registerRussian, t } from "./i18n";
import type { RuntimeProfiler } from "./runtime-profiler";
import "./profiler-panel.css";

registerRussian({
  Profiler: "Профилировщик",
  "Record Play": "Начать запись",
  "Finish recording": "Завершить запись",
  "Send report to chat": "Передать отчёт в чат",
  "No recording. Start Play, then record a sample.":
    "Пока нет записи. Запустите игру и начните запись.",
  "Start Play before recording.": "Сначала запустите игру.",
  "Recording local Play": "Идёт запись игры на этом компьютере",
  "Recorded Play": "Запись завершена",
  "Viewport FPS": "FPS окна игры",
  "Frame p95": "Кадр, p95",
  "Physics / step": "Физика за такт",
  "Scripts / step": "Скрипты за такт",
  "Main process RSS": "Память основного процесса (RSS)",
  "System RAM free / total": "ОЗУ системы: свободно / всего",
  "Main JS heap": "JS-куча основного процесса",
  "Latest {frames} frame intervals · {steps} simulation steps.":
    "Интервалов между кадрами: {frames}; тактов симуляции: {steps}.",
  "Script time by object": "Время скриптов по объектам",
  "Inspect this local Play profile. Explain what the measurements show and suggest one improvement without making changes.":
    "Изучи профиль локального запуска. Объясни замеры и предложи одно улучшение, не внося изменений.",
  "Insert report into the message field without sending it.":
    "Вставить отчёт в поле сообщения, не отправляя его.",
  "No samples": "Нет замеров",
  ms: "мс",
  MiB: "МиБ",
});
type Report = ReturnType<RuntimeProfiler["read"]>;
let captureId = 0,
  previous: number | null = null,
  intervals: number[] = [],
  timer = 0,
  busy = false;
let report: Report = { version: 1, phase: "off" },
  visible = false,
  controlsBusy = false;
const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const api = (op: string, a?: any) => (window as any).call(op, a);
export function profilerViewportFrame(stamp: number) {
  if (!captureId) return;
  if (previous !== null && stamp > previous) {
    // Limit memory even if the main event loop or IPC stalls.
    if (intervals.length === 180) intervals.shift();
    intervals.push(stamp - previous);
  }
  previous = stamp;
}
function resetTiming() {
  previous = null;
  intervals = [];
}
export function profilerViewportPaused() {
  previous = null;
}
const num = (n: number, d = 1) =>
  n.toLocaleString(document.documentElement.lang || "en", {
    maximumFractionDigits: d,
  });
function present() {
  const view = report.phase === "off" ? null : report;
  $("profilerState").textContent = t(
    !view
      ? "No recording. Start Play, then record a sample."
      : view.phase === "recording"
        ? "Recording local Play"
        : "Recorded Play",
  );
  $("profilerRecord").textContent = t(
    captureId ? "Finish recording" : "Record Play",
  );
  $<HTMLButtonElement>("profilerShare").disabled =
    !view || (view.viewport.frames === 0 && view.simulation.steps === 0);
  $("profilerMetrics").hidden = !view;
  if (!view) return;
  const memory = view.editorMainMemory;
  const ms = (x: number | undefined) =>
    x === undefined ? t("No samples") : num(x, 2) + " " + t("ms");
  const mib = (x: number | undefined) =>
    x === undefined ? t("No samples") : num(x / 1048576) + " " + t("MiB");
  const metrics = [
    [
      "Viewport FPS",
      view.viewport.fps === null ? t("No samples") : num(view.viewport.fps),
    ],
    ["Frame p95", ms(view.viewport.frameMs?.p95)],
    ["Physics / step", ms(view.simulation.physicsMs?.mean)],
    ["Scripts / step", ms(view.simulation.scriptsMs?.mean)],
    ["Main process RSS", mib(memory?.rssBytes)],
    ["Main JS heap", mib(memory?.heapUsedBytes)],
    [
      "System RAM free / total",
      view.systemMemory
        ? mib(view.systemMemory.freeBytes) +
          " / " +
          mib(view.systemMemory.totalBytes)
        : t("No samples"),
    ],
  ];
  $("profilerMetrics").replaceChildren(
    ...metrics.map(([label, value]) => {
      const row = document.createElement("div"),
        name = document.createElement("dt"),
        readout = document.createElement("dd");
      name.textContent = t(label);
      readout.textContent = value;
      row.append(name, readout);
      return row;
    }),
  );
  const counts = t(
    "Latest {frames} frame intervals · {steps} simulation steps.",
    { frames: view.viewport.frames, steps: view.simulation.steps },
  );
  const hot = view.simulation.topScripts
    .map((o) => "#" + o.id + ": " + ms(o.totalMs))
    .join(", ");
  $("profilerState").textContent +=
    " · " + counts + (hot ? " " + t("Script time by object") + ": " + hot : "");
}
async function flush(id: number) {
  const copy = intervals;
  intervals = [];
  if (copy.length && id)
    await api("profilerFrames", { captureId: id, intervals: copy });
}
async function refresh() {
  if (busy || controlsBusy) return;
  busy = true;
  try {
    await flush(captureId);
    const r = await api("runtime_profile");
    if (
      !r ||
      r.version !== 1 ||
      !["off", "recording", "stopped"].includes(r.phase)
    )
      return;
    if (controlsBusy) return; // A user click owns the newer state.
    report = r;
    const id = r.phase === "recording" ? r.captureId : 0;
    if (captureId !== id) {
      captureId = id;
      resetTiming();
    }
    if (visible) present();
  } catch (e) {
    if (visible)
      $("profilerState").textContent = diagnostic(
        e instanceof Error ? e.message : e,
      );
  } finally {
    busy = false;
    arm();
  }
}
function arm() {
  clearInterval(timer);
  timer = 0;
  if (visible || captureId) timer = window.setInterval(refresh, 750);
}
export function setupProfiler() {
  document.addEventListener("tersivo:profiler-dock", (e) => {
    visible = !!(e as CustomEvent<boolean>).detail;
    if (visible) {
      present();
      void refresh();
    }
    arm();
  });
  document.addEventListener("visibilitychange", profilerViewportPaused);
  $("stop").addEventListener(
    "click",
    () => {
      if (captureId) void flush(captureId).catch(() => {});
    },
    { capture: true },
  );
  onLanguageChange(() => {
    if (visible) present();
  });
  $("profilerRecord").onclick = async () => {
    if (controlsBusy) return;
    controlsBusy = true;
    try {
      if (captureId) {
        await flush(captureId);
        const r = await api("profilerStop", { captureId });
        if (r?.error) throw Error(r.error);
        captureId = 0;
      } else {
        const r = await api("profilerStart");
        if (r?.error || !r?.captureId)
          throw Error(r?.error || "Start Play before recording.");
        captureId = r.captureId;
      }
      resetTiming();
    } catch (e) {
      $("profilerState").textContent = diagnostic(
        e instanceof Error ? e.message : e,
      );
      return;
    } finally {
      controlsBusy = false;
      arm();
    }
    await refresh();
  };
  $("profilerShare").onclick = async () => {
    // Copy an intentionally numeric (bounded) report to a draft. No immediate
    // API call, invisible system message, filesystem path or scene/script source.
    const r = await api("runtime_profile");
    if (!r?.version || r.phase === "off") return;
    const input = $<HTMLTextAreaElement>("prompt"),
      question = t(
        "Inspect this local Play profile. Explain what the measurements show and suggest one improvement without making changes.",
      );
    const text = question + "\n" + JSON.stringify(r);
    if (input.value.trim()) input.value = input.value.trimEnd() + "\n" + text;
    else input.value = text;
    $("agentDockTab").click();
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  };
}
