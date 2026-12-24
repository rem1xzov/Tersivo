// Display only internal operation kinds and bounded timestamps. Never render provider
// reasoning, arbitrary tool arguments, file paths, shell commands or API credentials.
import { registerRussian, t } from "./i18n";
const labels: Record<string,string> = {
  scene_read: "Read scene", model_request: "Model request", team_consult: "Consult teammate",
  plan_check: "Validate plan", apply_edits: "Apply edits", restore_object: "Restore object",
  repair_request: "Request repair", playtest: "Playtest", project_read: "Read project",
};
registerRussian({
  "Actions · {count}":"Действия · {count}", "Read scene":"Чтение сцены",
  "Model request":"Запрос модели", "Validate plan":"Проверка плана", "Consult teammate":"Запрос участнику",
  "Apply edits":"Применение правок", "Restore object":"Восстановление объекта",
  "Request repair":"Запрос исправления", "Playtest":"Проверка игры", "Read project":"Чтение проекта",
  "Working":"Работает", "Done":"Готово", "In progress":"Выполняется", "Recorded":"Зафиксировано",
  "Stopped":"Остановлено", "Failed":"Ошибка", "Stop response":"Остановить ответ",
  "Response stopped.":"Ответ остановлен.", "Requesting stop…":"Останавливаю…",
  "Auto":"Авто", "Auto apply":"Автоприменение", "More agent options":"Дополнительные параметры агента",
  "Apply validated scene edits without asking for confirmation":"Применять проверенные изменения сцены без подтверждения",
  "Restore":"Восстановить", "Working with teammates":"Работа с командой",
});
export type Operation = { op:string; at?:number; status?: string; worker?:string };
export function safeEvents(value:unknown):Operation[]{
  if(!Array.isArray(value))return [];
  return value.slice(-60).filter(e=>e&&typeof e.op==="string"&&Object.hasOwn(labels,e.op)).map(e=>({
    op:e.op,
    ...(e.op==="team_consult"&&typeof e.detail==="string"&&/^[1-3]\/[1-3]$/.test(e.detail)?{worker:e.detail}:{}),
    ...(typeof e.at==="number"&&Number.isFinite(e.at)?{at:e.at}:{}),
    ...(typeof e.status==="string"?{status:e.status}:{})
  }));
}
export function activityView(events:Operation[],phase:string,open=false){
 const details=document.createElement("details");details.className="activity-group";details.open=open;
 const summary=document.createElement("summary"),title=document.createElement("b"),hint=document.createElement("span");
 title.textContent=t("Actions · {count}",{count:events.length});
 hint.textContent=[...new Set(events.map(e=>t(labels[e.op])))].slice(0,3).join(" · ");
 summary.append(title,hint);const list=document.createElement("ol");
 for(const [i,e] of events.entries()){
  const item=document.createElement("li"),name=document.createElement("span"),state=document.createElement("small");
  const explicit=e.status, last=i===events.length-1, elapsed=events[i+1]?.at!==undefined && e.at!==undefined?Math.max(0,events[i+1].at!-e.at):NaN;
  const label=explicit==="failed"?"Failed":explicit==="cancelled"||explicit==="stopped"?"Stopped":explicit==="done"||explicit==="ok"||explicit==="success"?"Done":
    last&&phase==="running"?"In progress":last&&phase==="failed"?"Failed":last&&phase==="cancelled"?"Stopped":last&&phase==="done"?"Done":"Recorded";
  name.textContent=t(labels[e.op])+(e.worker?" "+e.worker:"");state.textContent=t(label);
  if(Number.isFinite(elapsed)&&elapsed>=1000){const duration=document.createElement("time");duration.textContent=(elapsed/1000).toFixed(1)+" s";state.append(" · ",duration);}
  state.dataset.active=String(label==="In progress");item.append(name,state);list.append(item);
 }
 details.append(summary,list);return details;
}
let currentEvents:Operation[]=[],currentPhase="idle",displaySig="";
export function liveActivity(events:unknown,phase:string){
 const slot=document.getElementById("liveActivity");if(!slot)return;
 const normalized=safeEvents(events),sig=JSON.stringify([normalized,phase,t("Read scene")]);
 currentEvents=normalized;currentPhase=phase;if(sig===displaySig)return;displaySig=sig;
 const wasOpen=(slot.querySelector("details") as HTMLDetailsElement|null)?.open??false;
 slot.hidden=!normalized.length;
 slot.replaceChildren(...(normalized.length?[activityView(normalized,phase,wasOpen)]:[]));
}
export function translateActivity(){displaySig="";liveActivity(currentEvents,currentPhase);}
