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
  status(res.error || (res.saved ? "Key saved in Windows" : "No saved key"));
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
  $("apply").hidden = true;
  $("ask").disabled = true;
  $("reply").textContent = "Waiting for model…";
  try {
    const result = await call("ask", {
      ...config(),
      prompt: $("prompt").value,
    });
    $("reply").textContent =
      result.error ||
      result.message +
        "\n" +
        result.actions.map((a) => JSON.stringify(a)).join("\n");
    $("apply").hidden = !result.actions?.length;
  } finally {
    $("ask").disabled = false;
  }
};
$("apply").onclick = async () => {
  const r = await call("apply");
  $("reply").textContent = r.error || "Applied to scene.";
  $("apply").hidden = true;
};
$("mcp").onclick = async () => {
  const file = await call("mcp");
  const cfg = { command: "node", args: [file] };
  $("snippet").textContent =
    JSON.stringify({ mcpServers: { tersivo: cfg } }, null, 2) +
    '\n\nCodex CLI\ncodex mcp add tersivo -- node "' +
    file +
    '"\n\nClaude Code\nclaude mcp add --transport stdio tersivo -- node "' +
    file +
    '"\n\nOpenCode\n' +
    JSON.stringify(
      { mcp: { tersivo: { type: "local", command: ["node", file] } } },
      null,
      2,
    );
  $("bridge").showModal();
};
