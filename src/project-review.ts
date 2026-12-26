import {providerConfig} from "./profile-ui";
import {chatRef,reloadChat} from "./chat-ui";
import {
  registerRussian,
  localizeStatic,
  t,
  diagnostic,
  onLanguageChange,
} from "./i18n";
registerRussian({
  "Copy trees in {level}": "Копирование деревьев в {level}",
  "Publish {name} across linked levels": "Обновить {name} на связанных уровнях",
  "Save linked prefab {name}": "Сохранить связанный префаб {name}",
  "Place linked prefab {name}": "Добавить связанный префаб {name}",
  "Redo project plan": "Повторить план проекта",
  "Project agent": "Агент проекта",
  "Describe a change across levels": "Опишите изменение нескольких уровней",
  "Prepare project plan": "Подготовить план проекта",
  "Sends level goals and active object positions to your configured AI provider. Nothing changes before approval.":
    "Цели уровней и позиции объектов сцены отправятся выбранному ИИ-провайдеру. До подтверждения проект не меняется.",
  "Review project changes": "Проверка изменений проекта",
  "Approve these changes": "Применить эти изменения",
  Decline: "Отклонить",
  "Undo last project plan": "Отменить последний план проекта",
  "Planning…": "Готовим план…",
  "Reverted project plan.": "Предыдущая версия проекта восстановлена.",
  "Built-in project planner": "Встроенный агент проекта",
  "External MCP": "Внешний агент MCP",
  "Revision {n}": "Ревизия {n}",
  "Proposed edits": "Предложенные правки",
  "Set game interface ({n} widgets)": "Изменить игровой интерфейс (виджетов: {n})",
  "Fixed test before commit": "Обязательный тест перед применением",
  "No campaign test supplied.": "Тест кампании не задан.",
  "Changes committed.": "Изменения применены.",
  "Declined. Nothing changed.": "Отклонено. Проект не изменён.",
  "Test failed. Nothing changed.": "Тест не пройден. Проект не изменён.",
  "Plan expired or changed. Nothing applied.":
    "План устарел или изменился. Изменения не применены.",
  "Show exact changes": "Показать точные изменения",
  "Add {mode} level: {name}": "Добавить уровень {mode}: {name}",
  "Rename {level} to {name}": "Переименовать {level}: {name}",
  "Start at {level}": "Начинать с {level}",
  "After {level}: {target}": "После {level}: {target}",
  "Set game menu: {title}": "Настроить меню: {title}",
  "Change music: {level}": "Изменить музыку: {level}",
  "Save prefab {name} from {level}": "Сохранить префаб {name} из {level}",
  "Place {name} in {level}": "Разместить {name} в {level}",
  "Create {name} in {level}": "Создать {name} в {level}",
  "Edit {name} in {level}": "Изменить {name} в {level}",
  "Delete {name} from {level}": "Удалить {name} из {level}",
  "No current project transaction to undo":
    "Нет доступного изменения проекта для отмены.",
  "Project revision changed.": "Версия проекта изменилась.",
  "Review or finish the current project plan first.":
    "Сначала проверьте или завершите текущий план.",
  "A project plan is already awaiting review.":
    "Один план уже ожидает подтверждения.",
});
let root: HTMLDetailsElement,
  box: HTMLDivElement,
  sig = "",
  lastId: string | null = null,
  undoRev = 0,
  pending: string | null = null,
  busy = false;
