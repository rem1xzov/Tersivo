import { diagnostic, language, liveText, localizeStatic, registerRussian, t } from "./i18n";
import type { SelectionTarget } from "./selection-ui";
registerRussian({
  "Runs each frame during Play on non-physical objects. Use the typed game API below.":"Выполняется каждый кадр при запуске на объектах без физики. Используйте типизированный API игры ниже.",
  "Script source":"Исходный код скрипта","Game API reference":"Справка API игры","Game API":"API игры",
  "Transforms · local XYZ, world units":"Преобразования · локальные XYZ, единицы мира","Messages · next frame":"Сообщения · следующий кадр","Game state":"Состояние игры",
  "Read snapshots, send bounded game commands. No imports, internet or files.":"Читайте снимки состояния и отправляйте ограниченные команды игры. Без импортов, интернета или файлов.",
  "Check script":"Проверить скрипт","Checking…":"Проверяю…","Not checked":"Не проверен","Compile":"Компиляция","Type":"Типы","Runtime":"Выполнение",
  "TypeScript · Update":"TypeScript · Обновление",
  "Checked: compiled and ran 1 isolated frame without input. Later paths still need playtesting.":"Проверено: компиляция и 1 изолированный кадр без ввода. Остальные ветви нужно проверить в игре.",
  "Empty script · will remove the logic":"Пустой скрипт · логика будет удалена",
  "Type warnings: review before saving. Runtime check passed; later paths still need playtesting.":"Предупреждения о типах: проверьте перед сохранением. Проверка выполнения прошла; остальные ветви протестируйте в игре.",
  "Script check failed":"Проверка скрипта не прошла", "Script check timed out.":"Превышено время проверки скрипта.", "A script check is already running.":"Проверка скрипта уже запущена.","Save with type warnings":"Сохранить с предупреждениями","{line}:{column} · {count}/8000 characters":"{line}:{column} · {count}/8000 символов",
});
const example='// E toggles this object; held keys do not repeat.\nif (game.pressed("KeyE")) {\n  game.state.open = !game.state.open;\n  self.r[1] = game.state.open ? 90 : 0;\n  game.broadcast("toggle", Boolean(game.state.open));\n}';
const exampleRu='// E переключает объект; удержание клавиши не повторяет действие.\nif (game.pressed("KeyE")) {\n  game.state.open = !game.state.open;\n  self.r[1] = game.state.open ? 90 : 0;\n  game.broadcast("toggle", Boolean(game.state.open));\n}';
export function setupScriptEditor(host:{target:()=>SelectionTarget|null;confirmed:(target:SelectionTarget|null)=>Promise<boolean>;name:()=>string|null;source:()=>string;save:(target:SelectionTarget,script:string)=>Promise<any>;stale:()=>string}){
  const get=(id:string)=>document.getElementById(id)!, dialog=get("code") as HTMLDialogElement,
    source=get("source") as HTMLTextAreaElement, lines=get("scriptLines"), check=get("checkScript") as HTMLButtonElement, save=get("saveScript") as HTMLButtonElement,
    sample=get("sample") as HTMLButtonElement, status=get("scriptCheckStatus"), issues=get("scriptIssues"), error=get("scriptError");
  localizeStatic(dialog);
  let target:SelectionTarget|null=null, pending=false, warningSource:string|null=null, epoch=0;
  function updatePosition(){
    const before=source.value.slice(0,source.selectionStart).split("\n"), n=source.value.split("\n").length;
    lines.textContent=Array.from({length:n},(_,i)=>String(i+1)).join("\n");lines.scrollTop=source.scrollTop;
    liveText(get("scriptPosition"),()=>t("{line}:{column} · {count}/8000 characters",{line:before.length,column:before.at(-1)!.length+1,count:source.value.length}));
  }
  function clear(){warningSource=null;liveText(save,()=>t("Save script"));liveText(status,()=>t("Not checked"));status.dataset.state="idle";issues.replaceChildren();liveText(error,()=>"");updatePosition();}
  function busy(value:boolean){pending=value;source.readOnly=value;check.disabled=save.disabled=sample.disabled=value;}
  source.addEventListener("input",clear);source.addEventListener("scroll",()=>{lines.scrollTop=source.scrollTop;});source.addEventListener("click",updatePosition);source.addEventListener("keyup",updatePosition);source.addEventListener("select",updatePosition);
  // Tab retains ordinary keyboard navigation rather than trapping focus.
  get("editScript").onclick=()=>{target=host.target();if(!target)return;epoch++;get("scriptTargetName").textContent=host.name();source.value=host.source();busy(false);clear();dialog.showModal();source.focus();};
  dialog.addEventListener("close",()=>{epoch++;target=null;busy(false);});
  sample.onclick=()=>{source.value=language()==="en"?example:exampleRu;clear();source.focus();};
  async function run(commit:boolean){
    if(pending||!target)return;const now=epoch,selected=target,body=source.value;
    busy(true);liveText(status,()=>t("Checking…"));status.dataset.state="idle";issues.replaceChildren();liveText(error,()=>"");
    try{
      if(!await host.confirmed(selected))throw Error(host.stale());
      const checked=await globalThis.call("validateScript",{id:selected.objectId,target:selected,script:body});
      if(now!==epoch||!dialog.open)return;
      for(const d of checked?.diagnostics||[]){
        const li=document.createElement("li"),label=document.createElement("span");li.dataset.stage=d.stage;
        liveText(label,()=>t(d.stage==="compile"?"Compile":d.stage==="type"?"Type":"Runtime")+(d.line?` · ${d.line}:${d.column??1}`:"")+(d.code?` · TS${d.code}`:""));li.append(label);
        const msg=document.createElement("p");msg.textContent=d.message;li.append(msg);
        // Type diagnostic line/column points to the exact editable body, not its wrapper.
        if(Number.isSafeInteger(d.line)){const jump=document.createElement("button");jump.type="button";jump.textContent=`${d.line}:${d.column??1}`;jump.onclick=()=>{const parts=source.value.split("\n"),i=parts.slice(0,d.line-1).reduce((n,s)=>n+s.length+1,0)+Math.max(0,(d.column??1)-1);source.focus();source.setSelectionRange(i,i);updatePosition();};li.append(jump);}
        issues.append(li);
      }
      if(!checked?.ok)throw Error(checked?.error||t("Script check failed"));
      const warnings=(checked.diagnostics||[]).length>0,maySave=!warnings||warningSource===body;
      warningSource=warnings?body:null;
      liveText(save,()=>t(warnings?"Save with type warnings":"Save script"));
      status.dataset.state=warnings?"warn":"ok";
      liveText(status,()=>t(warnings?"Type warnings: review before saving. Runtime check passed; later paths still need playtesting.":body.trim()?"Checked: compiled and ran 1 isolated frame without input. Later paths still need playtesting.":"Empty script · will remove the logic"));
      if(commit&&maySave){const result=await host.save(selected,body);if(now!==epoch||!dialog.open)return;if(result?.error)throw Error(result.error);dialog.close();}
    }catch(e){if(now!==epoch||!dialog.open)return;status.dataset.state="failed";liveText(status,()=>t("Script check failed"));liveText(error,()=>diagnostic(e?.message??e));}
    finally{if(now===epoch)busy(false);}
  }
  check.onclick=()=>void run(false);save.onclick=()=>void run(true);
}
