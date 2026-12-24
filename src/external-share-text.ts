import {createHmac,randomBytes} from "node:crypto";
import {redact} from "./chat-memory";

// Block rather than silently send modified advice. Never look up a key on behalf of an MCP caller.
// Keep only process-local keyed fingerprints of credentials *already used/saved* by this editor.
// Maximum outbound field is 500 UTF-16 code units; even arbitrary short/local keys can match.
export function createShareGuard(){
 const pepper=randomBytes(32),limit=64;
 const fingerprints=new Map<string,{n:number,prefix:string}>();
 const digest=(s:string)=>createHmac("sha256",pepper).update(s,"utf16le").digest("base64");
 function remember(s:unknown){
  if(typeof s!=="string"||!s.length||s.length>500)return;
  const full=digest(s);fingerprints.delete(full);fingerprints.set(full,{n:s.length,prefix:digest(s.slice(0,8))});
  if(fingerprints.size>limit)fingerprints.delete(fingerprints.keys().next().value!);
 }
 function privateText(s:string){
  if(s.length>500)return true;
  if(redact(s)!==s)return true;
  // Also recognize common JWTs, Google keys and unlabelled GLM keyId.secret.
  if(/\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]{5,}\b|\bAIza[\w-]{30,}\b|\b[a-f\d]{28,}\.[A-Za-z\d_-]{12,}\b/.test(s))return true;
  if(!fingerprints.size)return false;
  const buckets=new Map<number,Map<string,Set<number>>>();
  for(const {n,prefix} of fingerprints.values()){
   if(n>s.length)continue;
   const width=Math.min(n,8),group=buckets.get(width)??new Map<string,Set<number>>(),sizes=group.get(prefix)??new Set<number>();
   sizes.add(n);group.set(prefix,sizes);buckets.set(width,group);
  }
  for(const [w,prefixes] of buckets){for(let i=0;i+w<=s.length;i++){
    const sizes=prefixes.get(digest(s.slice(i,i+w)));if(!sizes)continue;
    for(const n of sizes)if(i+n<=s.length&&fingerprints.has(digest(s.slice(i,i+n))))return true;
  }}
  return false;
 }
 return {remember,privateText};
}
export const externalShareGuard=createShareGuard();
