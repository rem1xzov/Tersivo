import {profilePresets,profileUuid,type Profile,type ProfileState} from "./profile-data";
import {registerRussian,diagnostic,onLanguageChange,liveText,localizeStatic,t} from "./i18n";
registerRussian({
 "Provider":"Провайдер","Model profiles":"Профили моделей","Active model":"Активная модель","Model team":"Команда моделей","Team":"Команда",
 "Team members":"Участники команды","Profile name":"Название профиля","New profile":"Новый профиль","Delete profile":"Удалить профиль",
 "Profile to edit":"Редактируемый профиль","Choose up to three advisors for the active model. Team sends them the current task and a compact scene summary, not chat history. Each provider call may incur charges.":"Выберите до трёх помощников для активной модели. Команда отправит им задачу и краткое описание сцены, без истории чата. Каждый вызов может расходовать баланс провайдера.",
 "Add a second profile to build a team.":"Чтобы собрать команду, добавьте второй профиль.",
 "Select up to three other profiles for the team.":"Выберите до трёх других профилей для команды.",
 "Delete this profile and its saved keys?":"Удалить этот профиль и его сохранённые ключи?",
 "Not now":"Не сейчас","Delete profile and keys":"Удалить профиль и ключи","Model profile not found.":"Профиль модели не найден.",
 "Cannot read model profiles. The existing file was not overwritten.":"Не удалось прочитать профили моделей. Существующий файл не изменён.",
 "Cannot access saved model profiles.":"Нет доступа к сохранённым профилям моделей.","Model profiles could not be saved.":"Не удалось сохранить профили моделей.",
 "Model profile endpoint changed. Try again.":"Адрес профиля изменился. Повторите запрос.",
 "Enter a profile name, a model ID and a supported API format.":"Введите название профиля, ID модели и поддерживаемый формат API.",
 "Enter a valid single-line API key.":"Введите действительный API-ключ в одну строку.",
 "Model profile limit reached.":"Достигнут лимит профилей моделей.","Keep at least one model profile.":"Необходимо оставить хотя бы один профиль.",
 "API key belongs only to its profile and endpoint.":"Ключ привязан к профилю и адресу сервера.",
 "This endpoint has no saved key for this profile.":"Для этого адреса в профиле нет сохранённого ключа.",
 "Keyring unavailable. Your stored key was not removed.":"Хранилище ключей недоступно. Ваш ключ не удалён.",
 "Select members in model settings first.":"Сначала выберите участников в настройках моделей.",
 "Manage model profiles":"Управление профилями моделей","Save profile":"Сохранить профиль",
});
const $=(id:string)=>document.getElementById(id) as any;
let snapshot:ProfileState|null=null;
const active=()=>snapshot?.profiles.find(x=>x.id===snapshot.activeId);
export function providerConfig(){
 const p=active();
 if(p)return {url:p.url,model:p.model,format:p.format,profileId:p.id,teamEnabled:snapshot!.teamEnabled,teamIds:[...snapshot!.teamIds]};
 // A web preview with no native IPC has no credentials; the native editor never
 // sends a saved key via this fallback (legacy URL-only API is kept for compatibility tests).
 return {url:$("url")?.value||profilePresets.DeepSeek[0],model:$("model")?.value||profilePresets.DeepSeek[1],format:$("format")?.value||"Chat",teamEnabled:false,teamIds:[],profilesUnavailable:true};
}
export function setupProfiles(){
 let editing="",changeSeq=0,busy=false,ready=false,added=false,editingBefore:string|undefined;
 const status=(s:string)=>liveText($("status"),()=>diagnostic(s));
 const native=async(op:string,a?:any)=>{const r=await (window as any).call(op,a);if(r?.error)throw Error(r.error);return r;};
 function render(){
   const p=active();if(!p||!snapshot)return;
   for(const id of ["profileQuick","profileEdit"]){const el=$(id);el.replaceChildren(...snapshot.profiles.map(x=>new Option(x.name,x.id)));el.value=id==="profileQuick"?p.id:(editing||p.id);}
   $("profileQuick").hidden=snapshot.profiles.length<2;$("profileTeamEnabled").checked=snapshot.teamEnabled;
   $("profileTeamEnabled").title=t(snapshot.teamIds.length?"Model team":"Select members in model settings first.");
   $("current").textContent=p.model||p.name;
   $("profileTeamMembers").replaceChildren();
   const others=snapshot.profiles.filter(x=>x.id!==p.id);
   for(const other of others){const l=document.createElement("label"),c=document.createElement("input");c.type="checkbox";c.value=other.id;c.checked=snapshot.teamIds.includes(other.id);
     c.disabled=!c.checked&&snapshot.teamIds.length>=3;l.append(c,document.createTextNode(other.name));$("profileTeamMembers").append(l);}
   $("profileMembersEmpty").hidden=!!others.length;
   window.dispatchEvent(new CustomEvent("tersivo:profiles-changed",{detail:structuredClone(snapshot)}));
 }
 function setState(next:any){if(!next||!Array.isArray(next.profiles)||!next.profiles.length||!next.profiles.every(p=>profileUuid(p.id)))throw Error("Cannot access saved model profiles.");snapshot=next;render();}
 function setForm(p:any){for(const k of ["provider","url","model","format"])$(k).value=p[k];$("profileName").value=p.name;$("secret").value="";}
 async function showKey(){
   const seq=++changeSeq, p=snapshot?.profiles.find(x=>x.id===editing);
   if(!p||p.url!==$("url").value.trim()){status("This endpoint has no saved key for this profile.");$("forget").disabled=true;return;}
   try{const r=await native("profileKeyStatus",{id:editing});
     if(seq!==changeSeq)return;status(r.unavailable?"Keyring unavailable. Your stored key was not removed.":r.saved?"Key saved in system keyring":"No saved key");
     $("forget").disabled=!r.saved;
   }catch(e){if(seq===changeSeq){status(e.message);$("forget").disabled=true;}}
 }
 function edit(p:Profile){editing=p.id;added=false;$("profileEdit").value=p.id;$("profileDelete").disabled=!snapshot||snapshot.profiles.length<=1;$("profileDeleteConfirm").hidden=true;setForm(p);void showKey();}
 function preset(name:string){const [url,model,format="Chat"]=profilePresets[name];const lastProvider=editingBefore;editingBefore=name;
   if(!$("profileName").value.trim()||$("profileName").value===lastProvider)$("profileName").value=name;
   for(const [k,v] of Object.entries({url,model,format}))$(k).value=v;void showKey();}
 const management=()=>{const p=active();if(p){edit(p);editingBefore=p.provider;}
   else{const [url,model]=profilePresets.DeepSeek;setForm({provider:"DeepSeek",model,url,format:"Chat",name:"DeepSeek"});status("Cannot access saved model profiles.");}
   if(!$("settings").open)$("settings").showModal();};
 const act=async(fn:()=>Promise<void>)=>{if(busy)return;busy=true;const el=$("settings");
   const controls=[...el.querySelectorAll("button,input,select"),$("profileQuick"),$("profileTeamEnabled")].filter(Boolean).map(x=>[x,x.disabled]);controls.forEach(([x])=>x.disabled=true);
   let failed=false;try{await fn();}catch(e){failed=true;if(!el.open)management();status(e.message||"Cannot access saved model profiles.");}
   finally{for(const [x,disabled] of controls)if(x.isConnected)x.disabled=disabled;busy=false;
     $("profileDelete").disabled=added||!snapshot||snapshot.profiles.length<=1; if(!failed&&el.open&&$("secret").value==="")void showKey();}
 };
 for(const name in profilePresets)$("provider").add(new Option(name,name));localizeStatic($("provider"));
 $("current").onclick=management;
 $("provider").onchange=()=>preset($("provider").value);
 $("profileEdit").onchange=()=>{const p=snapshot?.profiles.find(x=>x.id===$("profileEdit").value);if(p){editingBefore=p.provider;edit(p);}};
 $("profileNew").onclick=()=>{added=true;editing=crypto.randomUUID();editingBefore="";$("profileEdit").selectedIndex=-1;
    setForm({name:"",provider:"Custom",url:profilePresets.Custom[0],format:"Chat",model:""});$("profileDelete").disabled=true;$("profileDeleteConfirm").hidden=true;void showKey();$("profileName").focus();};
 $("url").oninput=()=>{++changeSeq;$("forget").disabled=true;};$("url").onchange=()=>void showKey();
 $("forget").onclick=()=>void act(async()=>{await native("profileForget",{id:editing});$("secret").value="";});
 $("connect").onclick=()=>void act(async()=>{
   if(!ready||!snapshot)throw Error("Cannot access saved model profiles.");
   const key=$("secret").value.trim(),input={id:editing,name:$("profileName").value,provider:$("provider").value,url:$("url").value,
     model:$("model").value,format:$("format").value};$("secret").value="";
   setState(await native("profileSave",{profile:input,...(key?{key}:{})}));$("settings").close();
 });
 $("profileDelete").onclick=()=>{$("profileDeleteConfirm").hidden=false;};
 $("profileDeleteNo").onclick=()=>{$("profileDeleteConfirm").hidden=true;};
 $("profileDeleteYes").onclick=()=>void act(async()=>{setState(await native("profileDelete",{id:editing,confirm:true}));edit(active()!);});
 $("profileQuick").onchange=()=>void act(async()=>{const next=await native("profileSelect",{id:$("profileQuick").value});setState(next);edit(active()!);});
 $("profileTeamMembers").onchange=()=>void act(async()=>{if(!snapshot)return;
   const ids=[...$("profileTeamMembers").querySelectorAll("input:checked")].map((x:any)=>x.value);
   setState(await native("profileTeam",{ids,enabled:snapshot.teamEnabled&&ids.length>0}));});
 $("profileTeamEnabled").onchange=()=>{if(!snapshot?.teamIds.length){$("profileTeamEnabled").checked=false;management();$("profileTeamMembers").scrollIntoView?.({block:"nearest"});return;}
   void act(async()=>{setState(await native("profileTeam",{ids:snapshot!.teamIds,enabled:$("profileTeamEnabled").checked}));});};
 $("settings").onclose=()=>{++changeSeq;$("secret").value="";$("profileDeleteConfirm").hidden=true;const p=active();if(p)setForm(p);};
 onLanguageChange(render);
 const init=async()=>{const configs:Record<string,unknown>={};let activeProvider="";
   try{activeProvider=localStorage.getItem("activeProvider")||"";for(const provider of Object.keys(profilePresets)){
     const old=localStorage.getItem("provider-"+provider);if(!old)continue;try{const p=JSON.parse(old);configs[provider]={url:p.url,model:p.model,format:p.format};}catch{}}
   }catch{}
   try{setState(await native("profilesInit",{configs,activeProvider}));ready=true;setForm(active()!);}
   catch(e){status(e.message||"Cannot access saved model profiles.");}
 };
 const initial=profilePresets.DeepSeek;
 setForm({name:"DeepSeek",provider:"DeepSeek",url:initial[0],model:initial[1],format:"Chat"});$("current").textContent=initial[1];
 void init();
}
