import "./profile-ui.css";
import {setupProfiles,providerConfig} from "./profile-ui";
import { setupMcpVerification } from "./mcp-verification-ui";
import { captureSelection, scopeReady, confirmedTarget, sameTarget, onSelection, resetSelectionDraft, refreshSelectionMode, stale, type SelectionTarget } from "./selection-ui";
import { setupRunUI, setClassicActivity } from "./agent-run-ui";
import { liveActivity } from "./chat-activity";
import { setupChat, chatRef, chatEpoch, beginChatTurn, setChatBusy, setReviewLock, reloadChat } from "./chat-ui";
import {
  diagnostic,
  initLocale,
  language,
  liveText,
  localizeStatic,
  onLanguageChange,
  setLanguage,
  t,
} from "./i18n";
const $ = (id) => document.getElementById(id);
initLocale();
localizeStatic(document);
// Separate model credentials from editor-wide preferences. The fixed native
// command and toolbar/menu all open the same dialog without touching a key.
function openPreferences() {
  const panel=$("preferences") as HTMLDialogElement;
  if(panel.open)return;
  // Do not discard another modal's pending work to satisfy a keyboard shortcut.
  if(document.querySelector("dialog[open]"))return;
  panel.showModal();
  ($("language") as HTMLSelectElement).focus();
}
$("openPreferences")?.addEventListener("click",openPreferences);
(window as any).onEditorPreferences?.(openPreferences);
window.addEventListener("keydown",event=>{
  if((event.ctrlKey||event.metaKey)&&!event.shiftKey&&!event.altKey&&event.key===","){
    event.preventDefault();openPreferences();
  }
});
const languageSelect = $("language") as HTMLSelectElement;
languageSelect.value = language();
languageSelect.onchange = () =>
  setLanguage(languageSelect.value === "ru" ? "ru" : "en", true);
