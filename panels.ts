import { setupMcpVerification } from "./mcp-verification-ui";
import { captureSelection, scopeReady, confirmedTarget, sameTarget, onSelection, resetSelectionDraft, refreshSelectionMode, stale, type SelectionTarget } from "./selection-ui";
import { setupRunUI, setClassicActivity } from "./agent-run-ui";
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
const providers = {
  DeepSeek: ["https://api.deepseek.com/chat/completions", "deepseek-flash"],
  Qwen: [
    "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions",
    "qwen-plus",
  ],
  OpenAI: ["https://api.openai.com/v1/responses", "gpt-5-mini", "Responses"],
  Anthropic: [
    "https://api.anthropic.com/v1/messages",
    "claude-sonnet-4-6",
    "Anthropic",
  ],
  Gemini: [
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    "gemini-3-flash-preview",
  ],
  Kimi: ["https://api.moonshot.ai/v1/chat/completions", "kimi-k3.1-pro"],
  GLM: ["https://api.z.ai/api/paas/v4/chat/completions", "glm-5.4"],
  Custom: ["http://127.0.0.1:1234/v1/chat/completions", ""],
};
for (const name in providers) $("provider").add(new Option(name, name));
localizeStatic($("provider"));
const config = () =>
  Object.fromEntries(
    ["url", "model", "format"].map((k) => [k, $(k).value.trim()]),
  );
function status(text) {
  liveText($("status"), () => diagnostic(text));
}
async function credential(key?) {
  const res = await call("key", { url: config().url, key });
  status(
    res.error || (res.saved ? "Key saved in system keyring" : "No saved key"),
  );
  if (key === null) $("secret").value = "";
}
function select() {
  $("secret").value = "";
  const name = $("provider").value;
  const [url, model, format = "Chat"] = providers[name];
  const c = JSON.parse(localStorage.getItem("provider-" + name) || "null") || {
    url,
    model,
    format,
  };
  for (const k of ["url", "model", "format"]) $(k).value = c[k];
  credential();
}
$("provider").value = localStorage.getItem("activeProvider") || "DeepSeek";
$("provider").onchange = select;
$("url").onchange = () => credential();
$("forget").onclick = () => credential(null);
$("connect").onclick = async () => {
  const c = config();
  const res = await call("key", {
    url: c.url,
    key: $("secret").value.trim() || undefined,
  });
  if (res.error) return status(res.error);
  const name = $("provider").value;
  localStorage.setItem("provider-" + name, JSON.stringify(c));
  localStorage.setItem("activeProvider", name);
  $("secret").value = "";
  $("settings").close();
  $("current").textContent = c.model || name;
};
select();
$("current").textContent = config().model || $("provider").value;
$("current").onclick = () => {
  select();
  $("settings").showModal();
};
$("settings").onclose = () => {
  $("provider").value = localStorage.getItem("activeProvider") || "DeepSeek";
  $("secret").value = "";
  select();
};
$("expandAgent").onclick = () => {
  const button = $("expandAgent");
  button.setAttribute("aria-pressed", String(button.getAttribute("aria-pressed") !== "true"));
};
function revealLatestAgentReply() {
  requestAnimationFrame(() => {
    const thread = $("agentThread");
    const start = $("reply").getBoundingClientRect().top - thread.getBoundingClientRect().top;
    thread.scrollTop += start;
  });
}
const autoRun = setupRunUI(()=>({...config(),...chatRef()}));
let planTarget:SelectionTarget|null=null, reviewId:string|undefined;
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
  if (!$("prompt").value.trim()) return;
  if ($("task").value === "auto") return autoRun.start($("prompt").value.trim());
  const scoped=$("task").value==="selected", target=scoped?scopeReady():null;
  if(scoped&&(!target||!await confirmedTarget(target))){
    activeReply=()=>t(target?stale().error:"Selection changed. Choose the target for this draft.");
    liveText($("reply"),activeReply);return;
  }
  planTarget=null;reviewId=undefined;
  const epoch=chatEpoch();
  beginChatTurn();setChatBusy(true);
  setReviewLock(false);
  setClassicActivity(true);
  $("task").disabled = true;
  $("discard").hidden = $("apply").hidden = true;
  $("ask").disabled = true;
  $("plan").hidden = true;
  $("question").hidden = false;
  $("question").textContent = $("prompt").value;
  const designing = $("task").value === "game";
  const reply = () =>
    t(
      designing
        ? "Designing a game…"
        : "Reading the scene and waiting for the model…",
    );
  const showReply = (render) => {
    activeReply = render;
    liveText($("reply"), render);
    revealLatestAgentReply();
  };
  showReply(reply);
  try {
    const result = await call("ask", {
      ...config(),...chatRef(),
      ...(scoped?{target}:{}),
      design: $("task").value === "game",
      repairOnce: $("repairOnce").checked,
      prompt: $("prompt").value,
    });
    if(epoch!==chatEpoch())return;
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
    if (result.error) return;
    $("prompt").value = "";
    resetSelectionDraft();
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
    if(epoch===chatEpoch())showReply(() => diagnostic(e));
  } finally {
    if(epoch===chatEpoch()){
      await reloadChat();
      if(epoch===chatEpoch()){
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
    setReviewLock(false);$("ask").disabled=false;await reloadChat();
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
  const auto = $("task").value === "auto";
  $("prompt").placeholder = t(
    scoped ? "Describe a change to this object" : auto ? "Describe an edit and how to verify it" : design
      ? "Describe a collection game"
      : "Describe an edit or ask a question",
  );
  $("repairOnce").parentElement.hidden=scoped;
  $("sharing").textContent = t(
    scoped ? "Shares prompt, object and nearby scene metadata" : auto ? "Shares prompt + scene metadata" : design ? "Shares prompt" : "Shares scene + prompt",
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
  planTarget=null;reviewId=undefined;activeReply=()=>"";liveText($("reply"),activeReply);resetSelectionDraft();
  setClassicActivity(false);$("task").disabled=false;$("ask").disabled=false;$("apply").disabled=$("discard").disabled=false;
  $("task").value="edit";refreshTask();autoRun.select();
});
