import {beginChatTurn,setRunLock,reloadChat} from "./chat-ui";
import { diagnostic, onLanguageChange, registerRussian, t } from "./i18n";
import "./agent-run.css";

registerRussian({
  "The draft checked HP, but neither scene has RPG health. Review its removal; reject if health is required.":"В исходном тесте проверялось здоровье, но ни в одной сцене нет механики здоровья RPG. Если здоровье требуется, отклоните вариант без этой проверки.",
  "The draft checked a flag without a producer in either scene. Review its removal; reject if that flag is required.":"Исходный тест требовал флаг, который не выставляется ни в одной сцене. Если этот флаг нужен, отклоните вариант без него.",
  "Moved the frozen terminal result from an unreachable idle checkpoint to the final assertion. Input and duration are unchanged.":"Проверка того же исхода перенесена из недостижимого шага после конца игры в итоговые условия. Клавиши и длительность не изменены.",
  "Added independent acceptance paths for explicitly requested outcomes; each starts at spawn.":"Для запрошенных исходов предложены независимые проверки. Каждая начинается с точки появления игрока.",
  "Review the corrected finish position. The original route and assertions are unchanged.":"Проверьте новое положение финиша. Исходный маршрут и условия проверки сохранены.",
  "Edit {n}: new trigger body changed from Static to Off. Review collision behavior.":"Действие {n}: физика нового триггера изменена со Static на Off. Проверьте столкновения.",
  "Edit {n}: finish moved from {from} to {to}.":"Действие {n}: финиш перемещён из {from} в {to}.",
  "Edit {n}: moved from {from} to {to}.":"Действие {n}: перемещено из {from} в {to}.",
  "Fetched a bounded read-only scene observation.":"Прочитана дополнительная часть описания сцены. Изменений нет.",
  "Read-only context query limit reached. Nothing was committed.":"Достигнут лимит запросов описания сцены. Изменения не применены.",
  "Repeated context query without a scene change. No further request was sent.":"Модель повторно запросила те же сведения о сцене. Новый запрос не отправлен.",
  "A required route checkpoint failed before Review. No changes were committed.":"Предварительная проверка обязательной точки маршрута не прошла. Изменения не применены.",
  "The original checkpoint order could not be verified. No changes were committed.":"Не удалось подтвердить исходный порядок контрольных точек. Изменения не применены.",
  "Review the measured trigger positions. All original scenarios passed on a scratch scene.":"Проверьте измеренные положения триггеров. Все исходные сценарии прошли на временной сцене.",
  "Return one field patch per listed slot with a valid value, or remove:true only for a removable slot.":"Верните по одной точечной правке на указанное поле; удалять можно только необязательное поле с remove:true.",
  "Preflight checks: {passed}/{total}":"Предварительные проверки: {passed}/{total}",
  "Scene lookups: {count}/{max}":"Запросы описания сцены: {count}/{max}",
  "Within the approved scope: up to {work} further plan/repair requests and {reads} read-only lookups ({total} model requests at most).":"В разрешённых пределах осталось до {work} запросов плана или исправления и до {reads} запросов описания сцены. Всего не более {total} запросов к модели.",
  "The proposed test correction did not pass. No changes were committed.":"Предложенный вариант теста не прошёл. Изменения не применены.",
  "Made a static position observation explicitly idle.":"Для проверки положения явно добавлено ожидание без нажатий.",
  "Suggested observing the edited object rather than a nonexistent player. Verify the target.":"Предложена проверка изменённого объекта вместо отсутствующего игрока. Проверьте цель.",
  "Suggested a contact-input test instead of the failed waypoint. This no longer asserts arrival at that waypoint. Verify this change.":"Предложена проверка контакта вместо недостигнутой точки маршрута. Прибытие именно в эту точку больше не проверяется. Подтвердите изменение.",
  "Review the proposed test correction. The original test is shown alongside it.":"Проверьте предложенное исправление теста. Рядом приведён исходный тест.",
  "Original test":"Исходный тест",
  "Proposed test":"Предложенный тест",
  "The model repeated the rejected proposal. No further request was sent.":"Модель повторила отклонённый план. Дополнительный запрос не отправлен.",
  "The repair did not change the scene. Choose a different edit within the approved scope.":"Исправление не изменило сцену. Попробуй другую правку в разрешённых пределах.",
  "The checks passed, but the proposed edits did not change the scene. Nothing was committed.":"Проверки прошли, но предложенные действия не изменили сцену. Изменения не применены.",
  "The final result contradicts a terminal checkpoint. Use separate playtests.":"Итог противоречит контрольной точке завершения игры. Раздели сценарии.",
  "A required step follows a terminal checkpoint. Use separate playtests.":"После завершения игры остался шаг. Раздели сценарии.",
  "The expected ending occurred before the waypoint. The path check failed. Use movement keys for a contact goal or specify a reachable waypoint.":"Игра завершилась с ожидаемым исходом до достижения точки. Маршрут не пройден. Для контакта используй клавиши движения или укажи достижимую точку.",
  "Change only route keys and frames within the original duration.": "Можно изменить только клавиши и число кадров в пределах исходной длительности.",
  "Corrected route still fails.": "Исправленный маршрут не прошёл проверку.",
  "Repair would finish before role contact.": "Исправление завершило бы игру до контакта с объектом.",
  "Route failed. Return the same actions and expectation with corrected keys within maxFrames.": "Маршрут не прошёл проверку. Сохрани действия и цель, исправь клавиши в пределах лимита кадров.",
  "Review the corrected movement plan and its fixed tests before applying.": "Проверь исправленный план движения и исходные тесты перед применением.",
  "Provider did not finish the plan response. Output or context budget exhausted. Shorten the task or disable thinking.": "Исчерпан лимит ответа или контекста. Сократи задачу или отключи рассуждение.",
  "Review the corrected proposal before applying.": "Проверь исправленный план перед применением.",
  "Return only the requested correction; do not change the retained part of the plan.": "Исправь только запрошенную часть плана, не меняя сохранённую.",
  "Review all independent scenarios before applying.": "Проверь все независимые сценарии перед применением.",
  "Independent scenario passed.": "Независимый сценарий пройден.",
  "Independent scenarios: {count}": "Независимых сценариев: {count}",
  "Scenario {index}/{total}: {label} — {status}": "Сценарий {index}/{total}: {label} — {status}",
  "Not tested": "Не проверен",
  "Passed": "Пройден",
  "Failed": "Не пройден",
  "Each scenario starts from the same initial candidate scene. Every scenario must pass.": "Каждый сценарий начинается из одной исходной тестовой сцены. Все сценарии должны пройти проверку.",
  "Keep all independent scenarios in the corrected proposal.": "Сохрани все независимые сценарии в исправленном плане.",
  "Keep fixed tests and checkpoint positions unchanged.": "Сохрани исходные тесты и порядок контрольных точек.",
  "Movement needs a Player. Include the requested role edit in the full proposal for Review.": "Для движения нужен игрок. Включи смену роли в полный план для проверки.",
  "Review: {count} edits · {frames} test frames":
    "План: {count} действий · тест на {frames} кадров",
  "Must win": "Нужна победа",
  "Must lose": "Нужно поражение",
  "Must remain running": "Игра не должна завершиться",
  "Score ≥ {min}": "Очки ≥ {min}",
  "Flag: {flag}": "Флаг: {flag}",
  "Allow sandboxed scripts for this run":"Разрешить игровые скрипты на этот запуск",
  "Review generated code before running it in the game sandbox":"Проверьте код перед запуском в игровой песочнице",
  "Enable sandboxed scripts for this run before requesting code.":"Прежде чем просить код, разрешите игровые скрипты на этот запуск.",
  "Simulation did not complete. Inspect the classified diagnostic.":"Симуляция прервана. Подробности в отчёте проверки.",
  "Script changes require review even with Auto. Repairs may rewrite only the proposed script slots.":"Изменения скриптов требуют подтверждения даже в Авто. Исправления могут менять код только в предложенных объектах.",
  "Stages: {count}": "Этапы: {count}",
  "Stage {index}/{total}: {label}": "Этап {index}/{total}: {label}",
  "Rechecking all checkpoints and final acceptance": "Повторная проверка всех этапов и итоговых условий",
  "Stage passed structural validation on the disposable scene.": "Проверка структуры этапа пройдена на временной сцене.",
  "Running an approved checkpoint test.": "Запущена подтверждённая проверка этапа.",
  "Checkpoint test passed.": "Проверка этапа пройдена.",
  "Final acceptance test passed.": "Итоговая проверка пройдена.",
  "The proposal failed validation. Requesting a corrected proposal.": "План не прошёл проверку. Запрошено исправление.",
  "The response was invalid. Requesting a corrected proposal.": "Ответ некорректен. Запрошен исправленный план.",
  "Expanded edits exceed the run action budget.": "После развёртывания превышен лимит действий.",
  "The combined checkpoint and final tests exceed 240 frames.": "Сумма кадров всех проверок превышает 240.",
  "Provider returned invalid response JSON.": "Ответ провайдера содержит некорректный JSON.",
  "Up to {count} more model requests are allowed within the reviewed scope.": "Разрешено ещё до {count} запросов к модели в указанных пределах.",
  "Attempted edits": "Выполненные попытки",
  "Up to two more model requests are allowed within the reviewed scope.":
    "Разрешено до двух дополнительных запросов к модели в указанных пределах.",
  "Requesting a scoped plan from the selected provider.":
    "Запрос плана у выбранной модели.",
  "Review exact edits, test and permitted repairs.":
    "Проверьте изменения, условия теста и разрешённые исправления.",
  "User approved these edits, fixed test and bounded repairs.":
    "Пользователь подтвердил изменения, фиксированный тест и допустимые исправления.",
  "Applying proposed edits on a disposable scene.":
    "Изменения применяются к временной копии сцены.",
  "Running the original approved inputs and assertions.":
    "Проверяются исходные подтверждённые действия и условия.",
  "One or more approved playtest assertions failed.":
    "Одно или несколько условий проверки не выполнены.",
  "Approved playtest passed; changes committed in one undo step.":
    "Проверка пройдена. Изменения применены, доступна отмена в один шаг.",
  "Stopped. No live changes were committed.":
    "Остановлено. В рабочую сцену изменения не внесены.",
  "The scene changed. Nothing was committed.":
    "Сцена изменилась. План не применён.",
  "Finish or stop the active run first.":
    "Сначала завершите или остановите текущую задачу.",
  "Choose a provider and enter a task of at most 2400 characters.":
    "Выберите провайдера и введите задачу не длиннее 2400 символов.",
  "No matching plan awaiting review.":
    "Нет соответствующего плана для утверждения.",
  "No matching active run.": "Нет соответствующей запущенной задачи.",
  "Provider returned invalid plan JSON.":
    "Модель вернула некорректный JSON плана.",
  "Auto · build and test": "Авто · изменить и проверить",
  "Describe an edit and how to verify it":
    "Опишите изменение и критерий проверки",
  "Shares prompt + scene metadata": "Запрос и описание сцены",
  "Create a plan": "Подготовьте план",
  "Describe a change and a result you can test. You review the plan before any edits.":
    "Опишите изменение и проверяемый результат. До начала работы вы увидите план.",
  "Preparing a plan": "Готовится план",
  "Review required": "Нужно подтверждение",
  "Editing the test copy": "Редактируется тестовая копия",
  "Running acceptance checks": "Выполняются проверки",
  "Requesting a repair": "Запрошено исправление",
  "Run complete": "Работа завершена",
  "Run failed": "Не удалось выполнить",
  "Run stopped": "Работа остановлена",
  "Sending request": "Отправка запроса",
  "Requesting stop": "Отправка остановки",
  "Awaiting confirmation": "Ожидание подтверждения",
  "Status unavailable": "Статус недоступен",
  "Stop run": "Остановить",
  "Approve run": "Разрешить",
  "Proposed edits": "Изменения",
  "Acceptance test": "Условия проверки",
  "Repair permissions": "Разрешённые исправления",
  "Run history": "Журнал шагов",
  "Test report": "Отчёт проверки",
  "Refresh status": "Обновить статус",
  "Approved changes are made on a copy. The live scene changes only if the agreed checks pass; one Undo restores it.":
    "Изменения выполняются на копии. Рабочая сцена изменится только после успешных проверок. Достаточно одной отмены.",
  "Lead limits: {calls} calls, {actions} edits, {tokens} output tokens. Teammate calls are additional.":
    "Лимиты ведущей модели: {calls} запросов, {actions} действий, {tokens} выходных токенов. Запросы к участникам учитываются отдельно.",
  "Lead calls: {calls}/{max} · Edits: {edits}/{cap}":
    "Запросы ведущей модели: {calls}/{max} · Действия: {edits}/{cap}",
  "Lead tokens: {input} in / {output} out ({reports}/{calls} calls)":
    "Токены ведущей модели: {input} вход / {output} выход (данные для {reports} из {calls} запросов)",
  "Lead provider has not reported token usage.":
    "Ведущая модель не сообщила расход токенов.",
  "Committed to the scene.": "Изменения применены к сцене.",
  "Live scene unchanged.": "Рабочая сцена не изменена.",
  "Local endpoint": "Локальный сервер",
  "API endpoint": "API-сервер",
  "Run status not available. Try refreshing.":
    "Статус недоступен. Попробуйте обновить.",
  "Waiting for run status": "Получение статуса",
  "Starting approved run": "Запуск после подтверждения",
});
const phases: Record<string, string> = {
  idle: "Create a plan",
  planning: "Preparing a plan",
  review: "Review required",
  applying: "Editing the test copy",
  testing: "Running acceptance checks",
  repairing: "Requesting a repair",
  done: "Run complete",
  failed: "Run failed",
  stopped: "Run stopped",
};
const active = new Set(["planning", "applying", "testing", "repairing"]);
const finished = new Set(["done", "failed", "stopped"]);
const get = (id: string) => document.getElementById(id) as any;
function write(id: string, text: string) {
  const el = get(id);
  if (el.textContent !== text) el.textContent = text;
}
// A single CSS glyph. The classic ask endpoint has no substages: indicate only
// the actual in-flight call, never emit imagined thoughts or a fake tool feed.
export function setClassicActivity(busy: boolean) {
  get("workingLabel").hidden=!busy;get("classicStop").hidden=!busy;
  if (busy) get("agent").dataset.classicRunning = "true";
  else delete get("agent").dataset.classicRunning;
}
export function setupRunUI(config: () => Record<string, unknown>) {
  let snap: any = null,
    busy = "",
    notice = "",
    timer: ReturnType<typeof setTimeout> | undefined,
    gen = 0,
    reading = false,
    sig = "",
    esig = "";
  const enabled = () => get("task").value === "auto";
  const stopTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const j = (v: any) => JSON.stringify(v ?? {}, null, 2);
  function draw() {
    const on = enabled(),
      phase = snap?.phase || "idle",
      live = active.has(phase),
      review = phase === "review",
      locked = !!busy || live || review;
    get("allowScriptLabel").hidden = !on;
    const panel = get("agent"),
      region = get("agentRun");
    region.hidden = !on;
    if (!on) {
      setRunLock(false);
      delete panel.dataset.runState;
      get("runApprove").hidden = get("runStop").hidden = true;
      return;
    }
    panel.dataset.runState = locked ? "busy" : "ready";
    panel.dataset.runPhase = phase;
    setRunLock(locked);
    get("ask").disabled = !!busy;
    get("task").disabled = locked;
    get("runRefresh").hidden = !notice;
    get("runStop").hidden = !snap?.id || (!live && !review);
    get("runStop").disabled = !!busy;
    get("runApprove").hidden = !review;
    get("runApprove").disabled = !!busy || !!notice;
    const header = notice
      ? "Status unavailable"
      : busy || phases[phase] || "Waiting for run status";
    write("runLabel", t(header));
    get("runStatus").dataset.motion =
      !notice && (live || !!busy) ? "working" : "still";
    const msg =
      notice ||
      snap?.error ||
      snap?.proposal?.message ||
      (!locked && phase === "idle"
        ? t(
            "Describe a change and a result you can test. You review the plan before any edits.",
          )
        : "");
    write(
      "runMessage",
      notice ? diagnostic(notice) : snap?.error ? diagnostic(msg) : msg,
    );
    get("runMessage").hidden = !msg;
    const info = [];
    const { provider, limits, usage } = snap || {};
    if (provider?.model)
      info.push(
        [
          provider.model,
          provider.host,
          t(provider.local ? "Local endpoint" : "API endpoint"),
        ]
          .filter(Boolean)
          .join(" · "),
      );
    if (limits && usage) {
      info.push(
        t("Lead calls: {calls}/{max} · Edits: {edits}/{cap}", {
          calls: usage.calls,
          max: limits.calls,
          edits: snap.actionsUsed ?? 0,
          cap: limits.actions,
        }),
      );
      if (limits.contextQueries !== undefined)
        info.push(t("Scene lookups: {count}/{max}",{count:snap.contextQueriesUsed??0,max:limits.contextQueries}));
      if (usage.reportedCalls)
        info.push(
          t(
            "Lead tokens: {input} in / {output} out ({reports}/{calls} calls)",
            {
              input: usage.inputTokens,
              output: usage.outputTokens,
              reports: usage.reportedCalls,
              calls: usage.calls,
            },
          ),
        );
      else if (usage.calls)
        info.push(t("Lead provider has not reported token usage."));
    }
    if(snap?.preflight?.length)info.push(t("Preflight checks: {passed}/{total}",{passed:snap.preflight.filter(x=>x.complete===true&&x.passed===true).length,total:snap.preflight.length}));
    if(snap?.stage){const s=snap.stage;info.push(t(s.kind==="regression"?"Rechecking all checkpoints and final acceptance":"Stage {index}/{total}: {label}",s));}
    for(const scenario of snap?.scenarios??[])info.push(t("Scenario {index}/{total}: {label} — {status}",{index:scenario.index,total:snap.scenarios.length,label:scenario.label,status:t(!scenario.report?"Not tested":scenario.report.complete===true&&scenario.report.passed===true?"Passed":"Failed")}));
    if (finished.has(phase))
      info.push(
        t(snap.committed ? "Committed to the scene." : "Live scene unchanged."),
      );
    write("runMeta", info.join("\n"));
    get("runMeta").hidden = !info.length;
    const proposal = snap?.proposal;
    get("runReview").hidden = !proposal;
    if (proposal) {
      const expected = proposal.test?.expect || {};
      const remainingTotal = Math.max(0,(limits?.calls??3)-(usage?.calls??1));
      const lookupCount=snap?.contextQueriesUsed??0;
      const remainingWork=Math.max(0, Math.min(remainingTotal,(limits?.workCalls??limits?.calls??3)-((usage?.calls??1)-lookupCount)));
      // A lookup is only offered while there is budget for a following substantive reply.
      const remainingReads=remainingWork? Math.max(0,Math.min(remainingTotal-1,(limits?.contextQueries??0)-lookupCount)) : 0;
      const geometry=proposal.geometryCorrection;
      const corrections=proposal.geometryCorrections??[];
      const finalTests=proposal.tests??[proposal.test];
      const goals = [
        t("Review: {count} edits · {frames} test frames", {
          count: proposal.actions.length,
          frames: [...finalTests.flatMap(t=>t?.steps??[]), ...(proposal.stages??[]).flatMap(s=>s.test?.steps??[])].reduce((n,s)=>n+s.frames,0),
        }),
        proposal.stages?t("Stages: {count}",{count:proposal.stages.length}):"",
        proposal.tests?t("Independent scenarios: {count}",{count:finalTests.length}):"",
        expected.result
          ? t(
              {
                win: "Must win",
                lose: "Must lose",
                running: "Must remain running",
              }[expected.result] || String(expected.result),
            )
          : "",
        expected.minScore !== undefined
          ? t("Score ≥ {min}", { min: expected.minScore })
          : "",
        expected.flag ? t("Flag: {flag}", { flag: expected.flag }) : "",
        expected.meter ? expected.meter.key + " = " + expected.meter.value : "",
      ];
      write("runGoal", goals.filter(Boolean).join(" · "));
      write(
        "runConsent",
        [
          t(
            "Approved changes are made on a copy. The live scene changes only if the agreed checks pass; one Undo restores it.",
          ),
          proposal.tests?t("Each scenario starts from the same initial candidate scene. Every scenario must pass."):"",
          geometry?t("Edit {n}: finish moved from {from} to {to}.",{n:geometry.actionIndex+1,from:j(geometry.from).replace(/\s/g,''),to:j(geometry.to).replace(/\s/g,'')}):"",
          ...corrections.map(c=>t("Edit {n}: moved from {from} to {to}.",{n:c.actionIndex+1,from:j(c.from).replace(/\s/g,''),to:j(c.to).replace(/\s/g,'')})),
          ...(proposal.sensorCorrections??[]).map(i=>t("Edit {n}: new trigger body changed from Static to Off. Review collision behavior.",{n:i+1})),
          ...(proposal.testCorrection?.details ?? []).map(detail=>t(detail)),
          proposal.actions.some(a=>Object.hasOwn(a,"script"))?t("Script changes require review even with Auto. Repairs may rewrite only the proposed script slots."):"",
          limits?.contextQueries!==undefined
            ? t("Within the approved scope: up to {work} further plan/repair requests and {reads} read-only lookups ({total} model requests at most).",{work:remainingWork,reads:remainingReads,total:remainingWork+remainingReads})
            : t("Up to {count} more model requests are allowed within the reviewed scope.",{count:remainingTotal}),
          limits
            ? t(
                "Lead limits: {calls} calls, {actions} edits, {tokens} output tokens. Teammate calls are additional.",
                {
                  calls: limits.calls,
                  actions: limits.actions,
                  tokens: limits.outputTotal,
                },
              )
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      write("runActions", j(proposal.stages?.map(({label,actions})=>({label,actions}))??proposal.actions));
      write("runTest", proposal.testCorrection ? t("Original test")+":\n"+j(proposal.testCorrection.original)+"\n\n"+t("Proposed test")+":\n"+j(proposal.tests??proposal.test) : j(proposal.stages?{checkpoints:proposal.stages.flatMap((s,i)=>s.test?[{stage:i+1,label:s.label,test:s.test}]:[]),...(proposal.tests?{scenarios:proposal.tests}:{final:proposal.test})}:proposal.tests??proposal.test));
      write("runScope", j(proposal.scope));
    }
    const events = snap?.events || [];
    get("runHistory").hidden = !events.length;
    // The engine supplies every event. No generative "thoughts", guessed timestamps, or duplicated entries on polling.
    const key = JSON.stringify([
      snap?.id,
      events.map((e: any) => [e.seq, e.phase, e.detail]),
      t("Run history"),
    ]);
    if (esig !== key) {
      esig = key;
      const list = document.createDocumentFragment();
      for (const e of events) {
        const li = document.createElement("li"),
          strong = document.createElement("strong"),
          small = document.createElement("span");
        strong.textContent = t(phases[e.phase] || String(e.phase));
        small.textContent = diagnostic(e.detail || "");
        li.append(strong, small);
        list.append(li);
      }
      get("runEvents").replaceChildren(list);
    }
    get("runAttempts").hidden = !snap?.history?.length;
    if (snap?.history?.length) write("runAttemptsText", j(snap.history));
    const result = snap?.preflight?.length ? {...(snap.initialPreflight?.length?{initialPreflight:snap.initialPreflight}:{}),preflight:snap.preflight,...(snap.report?{report:snap.report}:{})} : snap?.report;
    get("runResult").hidden = !result;
    if (result) write("runReport", j(result));
  }
  function schedule() {
    stopTimer();
    if (
      enabled() &&
      !document.hidden &&
      !busy &&
      !notice &&
      active.has(snap?.phase)
    )
      timer = setTimeout(() => void read(), 180);
  }
  async function read() {
    if (reading || busy || !enabled() || document.hidden) return;
    reading = true;
    const stamp = gen;
    try {
      const r = await (window as any).call("autoStatus");
      if (stamp !== gen) return;
      // Terminal error status has its own phase as well as an error string.
      if (!r?.phase)
        throw Error(r?.error || t("Run status not available. Try refreshing."));
      const next = JSON.stringify(r);
      if (sig !== next || notice) {
        snap = r;
        if(!active.has(r.phase))void reloadChat();
        sig = next;
        notice = "";
        draw();
      }
    } catch (e) {
      if (stamp === gen) {
        notice = e instanceof Error ? e.message : String(e);
        draw();
      }
    } finally {
      reading = false;
      schedule();
    }
  }
  async function command(op: string, args: any, progress: string) {
    if (busy || !enabled()) return;
    const id = ++gen;
    stopTimer();
    busy = progress;
    notice = "";
    draw();
    try {
      const r = await (window as any).call(op, args);
      if (id !== gen) return;
      if (!r?.phase)
        throw Error(r?.error || t("Run status not available. Try refreshing."));
      snap = r;
      if(!active.has(r.phase))void reloadChat();
      sig = "";
      notice = "";
    } catch (e) {
      if (id === gen) notice = e instanceof Error ? e.message : String(e);
    } finally {
      if (id === gen) {
        busy = "";
        draw();
        schedule();
      }
    }
  }
  function select() {
    ++gen;
    stopTimer();
    notice = "";
    sig = "";
    if (!enabled()) {
      get("question").hidden = true;
      draw();
      return;
    }
    // Regular agent history is separate from auto runs.
    get("discard").hidden = get("apply").hidden = get("plan").hidden = true;
    get("question").hidden = true;
    draw();
    void read();
  }
  async function start(prompt: string) {
    if (
      !enabled() ||
      busy ||
      active.has(snap?.phase) ||
      snap?.phase === "review"
    )
      return;
    beginChatTurn();
    get("question").textContent = prompt;
    get("question").hidden = false;
    for (const box of get("agentRun").querySelectorAll("details"))
      box.open = false;
    snap = null;
    esig = "";
    sig = "";
    const scriptAuthoring=get("allowScript").checked===true;get("allowScript").checked=false;
    await command("autoPlan", { ...config(), prompt, scriptAuthoring, autoApply:get("autoApply").checked===true }, "Sending request");
    if (snap?.id && !notice) get("prompt").value = "";
    get("agentThread").scrollTop =
      get("agentRun").offsetTop - get("agentThread").offsetTop;
  }
  get("runApprove").onclick = () =>
    snap?.phase === "review" &&
    command(
      "autoApprove",
      { id: snap.id, revision: snap.revision },
      "Starting approved run",
    );
  get("runStop").onclick = () =>
    snap?.id && command("autoStop", { id: snap.id }, "Requesting stop");
  get("runRefresh").onclick = () => void read();
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopTimer();
    else if (enabled()) void read();
  });
  onLanguageChange(draw);
  return { start, select };
}