const syncNativeLanguage = () => void call("uiLanguage", language());
syncNativeLanguage();
onLanguageChange(syncNativeLanguage);
setupProfiles();
const config=providerConfig;
$("expandAgent").onclick = () => {
  const button = $("expandAgent");
  button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") !== "true"));
};
const thread=$("agentThread");
let followReply=true;
thread.addEventListener("scroll",()=>{followReply=thread.scrollHeight-thread.scrollTop-thread.clientHeight<60;},{passive:true});
function revealLatestAgentReply() {
  if(followReply)requestAnimationFrame(()=>{if(followReply)thread.scrollTop=thread.scrollHeight;});
}
const autoRun = setupRunUI(()=>({...config(),...chatRef()}));
let planTarget:SelectionTarget|null=null, reviewId:string|undefined;
function turnId(){
  if(typeof crypto.randomUUID==="function")return crypto.randomUUID();
  const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
  const h=Array.from(b,v=>v.toString(16).padStart(2,"0")).join("");return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join("-");
}
let manualId="",reviewRun="",stoppingId="",cancelledId="",activityTimer:ReturnType<typeof setTimeout>;
function pollActivity(id:string,epoch:number){
  clearTimeout(activityTimer);
  const poll=async()=>{
    if(id!==manualId||epoch!==chatEpoch())return;
    if(!document.hidden){try{
      const data=await call("agentActivity",{runId:id});
      if(id===manualId&&epoch===chatEpoch()&&Array.isArray(data?.events))liveActivity(data.events,data.phase);
    }catch{/* The answer/stop IPC is authoritative; polling is optional. */}}
    if(id===manualId&&epoch===chatEpoch())activityTimer=setTimeout(poll,230);
  };
  activityTimer=setTimeout(poll,50);
}
async function refreshCompletedActivity(id:string,epoch:number){
 if(!id)return;
 try{const data=await call("agentActivity",{runId:id});if(epoch===chatEpoch()&&(!manualId||manualId===id)&&Array.isArray(data?.events))liveActivity(data.events,data.phase);}catch{}
}
$("classicStop").onclick=async()=>{
 const id=manualId, epoch=chatEpoch();if(!id||stoppingId===id)return;
 stoppingId=id;$("classicStop").disabled=true;
 try{const result=await call("cancelAgentTurn",{runId:id});if(epoch!==chatEpoch()||id!==manualId)return;
   if(result?.cancelled===true){cancelledId=id;activeReply=()=>t("Response stopped.");liveText($("reply"),activeReply);}
   else if(result?.error)liveText($("reply"),()=>diagnostic(result.error));
 }catch(e){if(epoch===chatEpoch()&&manualId===id)liveText($("reply"),()=>diagnostic(e));}
 finally{if(stoppingId===id)stoppingId="";if(manualId===id)$("classicStop").disabled=false;}
};
onSelection(()=>{
  if(!planTarget||sameTarget(planTarget,captureSelection()))return;
  const previousId=reviewId;
  planTarget=null;reviewId=undefined;
  $("apply").hidden=$("discard").hidden=$("plan").hidden=true;
  setReviewLock(false);$("ask").disabled=false;$("task").disabled=false;
  if(previousId)void call("dismissPlan",{reviewId:previousId}).then(()=>reloadChat()).catch(e=>{liveText($("reply"),()=>diagnostic(e));});
  activeReply=()=>t("Object changed. Review a new plan before applying.");
  liveText($("reply"),activeReply);
});
let activeReply: () => string = () => "";
$("ask").onclick = async () => {
  if (manualId || !$("prompt").value.trim()) return;
  if ($("task").value === "auto") return autoRun.start($("prompt").value.trim());
  const scoped=$("task").value==="selected", target=scoped?scopeReady():null;
  if(scoped&&(!target||!await confirmedTarget(target))){
    activeReply=()=>t(target?stale().error:"Selection changed. Choose the target for this draft.");
    liveText($("reply"),activeReply);return;
  }
  planTarget=null;reviewId=undefined;
  const epoch=chatEpoch(),runId=turnId(),draft=$("prompt").value;
  followReply=true;manualId=runId;reviewRun="";cancelledId="";stoppingId="";$("classicStop").disabled=false;
  const autoApply=$("autoApply").checked===true;
  beginChatTurn();setChatBusy(true);
  setReviewLock(false);
  setClassicActivity(true);pollActivity(runId,epoch);
  $("task").disabled = true;
  $("discard").hidden = $("apply").hidden = true;
  $("ask").disabled = true;
  $("plan").hidden = true;
  $("question").hidden = false;
  $("question").textContent = draft;
  $("prompt").value="";$("prompt").dispatchEvent(new Event("input",{bubbles:true}));
  const showReply = (render) => {
    activeReply = render;
    liveText($("reply"), render);
    revealLatestAgentReply();
  };
  showReply(()=>"");
  try {
    const result = await call("ask", {
      ...config(),...chatRef(),runId,autoApply,
      ...(scoped?{target}:{}),
      design: ["game","starter"].includes($("task").value),
      starterTemplate: $("task").value === "starter",
      repairOnce: $("repairOnce").checked,
      prompt: draft,
    });
    if(epoch!==chatEpoch()||manualId!==runId)return;
    if(Array.isArray(result.events))liveActivity(result.events,result.cancelled?"cancelled":result.error?"failed":result.applied||!result.actions?.length?"done":"review");
    if(result.cancelled||cancelledId===runId){showReply(()=>t("Response stopped."));return;}
    if(result.applied===true){
      if(!$("prompt").value.trim())resetSelectionDraft();setReviewLock(false);
      showReply(()=>[result.message,t("Applied · Undo to revert")].filter(Boolean).join("\n"));return;
    }
    if(scoped&&(!sameTarget(target,captureSelection())||!result.error&&result.actions?.length&&!result.reviewId)){
      showReply(()=>t("Object changed. Review a new plan before applying."));return;
    }
    showReply(() =>
      result.error
        ? diagnostic(result.error)
        : result.message +
          (result.repaired
            ? "\n" + t("Corrected after one validation retry.")
            : ""),
    );
    if (result.error){if(!$("prompt").value)$("prompt").value=draft;$("prompt").dispatchEvent(new Event("input"));return;}
    reviewRun=runId;
    if(!$("prompt").value.trim())resetSelectionDraft();
    planTarget=target;reviewId=result.reviewId;
    if(result.actions.length && chatRef().conversation && !reviewId){
      showReply(()=>t("Object changed. Review a new plan before applying."));return;
    }
    setReviewLock(!!result.actions.length);
    liveText($("summary"), () =>
      t("Review actions ({count})  ›", { count: result.actions.length }),
    );
    const labels = {
      create: "Create",
      set: "Change",
      delete: "Delete",
      restore: "Restore",
      restore_edit: "Undo object edit",
      play: "Start playback",
      stop: "Stop playback",
    };
    liveText($("actions"), () =>
      result.actions
        .map(
          (a, i) =>
            i +
            1 +
            ". " +
            t(labels[a.op] || a.op) +
            " " +
            (a.kind ? t(a.kind) : a.id ? "#" + a.id : "") +
            "  " +
            JSON.stringify(a),
        )
        .join("\n"),
    );
    liveText($("apply"), () =>
      t(result.replace ? "Replace scene" : "Apply plan"),
    );
    $("plan").open = false;
    $("discard").hidden =
      $("apply").hidden =
      $("plan").hidden =
        !result.actions.length;
  } catch (e) {
    if(epoch===chatEpoch()&&manualId===runId)showReply(() => cancelledId===runId?t("Response stopped."):diagnostic(e));
  } finally {
    if(epoch===chatEpoch()&&manualId===runId){
      clearTimeout(activityTimer);
      await refreshCompletedActivity(runId,epoch);
      await reloadChat();
      if(epoch===chatEpoch()&&manualId===runId){
        manualId="";
        setClassicActivity(false);setChatBusy(false);
        $("task").disabled = false;
        $("ask").disabled = !$("apply").hidden;
      }
    }
  }
};
$("apply").onclick = async () => {
  const scopedTarget=planTarget,id=reviewId,epoch=chatEpoch();
  if($("apply").hidden||$("apply").disabled||(chatRef().conversation&&!id)||scopedTarget&&(!id||!await confirmedTarget(scopedTarget))||epoch!==chatEpoch())return;
  $("apply").disabled=$("discard").disabled=true;
  try{
    const r=id?await call("apply",{reviewId:id}):await call("apply");if(epoch!==chatEpoch())return;
    planTarget=null;reviewId=undefined;const previous=activeReply;
    activeReply=()=>previous()+"\n"+(r.error?diagnostic(r.error):t("Applied · Undo to revert"));
    liveText($("reply"),activeReply);revealLatestAgentReply();
    $("discard").hidden=$("apply").hidden=$("plan").hidden=true;
    setReviewLock(false);$("ask").disabled=false;await refreshCompletedActivity(reviewRun,epoch);await reloadChat();
  }catch(e){if(epoch===chatEpoch())liveText($("reply"),()=>diagnostic(e));}
  finally{if(epoch===chatEpoch())$("apply").disabled=$("discard").disabled=false;}
};
const repair = document.createElement("button");
repair.id = "mcpRepair";
repair.type = "button";
repair.hidden = true;
liveText(repair, () => t("Repair Tersivo entry"));
$("snippet").before(repair);
let repairMode = "",
  connectionGeneration = 0;
