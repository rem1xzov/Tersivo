import { trustedEndpoint } from "./profile-data";

// Transport only. Callers own their instructions, validation, retry and edit permissions.
type Format = "Chat" | "Responses" | "Anthropic";
type Message = { role: "user" | "assistant"; content: string };
type Usage = { inputTokens: number; outputTokens: number };
type Options = {
  planner?: { thinking?: "enabled" | "disabled"; jsonMode?: boolean };
  system: string; user: string; history?: Message[]; signal?: AbortSignal;
  inputBytes: number; outputTokens: number; timeoutMs: number;
  key: (url: string, profileId?: string) => string | undefined;
  onUsage?: (usage: Usage | null) => void;
};
type Config = {url: string; model: string; format: Format; profileId?: string};
export class InvalidPlanResponse extends Error {}
export function usageOf(result): Usage | null {
  const u = result?.usage;
  if (!u) return null;
  const inputTokens = u.input_tokens ?? u.prompt_tokens;
  const outputTokens = u.output_tokens ?? u.completion_tokens;
  return [inputTokens,outputTokens].every(n => Number.isSafeInteger(n) && n >= 0)
    ? {inputTokens,outputTokens} : null;
}

// Chat compatibility alone does not imply support for provider extensions.
function plannerOptions(url: string, model: string, opts: Options["planner"]) {
  const target = new URL(url);
  if (!opts || target.origin !== "https://api.deepseek.com" ||
      !/^\/(v1\/)?chat\/completions\/?$/.test(target.pathname) ||
      !/^deepseek-(?:v4-)?(?:flash|pro)$/.test(model)) return {};
  return {
    thinking: { type: opts.thinking === "enabled" ? "enabled" : "disabled" },
    ...(opts.jsonMode === false ? {} : { response_format: { type: "json_object" } }),
  };
}

function requestBody(format: Format, url: string, model: string, o: Options, prior: Message[]) {
  const messages = [...prior,{role:"user",content:o.user}];
  switch (format) {
    case "Anthropic": return {model,system:o.system,max_tokens:o.outputTokens,messages};
    case "Responses": return {model,instructions:o.system,input:prior.length?messages:o.user,max_output_tokens:o.outputTokens,store:false};
    case "Chat": return {model,...plannerOptions(url,model,o.planner),[new URL(url).hostname==="api.openai.com"?"max_completion_tokens":"max_tokens"]:o.outputTokens,
      messages:[{role:"system",content:o.system},...messages]};
    default: throw Error("Unknown provider format.");
  }
}

// The editor asks for a single text plan and cannot resume tool turns.
// Refusals and tool requests are terminal, not JSON errors to retry.
function blockedTurn(format: Format, data: any) {
  const choice = data?.choices?.[0];
  switch (format) {
    case "Chat":
      return ["tool_calls","function_call","content_filter"].includes(choice?.finish_reason)
        || !!choice?.message?.refusal || !!choice?.message?.function_call
        || !!choice?.message?.tool_calls?.length
        || (Array.isArray(choice?.message?.content) && choice.message.content.some(p => p?.type === "refusal"));
    case "Anthropic":
      return ["refusal","tool_use","pause_turn"].includes(data?.stop_reason)
        || (Array.isArray(data?.content) && data.content.some(p => ["tool_use","server_tool_use"].includes(p?.type)));
    case "Responses":
      return Array.isArray(data?.output) && data.output.some(item =>
        item?.type === "function_call" ||
        (Array.isArray(item?.content) && item.content.some(p => p?.type === "refusal")));
  }
}

