import { activityView, safeEvents, liveActivity, translateActivity } from "./chat-activity";
import { createElement as icon, PanelLeft, SquarePen, Maximize2, Minimize2, Trash2, MessageSquare } from "lucide";
import { diagnostic, language, onLanguageChange, registerRussian, t } from "./i18n";

registerRussian({
  "Clear or send this scoped draft before switching chats.":"Отправьте или очистите черновик для этой области, прежде чем менять чат.",
  "New chat":"Новый чат", "Chat history":"История чатов", "Project chats":"Чаты проекта",
  "Saved on this device":"На этом устройстве", "Until project is saved":"До сохранения проекта", "Save your project to keep this chat after restarting.":"Сохраните проект, чтобы вернуться к чату после перезапуска.", "Chat stays on this device. Recent matching turns are sent to the selected provider.":"История хранится на этом устройстве. Подходящие недавние сообщения отправляются выбранной модели.", "Delete current chat":"Удалить текущий чат",
  "Delete this chat?":"Удалить этот чат?", "Delete chat":"Удалить чат",
  "This removes its local messages and memory. Scene changes are not undone.":"Сообщения и память этого чата будут удалены с устройства. Изменения сцены сохранятся.",
  "What shall we change?":"Что изменим?", "Ask about the scene or describe an edit.":"Спросите о сцене или опишите правку.",
  "Message":"Сообщение", "Agent mode":"Режим агента", "Agent conversation":"Диалог с агентом", "You":"Вы", "Assistant":"Агент",
  "Review the proposed changes before applying.":"Подтвердите изменения, прежде чем применить их.",
  "Changes applied":"Изменения применены", "Awaiting review":"Ожидает проверки", "Dismissed":"Отклонено", "Interrupted":"Прервано", "Request failed":"Ошибка запроса",
  "Preparing response":"Ожидание ответа", "Stopped":"Остановлено", "Local memory":"Локальная память",
  "Only recent turns in this chat with the same provider endpoint and scope are sent as context.":"В контекст попадают только недавние сообщения этого чата для того же адреса провайдера и области задачи.",
  "Finish or dismiss the active request first.":"Сначала завершите или отклоните текущий запрос.",
  "Chat history is unavailable.":"Не удалось получить историю чата.", "Restore editor view":"Вернуть вид редактора",
  "Chat limit reached. Delete an old chat first.":"Достигнут лимит чатов. Сначала удалите старый чат.",
  "Chat not found in this project.":"В проекте нет такого чата.", "Project changed. Refresh the chat list.":"Проект изменился. Обновите список чатов.",
  "Conversation changed. Refresh the chat before sending.":"Чат изменился. Обновите его перед отправкой.",
  "Could not read local chat history. The existing file was not overwritten.":"Не удалось прочитать историю. Существующий файл не изменён.",
  "Could not save local chat history. Check available disk space and permissions.":"Не удалось сохранить историю. Проверьте свободное место и права доступа.",
  "Previous session ended before a result was recorded.":"Предыдущий сеанс завершился до сохранения результата.",
});
const $ = (id: string) => document.getElementById(id) as any;
type ChatMessage={id:string;role:"user"|"assistant";text:string;at:number;status?:string;scope:string;targetName?:string;events?:{op:string;at?:number}[]};
type ChatState={projectId:string;persistent?:boolean;activeId:string;revision:number;chats:{id:string;title:string;updatedAt:number}[];messages:ChatMessage[]};
type Ref={projectId:string;chatId:string};
const statusLabels:Record<string,string>={pending:"Preparing response",proposed:"Awaiting review",applied:"Changes applied",dismissed:"Dismissed",interrupted:"Interrupted",failed:"Request failed",cancelled:"Stopped"};
const modes:Record<string,string>={selection:"Selected object",design:"Generate game",auto:"Auto · build and test",campaign:"Project agent"};
let state:ChatState|null=null, serial=0, navigation=false, projectStamp="", displayKey="", listKey="", error="", primed=false;
let latestIds:Set<string>|null=null, dialogTarget:Ref|null=null, identity=0, busyCount=0, phaseLocked=false, actionLocked=false, navPreference:boolean|null=null;
const drafts=new Map<string,string>();
const key=(r:Ref|null)=>r?JSON.stringify([r.projectId,r.chatId]):"";
const ref=():Ref|null=>state?{projectId:state.projectId,chatId:state.activeId}:null;
const valid=(s:any):s is ChatState=>s && typeof s.activeId==="string" && Array.isArray(s.chats) && Array.isArray(s.messages);
const locked=()=>navigation||busyCount>0||phaseLocked||actionLocked;
let onReset=()=>{};
let profileLock=false;
function notice(e:unknown){error=String((e as Error)?.message||e||"");draw();}
function scrollEnd(force=false){const el=$("agentThread");if(force||el.scrollHeight-el.scrollTop-el.clientHeight<50)requestAnimationFrame(()=>{el.scrollTop=el.scrollHeight;});}
function syncSidebar(){
 const show=navPreference??matchMedia("(min-width:1150px)").matches;
 $("chatSidebar").hidden=!show;$("chatHistoryToggle").setAttribute("aria-expanded",String(show));
}
function draw(){
 if(!primed)return;
 const title=state?.chats.find(c=>c.id===state.activeId)?.title || t("New chat");
 $("chatHeading").textContent=title;$("chatHeading").title=title;
 const local=document.querySelector(".chat-side-foot span")!;local.textContent=t(state?.persistent ? "Saved on this device" : "Until project is saved");local.setAttribute("title",t(state?.persistent ? "Chat stays on this device. Recent matching turns are sent to the selected provider." : "Save your project to keep this chat after restarting."));
 $("chatNotice").hidden=!error;$("chatNotice").textContent=diagnostic(error);
 $("chatNew").disabled=$("chatDelete").disabled=!state||locked();$("chatList").querySelectorAll("button").forEach((b:any)=>b.disabled=locked());
 const pLock=locked();
 if(pLock!==profileLock){profileLock=pLock;for(const id of ["profileQuick","profileTeamEnabled","current"])if($(id))$(id).disabled=pLock;}
 $("chatReviewHint").hidden=!actionLocked;
 const items=state?.chats||[],lk=JSON.stringify([language(),state?.activeId,items]);
 if(lk!==listKey){listKey=lk;const frag=document.createDocumentFragment();for(const c of items.slice().sort((a,b)=>b.updatedAt-a.updatedAt)){
   const btn=document.createElement("button"),label=document.createElement("span");btn.type="button";btn.dataset.chatId=c.id;
   label.textContent=c.title||t("New chat");btn.title=label.textContent;btn.disabled=locked();
   btn.setAttribute("aria-current",String(c.id===state?.activeId));btn.append(icon(MessageSquare),label);frag.append(btn);
 }$("chatList").replaceChildren(frag);}
 const messages=(state?.messages||[]).filter(m=>latestIds===null||latestIds.has(m.id));
 const mk=JSON.stringify([language(),state?.activeId,messages]);
 if(mk!==displayKey){displayKey=mk;const thread=$("agentThread"),bottom=thread.scrollHeight-thread.scrollTop-thread.clientHeight<52;
   const frag=document.createDocumentFragment();
   for(const m of messages){const row=document.createElement("article"),body=document.createElement("div"),meta=document.createElement("small");
     row.className="chat-message "+m.role;row.dataset.messageId=m.id;body.className="chat-body";body.dir="auto";
     const label=t(m.role==="user"?"You":"Assistant"),bits=[label];if(m.scope==="selection"&&m.targetName)bits.push(m.targetName);else if(modes[m.scope])bits.push(t(modes[m.scope]));
     if(m.status&&statusLabels[m.status])bits.push(t(statusLabels[m.status]));
     meta.textContent=bits.join(" · ");row.setAttribute("aria-label",label);body.textContent=m.status==="interrupted"&&m.text==="Previous session ended before a result was recorded."?t(m.text):m.text;
     if(m.role!=="user")row.append(meta);
     const events=safeEvents(m.events);
     if(events.length && m.role==="assistant")row.append(activityView(events,m.status==="failed"?"failed":m.status==="cancelled"?"cancelled":"done"));
     if(body.textContent)row.append(body);frag.append(row);
   }
   $("chatMessages").replaceChildren(frag);if(bottom)scrollEnd(true);
 }
 $("chatEmpty").hidden=!!messages.length||latestIds!==null||!!$("reply").textContent||$("agent").dataset.runState!==undefined;
}
function reset(preserveDraft:boolean){
 if(preserveDraft&&state && $("prompt").value.trim()){drafts.set(key(ref()),$("prompt").value);if(drafts.size>16)drafts.delete(drafts.keys().next().value!);}
 ++identity;liveActivity([],"idle");latestIds=null;busyCount=0;actionLocked=false;phaseLocked=false;displayKey="";$("prompt").value="";
 $("question").hidden=true;$("question").textContent="";$("reply").textContent="";
 $("plan").hidden=$("apply").hidden=$("discard").hidden=true;onReset();
}
function accept(next:ChatState,force=false){
 const changed=!state||state.projectId!==next.projectId||state.activeId!==next.activeId;
 if(changed&&state)reset(true);
 state=next;
 if(changed){
  $("prompt").value=drafts.get(key(ref()))||"";drafts.delete(key(ref()));
  $("prompt").dispatchEvent(new Event("input",{bubbles:true}));
 }
 error="";draw();if(changed||force)scrollEnd(true);
}
export async function reloadChat(){
 const ticket=++serial;
 try{const r=await (window as any).call("chatState");if(ticket!==serial)return;
   if(r?.error)throw Error(r.error);if(valid(r))accept(r);
 }catch(e){if(ticket===serial)notice(e);}
}
export function chatProjectChanged(stamp:string){
 if(stamp===projectStamp)return;projectStamp=stamp;++serial;
 if(state){reset(false);state=null;displayKey=listKey="";draw();}
 if(primed)void reloadChat();
}
async function navigate(op:string,id?:string){
 if(locked()||!state)return;if($("prompt").value.trim()&&$("task").value!=="edit"){notice("Clear or send this scoped draft before switching chats.");return;}const ticket=++serial,projectId=state.projectId;
 navigation=true;draw();
 try{const r=await (window as any).call(op,{projectId,...(id?{id}:{})});
   if(ticket!==serial)return;if(!valid(r))throw Error(r?.error||"Chat history is unavailable.");
   if(op==="chatDelete")drafts.delete(key({projectId,chatId:id!}));
   accept(r,true);if(op==="chatDelete")drafts.delete(key({projectId,chatId:id!}));
   if(matchMedia("(max-width:1149px)").matches){navPreference=false;syncSidebar();}
 }catch(e){if(ticket===serial)notice(e);}
 finally{navigation=false;draw();}
}
export function chatRef(){const r=ref();return r?{conversation:r}:{};}
export function chatEpoch(){return identity;}
export function beginChatTurn(){
 liveActivity([],"idle");
 latestIds=new Set((state?.messages||[]).map(m=>m.id));$("chatEmpty").hidden=true;draw();scrollEnd(true);
}
export function setChatBusy(busy:boolean){busyCount=Math.max(0,busyCount+(busy?1:-1));draw();}
export function setReviewLock(locked:boolean){actionLocked=locked;draw();}
export function setRunLock(locked:boolean){phaseLocked=locked;draw();}
export function updateChatVisual(){draw();}
export function setupChat(resetActions:()=>void){
 primed=true;onReset=resetActions;
 const prompt=$("prompt");
 const resizeComposer=()=>{prompt.style.height="auto";const cap=Math.min(180,Math.max(58,window.innerHeight*.18));prompt.style.height=Math.max(26,Math.min(cap,prompt.scrollHeight))+"px";};
 prompt.addEventListener("input",resizeComposer);window.addEventListener("resize",resizeComposer);
 const extra=$("composerMore");
 document.addEventListener("pointerdown",e=>{if(extra.open&&!extra.contains(e.target))extra.open=false;});
 extra.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();extra.open=false;extra.querySelector("summary").focus();}});

 $("chatHistoryToggle").prepend(icon(PanelLeft));$("chatNew").prepend(icon(SquarePen));$("chatDelete").prepend(icon(Trash2));
 function expandIcon(){const btn=$("expandAgent"),active=btn.getAttribute("aria-pressed")==="true",label=t(active?"Restore editor view":"Expand agent panel");btn.replaceChildren(icon(active?Minimize2:Maximize2));btn.setAttribute("aria-label",label);btn.title=label;}
 $("expandAgent").addEventListener("click",()=>requestAnimationFrame(expandIcon));expandIcon();
 $("chatHistoryToggle").onclick=()=>{navPreference=$("chatSidebar").hidden;syncSidebar();};
 matchMedia("(min-width:1150px)").addEventListener("change",()=>{navPreference=null;syncSidebar();});syncSidebar();
 $("chatNew").onclick=()=>void navigate("chatNew");
 $("chatList").onclick=(e:Event)=>{const id=(e.target as Element).closest("button")?.dataset.chatId;if(id&&id!==state?.activeId)void navigate("chatSelect",id);};
 $("chatDelete").onclick=()=>{if(locked()||!state)return;dialogTarget=ref();$("chatDeleteDialog").showModal();$("chatDeleteCancel").focus();};
 $("chatDeleteCancel").onclick=()=>$("chatDeleteDialog").close();
 $("chatDeleteConfirm").onclick=()=>{const r=dialogTarget;$("chatDeleteDialog").close();if(r&&key(r)===key(ref()))void navigate("chatDelete",r.chatId);};
 $("chatDeleteDialog").addEventListener("close",()=>{dialogTarget=null;});
 $("prompt").addEventListener("keydown",(e:KeyboardEvent)=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();if(!$("ask").disabled&&!$("ask").hidden&&$("apply").hidden&&!phaseLocked)$("ask").click();}});
 document.addEventListener("tersivo:agent-dock",()=>{expandIcon();void reloadChat().then(()=>scrollEnd(true));});
 onLanguageChange(()=>{expandIcon();translateActivity();draw();});draw();void reloadChat();
}