const clearRepair = () => {
  repairMode = "";
  repair.hidden = true;
};
$("bridge").addEventListener("close", () => {
  ++connectionGeneration;
  clearRepair();
});
const verification=setupMcpVerification();
$("mcp").onclick = () => {
  ++connectionGeneration;
  clearRepair();
  for(const id of connectionButtons)$(id).disabled=false;
  liveText($("snippet"),()=>"");
  $("bridge").showModal();verification.opened();
};
const connectionButtons = [
  "test",
  "codex",
  "opencode",
  "claude",
  "copy",
  "copyCodex",
  "mcpRepair",
];
for (const button of connectionButtons)
  $(button).onclick = async () => {
    const mode = button === "mcpRepair" ? repairMode : button;
    if (!mode) return;
    const generation = ++connectionGeneration;
    clearRepair();
    liveText($("snippet"), () => t("Checking…"));
    for (const id of connectionButtons) $(id).disabled = true;
    try {
      const r = await call("connect", mode);
      if (generation !== connectionGeneration) return;
      verification.refresh();
      liveText($("snippet"), () =>
        r.code === "bridge" && Number.isInteger(r.count)
          ? t(
              "Bridge self-check passed: {count} tools · live state received. No external client was verified by this test.",
              { count: r.count },
            )
          : diagnostic(r.message || r.error),
      );
      if (
        typeof r.repair === "string" &&
        /^(?:codex|opencode)-repair:[a-f0-9]{20}$/.test(r.repair)
      ) {
        repairMode = r.repair;
        repair.hidden = false;
      }
    } catch (e) {
      if (generation === connectionGeneration)
        liveText($("snippet"), () => diagnostic(e));
    } finally {
      if (generation === connectionGeneration)
        for (const id of connectionButtons) $(id).disabled = false;
    }
  };