const txt = (id: string) => root.querySelector<HTMLElement>("#" + id)!;
const out = (s: string) => {
  txt("campaign-review-out").textContent = s;
};
function mount(host: HTMLElement) {
  root = document.createElement("details");
  root.id = "campaign-review";
  root.innerHTML = `<summary>Project agent</summary><div class="campaign-review-inner"><p>Sends level goals and active object positions to your configured AI provider. Nothing changes before approval.</p>
 <textarea id="campaign-request" maxlength="2400" rows="2" placeholder="Describe a change across levels"></textarea><button type="button" id="campaign-plan">Prepare project plan</button>
 <div id="campaign-review-box" hidden><h4>Review project changes</h4><small id="campaign-origin"></small><ol id="campaign-summary"></ol>
 <details><summary>Show exact changes</summary><pre id="campaign-edits"></pre></details><div id="campaign-check"></div>
 <button type="button" id="campaign-approve">Approve these changes</button> <button type="button" id="campaign-decline">Decline</button></div>
 <button type="button" id="campaign-rollback" hidden>Undo last project plan</button><button type="button" id="campaign-redo" hidden>Redo project plan</button><output id="campaign-review-out" aria-live="polite"></output></div>`;
  host.after(root);
  localizeStatic(root);
  box = txt("campaign-review-box") as HTMLDivElement;
  const invoke = async (fn: () => Promise<any>) => {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      out(diagnostic(e));
    } finally {
      busy = false;
    }
  };
  const call = async (op: string, a: any) => {
    const r = await (window as any).call(op, a);
    if (r?.error) throw Error(r.error);
    return r;
  };
  txt("campaign-plan").onclick = () =>
    void invoke(async () => {
      const value = (id: string) =>
        (document.getElementById(id) as HTMLInputElement)?.value || "";
      const prompt = value("campaign-request").trim();
      if (!prompt) return out(t("Describe a change across levels"));
      out(t("Planning…"));
      const r = await call("projectAgentPlan", {
        prompt,...chatRef(),
        ...providerConfig(),
      });
      await show(r.id);
      void reloadChat();
    });
  async function decide(approve: boolean) {
    const id = pending;
    if (!id) return;
    const r = await call("projectDecision", { id, approve });
    void reloadChat();
    pending = null;
    box.hidden = true;
    out(
      t(
        r.status === "committed"
          ? "Changes committed."
          : r.status === "declined"
            ? "Declined. Nothing changed."
            : r.status === "test_failed"
              ? "Test failed. Nothing changed."
              : "Plan expired or changed. Nothing applied.",
      ) + (r.report ? "\n" + JSON.stringify(r.report) : ""),
    );
  }
  txt("campaign-approve").onclick = () => void invoke(() => decide(true));
  txt("campaign-decline").onclick = () => void invoke(() => decide(false));
  txt("campaign-rollback").onclick = () =>
    void invoke(async () => {
      await call("projectRollback", { revision: undoRev });
      out(t("Reverted project plan."));
    });
  txt("campaign-redo").onclick=()=>void invoke(async()=>{
    await call("projectRedo",{revision:undoRev});
    out(t("Changes committed."));
  });
  onLanguageChange(() => {
    sig = "";
  });
}
async function show(id: string) {
  const d = await (window as any).call("projectReview");
  if (d.id !== id || d.status !== "awaiting_user") return;
  pending = id;
  root.open = true;
  box.hidden = false;
  txt("campaign-origin").textContent =
    t(d.source) + " · " + t("Revision {n}", { n: d.revision });
  txt("campaign-summary").replaceChildren(
    ...d.changes.map((x) => {
      const li = document.createElement("li"),
        a = x.action;
      const args = {
        level: a.level || "",
        name:
          a.name ||
          a.prefab ||
          a.edit?.name ||
          a.edit?.kind ||
          "#" + a.edit?.id,
        mode: a.mode || "",
        title: a.title ?? String(a.enabled),
        target: a.to || t("End game"),
        n: a.widgets?.length ?? 0,
      };
      li.textContent = t(
        {
          addLevel: "Add {mode} level: {name}",
          renameLevel: "Rename {level} to {name}",
          startLevel: "Start at {level}",
          linkWin: "After {level}: {target}",
          menu: "Set game menu: {title}",
          setGameUI: "Set game interface ({n} widgets)",
          music: "Change music: {level}",
          copyObjects:"Copy trees in {level}",
          updatePrefab:"Publish {name} across linked levels",
          savePrefab: a.linked ? "Save linked prefab {name}" : "Save prefab {name} from {level}",
          placePrefab: a.linked ? "Place linked prefab {name}" : "Place {name} in {level}",
          editObject: {
            create: "Create {name} in {level}",
            set: "Edit {name} in {level}",
            delete: "Delete {name} from {level}",
          }[a.edit?.op],
        }[a.op] || a.op,
        args,
      );
      return li;
    }),
  );
  txt("campaign-edits").textContent = JSON.stringify(d.changes, null, 2);
  txt("campaign-check").textContent = d.test
    ? t("Fixed test before commit") + ": " + JSON.stringify(d.test)
    : t("No campaign test supplied.");
  out("");
}
export function syncProjectReview(
  host: HTMLElement,
  s: any,
  revision: number,
  playing: boolean,
) {
  if (!s) return;
  if (!root) mount(host);
  const k = JSON.stringify([s, revision, playing]);
  if (k === sig) return;
  sig = k;
  undoRev = revision;
  (txt("campaign-plan") as HTMLButtonElement).disabled =
    playing || !!s.pendingId;
  txt("campaign-redo").hidden = !s.canRedo || playing || !!s.pendingId;
  txt("campaign-rollback").hidden = !s.canUndo || playing || !!s.pendingId;
  if (s.pendingId) {
    if (lastId !== s.pendingId || pending !== s.pendingId) {
      lastId = s.pendingId;
      void show(s.pendingId).catch((e) => out(diagnostic(e)));
    }
  } else {
    lastId = pending = null;
    box.hidden = true;
  }
}