// A provider can stop mid-plan even when its visible prefix parses as JSON.
// Do not salvage or apply any such prefix. Missing finish metadata remains
// supported by compatible providers; explicit limits/failure are never success.
function incomplete(format: Format, data:any) {
  switch(format) {
    case "Chat": return ["length","max_tokens"].includes(data?.choices?.[0]?.finish_reason);
    case "Anthropic": return ["max_tokens","model_context_window_exceeded"].includes(data?.stop_reason);
    case "Responses": return ["incomplete","failed","cancelled","in_progress","queued"].includes(data?.status)
      || (Array.isArray(data?.output) && data.output.some(item=>item?.type==="message" && item?.status != null && item.status !== "completed"));
  }
}
function visibleText(format: Format, data: any) {
  function textParts(parts: unknown, type: string) {
    return Array.isArray(parts) ? parts.flatMap(part => part?.type===type && typeof part.text==="string" ? [part.text] : []).join("") : "";
  }
  switch(format) {
    case "Anthropic": return textParts(data?.content,"text");
    case "Responses": return Array.isArray(data?.output) ? data.output.flatMap(item =>
      item?.type==="message" && (!item.role || item.role==="assistant") ? [textParts(item.content,"output_text")] : []).join("") : "";
    case "Chat": {
      const content = data?.choices?.[0]?.message?.content;
      return typeof content==="string" ? content : textParts(content,"text");
    }
  }
}

export async function requestProviderJSON(config: Config, options: Options) {
  const url = trustedEndpoint(config.url), model = config.model?.trim();
  if (!model || model.length>160) throw Error("Enter a model and request");
  const prior = [...(options.history ?? [])];
  let body: string;
  // Drop only oldest complete history pairs. Never trim away instructions, the current
  // request, a task's permission scope or its fixed acceptance criteria.
  while (true) {
    body = JSON.stringify(requestBody(config.format,url,model,options,prior));
    if (Buffer.byteLength(body)<=options.inputBytes) break;
    if (!prior.length) throw Error("Provider context exceeds its size budget.");
    prior.splice(0,2);
  }

  options.signal?.throwIfAborted();
  const headers: Record<string,string> = {"Content-Type":"application/json"};
  const key = options.key(url,config.profileId);
  if(config.format==="Anthropic") {
    headers["anthropic-version"]="2023-06-01";
    if(key) headers["x-api-key"]=key;
  } else if(key) headers.Authorization="Bearer "+key;
  const timeout=AbortSignal.timeout(options.timeoutMs);
  const signal=options.signal ? AbortSignal.any([options.signal,timeout]) : timeout;
  const response = await fetch(url,{headers,method:"POST",body,redirect:"error",signal});
  if (!response.ok) {
    await response.body?.cancel().catch(()=>{});
    throw Error("Provider HTTP "+response.status+" — check endpoint, model, key and quota");
  }
  // Count streamed bytes; content-length is optional and a compatible server may
  // ignore max_tokens. Never report raw HTTP bodies, provider diagnostics or keys.
  const chunks: Buffer[] = [];
  let size=0;
  if(!response.body)throw new InvalidPlanResponse("Provider returned no usable text.");
  for await (const part of response.body as any) {
    signal.throwIfAborted();
    if ((size+=part.byteLength)>196608) throw Error("Provider response exceeds its size budget.");
    chunks.push(Buffer.from(part));
  }
  signal.throwIfAborted();
  let data;
  try { data=JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new InvalidPlanResponse("Provider returned invalid response JSON."); }
  const usage=usageOf(data);
  options.onUsage?.(usage);
  const reportedOutput=data?.usage?.output_tokens ?? data?.usage?.completion_tokens;
  if(Number.isSafeInteger(reportedOutput) && reportedOutput>options.outputTokens) throw Error("Provider exceeded the requested output limit.");
  if(blockedTurn(config.format,data)) throw Error("Provider did not finish the plan response.");
  if(incomplete(config.format,data)) {
    const budget = config.format !== "Responses" || data.incomplete_details?.reason === "max_output_tokens";
    throw Error("Provider did not finish the plan response." +
      (budget ? " Output or context budget exhausted. Shorten the task or disable thinking." : ""));
  }
  const text=visibleText(config.format,data);
  if(!text || text.length>48000) throw new InvalidPlanResponse("Provider returned no usable text.");
  try {
    const raw=text.trim();
    const fenced=/^`{3}(?:json)?\s*([\s\S]*?)\s*`{3}$/i.exec(raw);
    const plan=JSON.parse(fenced?fenced[1]:raw);
    if(!plan || typeof plan!=="object" || Array.isArray(plan)) throw Error();
    return plan;
  } catch { throw new InvalidPlanResponse("Provider returned invalid plan JSON."); }
}
