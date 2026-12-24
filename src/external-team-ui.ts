import {language,onLanguageChange,registerRussian,t} from "./i18n";
registerRussian({
 "External teammates":"Внешние участники команды",
 "Invite a client you already use. Tersivo does not launch it or pay for its requests. Scene edits over MCP pause while advice is open.":"Пригласите клиента, которым уже пользуетесь. Tersivo не запускает его и не оплачивает запросы. Пока открыт сбор советов, менять сцену через MCP нельзя.",
 "Brief for invited clients":"Задача для приглашённых клиентов","What should the external agents review?":"Что поручить внешним агентам?",
 "Open invitation":"Создать приглашение","Copy client request":"Скопировать запрос для клиента","Client request":"Запрос для клиента",
 "Paste the invitation into each client. Select the replies you want to send to your chosen model.":"Вставьте приглашение в каждый клиент. Выберите ответы, которые хотите отправить выбранной модели.",
 "Add selected advice to draft":"Добавить выбранные советы в черновик","Close invitation":"Закрыть приглашение",
 "Invitation closed or expired. No advice was sent.":"Приглашение закрыто или истекло. Советы не отправлены.",
 "{readers} read the brief · {count} replied":"Прочитали задачу: {readers} · ответили: {count}",
 "Invitation copied. Paste it into a connected client.":"Запрос скопирован. Вставьте его в подключённый клиент.",
 "Copy the invitation text manually.":"Скопируйте текст приглашения вручную.",
 "Shorten your draft before adding these notes.":"Сократите черновик перед добавлением советов.",
 "Finish the current agent run first.":"Сначала завершите текущую работу агента.",
 "Use a brief of 1–500 characters in Edit mode.":"Введите задачу от 1 до 500 символов в режиме редактирования.",
 "Team invitation is expired or unavailable.":"Приглашение истекло или недоступно.",
 "Remove credentials from the brief or note before sharing.":"Уберите ключи и пароли из задачи или совета перед отправкой.",
 "External team is unavailable.":"Команда MCP сейчас недоступна.",
 "Close the current invitation first.":"Сначала закройте текущее приглашение.",
 "Switch to scene editing before importing external advice.":"Переключитесь на редактирование сцены перед добавлением внешних советов.",
 "External suggestions (review before using)":"Советы внешних участников (проверьте перед использованием)",
});
const el=(id:string)=>document.getElementById(id) as any;
export function setupExternalTeam(){
 const panel=el("mcpTeamPanel"),dialog=el("bridge");if(!panel||!dialog)return;
 let state:any=null,last="",notice="",busy=false,generation=0,timer:any;
 const visible=()=>panel.open&&dialog.open&&!document.hidden;
 const call=async(action:string,data={})=>{const r=await (window as any).call("mcpTeam",{action,...data});if(!r||r.error)throw Error(String(r?.error||"External team is unavailable.").replace(/^Error: /,""));return r;};
 function render(){
   const opened=state?.phase==="open";el("mtNew").hidden=opened;el("mtOpen").hidden=!opened;
   const signature=JSON.stringify([state?.id,state?.notes,language()]);
   if(signature!==last){
     last=signature; const prior=new Set([...el("mtNotes").querySelectorAll(":checked")].map((e:any)=>e.dataset.proposal)),list=el("mtNotes");list.replaceChildren();
     for(const [index,n] of (state?.notes||[]).entries()){
       const l=document.createElement("label"),c=document.createElement("input"),s=document.createElement("span");
       c.type="checkbox";c.value=String(index);c.dataset.proposal=JSON.stringify([n.name,n.note]);c.checked=prior.has(c.dataset.proposal);s.textContent=n.name+": "+n.note;l.append(c,s);list.append(l);
     }
   }
   if(opened)el("mtTask").textContent=state.brief;
   else{el("mtClip").value="";el("mtClip").hidden=true;}
   el("mtState").textContent=notice?t(notice):opened?t("{readers} read the brief · {count} replied",{readers:state.readers,count:state.notes.length}):state?.phase==="expired"?t("Invitation closed or expired. No advice was sent."):"";
   el("mtImport").disabled=busy||!opened||!el("mtNotes").querySelector(":checked");
   for(const id of ["mtStart","mtCopy","mtClose"])el(id).disabled=busy;
 }
 async function refresh(){
   clearTimeout(timer);if(!visible()||busy)return;
   const gen=++generation;
   try{const r=await call("status");if(gen!==generation||!visible())return;state=r;render();}catch{if(gen===generation){notice="External team is unavailable.";render();}}
   if(gen===generation&&visible()&&!busy)timer=setTimeout(refresh,1500);
 }
 const invalidate=()=>{generation++;clearTimeout(timer);};panel.addEventListener("toggle",()=>{invalidate();if(visible())void refresh();});
 dialog.addEventListener("close",()=>{invalidate();panel.open=false;el("mtClip").value="";el("mtClip").hidden=true;});
 document.addEventListener("visibilitychange",()=>{invalidate();if(visible())void refresh();});
 const act=(id:string,fn:()=>Promise<void>)=>el(id).onclick=async()=>{if(busy)return;busy=true;invalidate();notice="";render();
   try{await fn();}catch(e){notice=e instanceof Error?e.message:"External team is unavailable.";}finally{busy=false;render();if(visible())void refresh();}};
 act("mtStart",async()=>{state=await call("start",{brief:el("mtBrief").value});el("mtBrief").value="";});
 act("mtClose",async()=>{state=await call("close",{id:state.id});});
 act("mtCopy",async()=>{const r=await call("copy",{id:state.id});el("mtClip").value=r.prompt;el("mtClip").hidden=r.copied;
   notice=r.copied?"Invitation copied. Paste it into a connected client.":"Copy the invitation text manually.";if(!r.copied){el("mtClip").focus();el("mtClip").select();}});
 el("mtNotes").addEventListener("change",()=>{notice="";render();});
 act("mtImport",async()=>{
   if(!state||!el("prompt")||el("ask")?.disabled)throw Error("Finish the current agent run first.");
   if(!["edit","auto"].includes(el("task")?.value||"edit"))throw Error("Switch to scene editing before importing external advice.");
   const selected=[...el("mtNotes").querySelectorAll(":checked")].map((c:any)=>state.notes[Number(c.value)]).filter(Boolean);if(!selected.length)return;
   const original=el("prompt").value.trim(),draft=(original?original+"\n\n":"")+state.brief+"\n"+t("External suggestions (review before using)")+":\n"+selected.map(n=>"• "+n.name+": "+n.note).join("\n");
   if(draft.length>2400)throw Error("Shorten your draft before adding these notes.");
   const activeId=state.id, gen=generation;
   state=await call("close",{id:activeId}); // Reject expired/project-switched invitations. Never automatically invoke any model.
   if(gen!==generation||!visible())return;
   dialog.close();el("agentDockTab")?.click();const p=el("prompt");p.value=draft;p.dispatchEvent(new Event("input",{bubbles:true}));p.focus();
 });
 onLanguageChange(render);
}
