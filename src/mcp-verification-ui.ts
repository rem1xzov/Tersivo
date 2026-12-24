import { language, onLanguageChange, registerRussian, t } from "./i18n";
import "./mcp-verification.css";
import {setupExternalTeam} from "./external-team-ui";
registerRussian({
 "Verify Codex":"Проверить Codex","Copy test request":"Скопировать проверочный запрос",
 "With this editor open, paste the request into Codex. It asks for one read-only scene query. No edits.":"Оставьте редактор открытым и вставьте запрос в Codex. Он запросит только чтение сцены, без изменений.",
 "Waiting for a test":"Проверка ещё не запущена",
 "Waiting for the exact query (until {time}).":"Ждём этот запрос до {time}.",
 "Test expired. Copy a new request and try again.":"Время проверки истекло. Скопируйте новый запрос и повторите.",
 "Verified read: {client} · revision {revision} · {time}":"Чтение подтверждено: {client} · ревизия {revision} · {time}",
 "Past verified read: {client} · revision {revision} · {time}. Run a new check for current evidence.":"Чтение было подтверждено: {client} · ревизия {revision} · {time}. Чтобы проверить сейчас, скопируйте новый запрос.",
 "The reporting client did not identify itself as Codex.":"Этот клиент не представился как Codex.",
 "Request copied. Paste it into the Codex chat for this project.":"Запрос скопирован. Вставьте его в чат Codex для этого проекта.",
 "Select the request below and copy it manually.":"Выделите запрос ниже и скопируйте его вручную.",
 "Could not start the test. Try again with the editor open.":"Не удалось начать проверку. Оставьте редактор открытым и повторите.",
 "Connection evidence":"Что увидел редактор","Registration":"Регистрация","External clients":"Внешние клиенты",
 "Not confirmed in this editor session. An independently installed plugin may still work.":"Регистрация в этом сеансе не подтверждена. Самостоятельно установленный плагин всё равно может работать.",
 "Profile entry confirmed: {client} · {time}":"Запись в профиле подтверждена: {client} · {time}",
 "Recently seen":"Недавняя активность","Previously seen":"Более ранняя активность",
 "Handshake {time}":"Инициализация: {time}","No handshake observed in this session":"В этом сеансе инициализация не зафиксирована",
 "No tool call observed":"Вызовов инструментов ещё не было",
 "Last call: {tool} · {result} · {time}":"Последний вызов: {tool} · {result} · {time}",
 "Succeeded":"Успешно","Failed":"Ошибка","Outcome unknown":"Результат неизвестен",
 "Last successful scene query: {time}":"Последнее успешное чтение сцены: {time}",
 "Client names are self-reported. Recent means within five minutes, not an always-on connection. Registration and the editor self-check do not prove an external client is connected.":"Имя передаёт сам клиент. «Недавняя активность» означает событие за последние пять минут, а не постоянное соединение. Регистрация и самопроверка редактора не подтверждают внешнее подключение.",
 "Could not read connection evidence.":"Не удалось прочитать состояние подключения.",
 "Read-only verification request":"Проверочный запрос только на чтение",
});
const el=(id:string)=>document.getElementById(id) as any;
function put(id:string,s:string){const d=el(id);if(d.textContent!==s)d.textContent=s;}
function clock(v:any){if(!Number.isFinite(v))return "–";return new Date(v).toLocaleString(language(),{month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"});}
const label=(s:string)=>({codex:"Codex",opencode:"OpenCode",claude:"Claude Code"}[s]||s);
export function setupMcpVerification() {
 setupExternalTeam();
 let data:any=null, err=false, timer:any, generation=0, notice="", lastRows="";
 const visible=()=>el("bridge")?.open&&!document.hidden;
 function render() {
  const box=el("mcpObserved");
  if(!box)return;
  const list=data?.external??[], reg=data?.registrations??[];
  put("mcpRegistered",reg.length?reg.map(r=>t("Profile entry confirmed: {client} · {time}",{client:label(r.client),time:clock(r.at)})).join("\n"):t("Not confirmed in this editor session. An independently installed plugin may still work."));
  const signature=JSON.stringify([language(),err,list]);if(signature!==lastRows){
    lastRows=signature;box.replaceChildren();
    if(err||!list.length)box.textContent=t(err?"Could not read connection evidence.":"No external client observed this session");
    for(const c of err?[]:list){
      const li=document.createElement("li"),name=document.createElement("strong"),activity=document.createElement("span"), detail=document.createElement("small");
      name.textContent=c.name+(c.version?" "+c.version:"");
      activity.textContent=t(c.recent?"Recently seen":"Previously seen");
      const lines=[Number.isFinite(c.connectedAt)?t("Handshake {time}",{time:clock(c.connectedAt)}):t("No handshake observed in this session")];
      if(c.lastTool)lines.push(t("Last call: {tool} · {result} · {time}",{tool:c.lastTool,result:t(c.toolOk===true?"Succeeded":c.toolOk===false?"Failed":"Outcome unknown"),time:clock(c.toolAt)}));
      else lines.push(t("No tool call observed"));
      if(Number.isFinite(c.readAt))lines.push(t("Last successful scene query: {time}",{time:clock(c.readAt)}));
      detail.textContent=lines.join("\n");li.append(name,activity,detail);box.append(li);
    }
  }
  const p=data?.proof || {phase:"idle"};
  const verified=p.phase==="passed", codex=typeof p.client==="string"&&/^(?:codex(?:$|[ _./-])|openai[ /-]codex(?:$|[ _./-]))/i.test(p.client);
  put("mcpProof",err?t("Could not read connection evidence."):verified?t(p.recent?"Verified read: {client} · revision {revision} · {time}":"Past verified read: {client} · revision {revision} · {time}. Run a new check for current evidence.",{client:p.client,revision:p.revision,time:clock(p.passedAt)})+(codex?"":" "+t("The reporting client did not identify itself as Codex.")):p.phase==="expired"?t("Test expired. Copy a new request and try again."):p.phase==="waiting"?t("Waiting for the exact query (until {time}).",{time:clock(p.expiresAt)}):t("Waiting for a test"));
  el("mcpProof").dataset.proven=String(verified&&p.recent&&codex&&!err);
  put("mcpCopyStatus",notice?t(notice):"");
 }
 async function refresh(seq=generation){
  clearTimeout(timer);
  if(!visible())return;
  try{
    const v=await (window as any).call("mcpEvidence");
    if(seq!==generation||!visible())return;
    if(!Array.isArray(v?.external))throw Error("unavailable");
    data=v;err=false;
  }catch{if(seq!==generation)return;err=true;}
  render();
  if(seq===generation&&visible())timer=setTimeout(()=>void refresh(seq),2000);
 }
 const opened=()=>{generation++;notice="";el("mcpRequest").hidden=true;el("mcpRequest").value="";void refresh();};
 el("bridge").addEventListener("close",()=>{generation++;clearTimeout(timer);});
 document.addEventListener("visibilitychange",()=>{if(visible())void refresh(++generation);else{generation++;clearTimeout(timer);}});
 el("mcpStartVerify").onclick=async()=>{
    const seq=generation;el("mcpStartVerify").disabled=true;
    try{
       const r=await (window as any).call("mcpVerificationPrompt");
       if(seq!==generation||!visible())return;
       if(typeof r?.prompt!=="string")throw Error("unavailable");
       el("mcpRequest").hidden=false;el("mcpRequest").value=r.prompt;
       notice=r.copied?"Request copied. Paste it into the Codex chat for this project.":"Select the request below and copy it manually.";
       if(!r.copied){el("mcpRequest").focus();el("mcpRequest").select();}
       render();await refresh(++generation);
    }catch{if(visible()){notice="Could not start the test. Try again with the editor open.";render();}}
    finally{el("mcpStartVerify").disabled=false;}
 };
 onLanguageChange(()=>{lastRows="";render();});
 return {opened,refresh:()=>void refresh(++generation)};
}