$("exportGame").onclick = () => {
  liveText($("result"), () => "");
  $("publish").showModal();
};
const exportTargets=["web","win","android-project","android-apk"];
for (const target of exportTargets)
  $(target).onclick = async () => {
    liveText($("result"), () => t("Building…"));
    exportTargets.forEach(id=>$(id).disabled=true);
    try {
      const r = await call("export", target);
      liveText($("result"), () =>
        r.error ? diagnostic(r.error) : r.entry || t("Cancelled"),
      );
    } finally {
      exportTargets.forEach(id=>$(id).disabled=false);
    }
  };

const refreshTask = () => {
  refreshSelectionMode();
  const scoped = $("task").value === "selected";
  const design = $("task").value === "game";
  const starter = $("task").value === "starter";
  const auto = $("task").value === "auto";
  $("prompt").placeholder = t(
    scoped ? "Describe a change to this object" : auto ? "Describe an edit and how to verify it" : starter ? "Describe a starter game to replace the scene" : design
      ? "Describe the game, its controls and goal"
      : "Describe an edit or ask a question",
  );
  $("repairOnce").parentElement.hidden=scoped||auto;
  $("composerMore").hidden=scoped;
  $("sharing").textContent = t(
    scoped ? "Shares prompt, object and nearby scene metadata" : auto ? "Shares prompt + scene metadata" : starter ? "Shares prompt" : "Shares scene + prompt",
  );
};

$("task").onchange = () => { refreshTask(); autoRun.select(); };
onLanguageChange(refreshTask);
refreshTask();

$("discard").onclick = async () => {
  const id=reviewId,epoch=chatEpoch();
  if($("discard").hidden||$("discard").disabled)return;
  $("apply").disabled=$("discard").disabled=true;
  try{
    if(id){const r=await call("dismissPlan",{reviewId:id});if(epoch!==chatEpoch())return;if(r?.error){liveText($("reply"),()=>diagnostic(r.error));return;}}
    $("discard").hidden=$("apply").hidden=$("plan").hidden=true;
    planTarget=null;reviewId=undefined;activeReply=()=>t("Plan dismissed. No changes applied.");
    liveText($("reply"),activeReply);revealLatestAgentReply();setReviewLock(false);$("ask").disabled=false;await reloadChat();
  }catch(e){if(epoch===chatEpoch())liveText($("reply"),()=>diagnostic(e));}
  finally{if(epoch===chatEpoch())$("apply").disabled=$("discard").disabled=false;}
};
setupChat(()=>{
  clearTimeout(activityTimer);manualId="";reviewRun="";stoppingId="";cancelledId="";
  planTarget=null;reviewId=undefined;activeReply=()=>"";liveText($("reply"),activeReply);resetSelectionDraft();
  setClassicActivity(false);$("task").disabled=false;$("ask").disabled=false;$("apply").disabled=$("discard").disabled=false;
  $("task").value="edit";refreshTask();autoRun.select();
});
