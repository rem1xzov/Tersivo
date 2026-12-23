const $ = (id) => document.getElementById(id);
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
const config = () =>
  Object.fromEntries(
    ["url", "model", "format"].map((k) => [k, $(k).value.trim()]),
  );
function status(text) {
  $("status").textContent = text;
}
async function credential(key?) {
  const res = await call("key", { url: config().url, key });
  status(res.error || (res.saved ? "Key saved in system keyring" : "No saved key"));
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
$("ask").onclick = async () => {
  if (!$("prompt").value.trim()) return;
  $("discard").hidden = $("apply").hidden = true;
  $("ask").disabled = true;
  $("plan").hidden = true;
  $("question").hidden = false;
  $("question").textContent = $("prompt").value;
  $("reply").textContent =
    $("task").value === "game"
      ? "Designing a game…"
      : "Reading the scene and waiting for the model…";
  try {
    const result = await call("ask", {
      ...config(),
      design: $("task").value === "game",
      repairOnce: $("repairOnce").checked,
      prompt: $("prompt").value,
    });
    $("reply").textContent =
      result.error ||
      result.message +
        (result.repaired ? "\nCorrected after one validation retry." : "");
    if (result.error) return;
    $("prompt").value = "";
    $("summary").textContent =
      "Review " + result.actions.length + " actions  ›";
    $("actions").textContent = result.actions
      .map(
        (a, i) =>
          i +
          1 +
          ". " +
          a.op +
          " " +
          (a.kind || "#" + a.id) +
          "  " +
          JSON.stringify(a),
      )
      .join("\n");
    $("apply").textContent = result.replace ? "Replace scene" : "Apply plan";
    $("plan").open = false;
    $("discard").hidden =
      $("apply").hidden =
      $("plan").hidden =
        !result.actions.length;
  } finally {
    $("ask").disabled = false;
  }
};
$("apply").onclick = async () => {
  const r = await call("apply");
  $("reply").textContent += "\n" + (r.error || "Applied · Undo to revert");
  $("discard").hidden = $("apply").hidden = true;
};
$("mcp").onclick = async () => {
  $("bridge").showModal();
  const s = await call("state");
  $("snippet").textContent = s.lastMcp
    ? "Last MCP request · " + new Date(s.lastMcp).toLocaleTimeString()
    : "No MCP requests this session";
};
for (const button of ["test", "codex", "opencode", "claude", "copy"])
  $(button).onclick = async () => {
    $("snippet").textContent = "Checking…";
    $(button).disabled = true;
    try {
      const r = await call("connect", button);
      $("snippet").textContent = r.message || r.error;
    } finally {
      $(button).disabled = false;
    }
  };
$("exportGame").onclick = () => {
  $("result").textContent = "";
  $("publish").showModal();
};
for (const target of ["web", "win"])
  $(target).onclick = async () => {
    $("result").textContent = "Building…";
    $("web").disabled = $("win").disabled = true;
    try {
      const r = await call("export", target);
      $("result").textContent = r.error || r.entry || "Cancelled";
    } finally {
      $("web").disabled = $("win").disabled = false;
    }
  };

$("task").onchange = () => {
  const design = $("task").value === "game";
  $("prompt").placeholder = design
    ? "Describe a collection game"
    : "Describe an edit or ask a question";
  $("sharing").textContent = design ? "Shares prompt" : "Shares scene + prompt";
};

$("discard").onclick = () => {
  $("discard").hidden = $("apply").hidden = $("plan").hidden = true;
  $("reply").textContent = "Plan dismissed. No changes applied.";
};
