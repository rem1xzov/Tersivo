/** Public, nonsecret profile metadata shared by the editor and main process. */
export const profilePresets:Record<string,[string,string,string?]>={
 DeepSeek:["https://api.deepseek.com/chat/completions","deepseek-flash"],
 Qwen:["https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions","qwen-plus"],
 OpenAI:["https://api.openai.com/v1/responses","gpt-5-mini","Responses"],
 Anthropic:["https://api.anthropic.com/v1/messages","claude-sonnet-4-6","Anthropic"],
 Gemini:["https://generativelanguage.googleapis.com/v1beta/openai/chat/completions","gemini-3-flash-preview"],
 Kimi:["https://api.moonshot.ai/v1/chat/completions","kimi-k3.1-pro"],
 GLM:["https://api.z.ai/api/paas/v4/chat/completions","glm-5.4"],
 Custom:["http://127.0.0.1:1234/v1/chat/completions",""],
};
export type Profile={id:string;name:string;provider:string;url:string;format:string;model:string};
export type ProfileState={profiles:Profile[];activeId:string;teamIds:string[];teamEnabled:boolean};
export const profileUuid=(s:unknown):s is string=>typeof s==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
export function trustedEndpoint(raw:string) {
 if(typeof raw!=="string"||raw.length>2048)throw Error("Invalid endpoint");
 let u:URL;try{u=new URL(raw);}catch{throw Error("Invalid endpoint");}
 if(u.username||u.password||u.search||u.hash||!(u.protocol==="https:"||(u.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(u.hostname))))
   throw Error("Use HTTPS or local HTTP without embedded credentials or query");
 return u.href;
}
