import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {profilePresets,profileUuid,trustedEndpoint,type Profile,type ProfileState} from "./profile-data";

// No project, MCP or transfer/export path contains this file. Only ordinary settings
// live here. Secret storage is injected and must be the same OS-user vault on restart.
type Entry=Profile&{slots:string[];legacy:string[]};
type RecordSet={v:1;profiles:Entry[];activeId:string;teamIds:string[];teamEnabled:boolean};
type Vault=(name:string,value?:string|null)=>unknown;
function cleanProfile(raw:any):Profile {
 if(!raw||!profileUuid(raw.id)||typeof raw.name!=="string"||!raw.name.trim()||raw.name.length>64||
    !Object.hasOwn(profilePresets,raw.provider)||typeof raw.model!=="string"||!raw.model.trim()||raw.model.length>160||
    /[\x00-\x1f\x7f]/.test(raw.name+raw.model)||!["Chat","Anthropic","Responses"].includes(raw.format))
    throw Error("Enter a profile name, a model ID and a supported API format.");
 return {id:raw.id,name:raw.name.trim(),provider:raw.provider,url:trustedEndpoint(raw.url),format:raw.format,model:raw.model.trim()};
}
function checked(raw:any):RecordSet {
 if(raw?.v!==1||!Array.isArray(raw.profiles)||!raw.profiles.length||raw.profiles.length>32||
    !Array.isArray(raw.teamIds)||raw.teamIds.length>3||typeof raw.teamEnabled!=="boolean")throw Error();
 const profiles=raw.profiles.map((x:any)=>{
   const p=cleanProfile(x);
   for(const a of [x.slots,x.legacy])if(!Array.isArray(a)||a.length>32||a.some(u=>trustedEndpoint(u)!==u)||new Set(a).size!==a.length)throw Error();
   return {...p,slots:[...x.slots],legacy:[...x.legacy]};
 });
 const ids=new Set(profiles.map(p=>p.id)), imported=profiles.flatMap(p=>p.legacy);
 if(!ids.has(raw.activeId)||ids.size!==profiles.length||new Set(imported).size!==imported.length||new Set(raw.teamIds).size!==raw.teamIds.length||
   raw.teamIds.some(id=>!ids.has(id)||id===raw.activeId)||(!raw.teamIds.length&&raw.teamEnabled))throw Error();
 return {v:1,profiles,activeId:raw.activeId,teamIds:[...raw.teamIds],teamEnabled:raw.teamEnabled};
}
export function createProfileStore(directory:string,access:Vault){
 const file=path.join(directory,"model-profiles-v1.json");let db:RecordSet|undefined;
 function save(next:RecordSet){
   const valid=checked(next), tmp=file+"."+randomUUID()+".tmp";
   fs.mkdirSync(directory,{recursive:true,mode:0o700});
   const target=fs.lstatSync(file,{throwIfNoEntry:false});
   if(target&&(!target.isFile()||target.isSymbolicLink()))throw Error("Model profiles could not be saved.");
   try {fs.writeFileSync(tmp,JSON.stringify(valid),{flag:"wx",mode:0o600});fs.renameSync(tmp,file);}catch{throw Error("Model profiles could not be saved.");}
   finally{fs.rmSync(tmp,{force:true});}
   db=valid;
 }
 function init(migration?:any){
   if(db)return;
   const stat=fs.lstatSync(file,{throwIfNoEntry:false});
   if(stat){try{if(!stat.isFile()||stat.size>256*1024)throw Error();db=checked(JSON.parse(fs.readFileSync(file,"utf8")));return;}catch{throw Error("Cannot read model profiles. The existing file was not overwritten.");}}
   const imported:Entry[]=[],claimed=new Set<string>();
   for(const [provider,[defUrl,defModel,defFormat="Chat"]] of Object.entries(profilePresets)){
     const raw=migration?.configs?.[provider];
     if(!raw&&provider!==migration?.activeProvider)continue;
     try {const p=cleanProfile({id:randomUUID(),provider,name:provider,url:raw?.url??defUrl,model:raw?.model??defModel,format:raw?.format??defFormat});
       // Exactly one migrated profile owns an old endpoint-only slot. Other profiles are independent.
       imported.push({...p,slots:[],legacy:claimed.has(p.url)?[]:[p.url]});claimed.add(p.url);
     }catch{/* Ignore a malformed old provider preference without changing any OS entries. */}
   }
   if(!imported.length){const [url,model]=profilePresets.DeepSeek;
     imported.push({id:randomUUID(),name:"DeepSeek",provider:"DeepSeek",url,model,format:"Chat",slots:[],legacy:[url]});}
   save({v:1,profiles:imported,activeId:(imported.find(p=>p.provider===migration?.activeProvider)||imported[0]).id,teamIds:[],teamEnabled:false});
 }
 function row(id:string){init();const p=db!.profiles.find(x=>x.id===id);if(!p)throw Error("Model profile not found.");return p;}
 const site=(p:Entry,url:string)=>p.legacy.includes(url)?url:"profile-v1:"+p.id+"\n"+url;
 function state():ProfileState{init();return {profiles:db!.profiles.map(cleanProfile),activeId:db!.activeId,teamIds:[...db!.teamIds],teamEnabled:db!.teamEnabled};}
 function config(id:string){const {name,model,url,format}=row(id);return {name,model,url,format,profileId:id};}
 function readKey(url:string,id:string){const p=row(id);if(p.url!==trustedEndpoint(url))throw Error("Model profile endpoint changed. Try again.");return String(access(site(p,p.url))||"");}
 function activate(next:RecordSet,id:string){
   const old=next.activeId;
   if(old!==id){
     if(next.teamIds.includes(id)&&next.profiles.some(x=>x.id===old))next.teamIds=next.teamIds.map(x=>x===id?old:x);
     else next.teamEnabled=false; // A new recipient is not implicitly enrolled in an existing team.
   }
   next.activeId=id;next.teamIds=next.teamIds.filter(x=>x!==id);if(!next.teamIds.length)next.teamEnabled=false;
 }
 function action(op:string,a:any={}){
   if(op==="profilesInit"){init(a);return state();}
   init();const next=structuredClone(db!);
   if(op==="profilesState")return state();
   if(op==="profileKeyStatus"){const p=row(a.id),saved=!!readKey(p.url,a.id);return {saved,unavailable:!saved&&p.slots.includes(p.url)};}
   if(op==="profileForget"){
     const p=row(a.id);access(site(p,p.url),null);const n=next.profiles.find(x=>x.id===p.id)!;n.slots=n.slots.filter(url=>url!==p.url);save(next);return {saved:false};
   }
   if(op==="profileSelect"){row(a.id);activate(next,a.id);}
   else if(op==="profileTeam"){
     if(!Array.isArray(a.ids)||a.ids.length>3||a.ids.some(id=>typeof id!=="string"||id===next.activeId||!next.profiles.some(x=>x.id===id))||
       new Set(a.ids).size!==a.ids.length||typeof a.enabled!=="boolean"||(a.enabled&&!a.ids.length))throw Error("Select up to three other profiles for the team.");
     next.teamIds=[...a.ids];next.teamEnabled=a.enabled;
   }
   else if(op==="profileSave"){
     const p=cleanProfile(a.profile),idx=next.profiles.findIndex(x=>x.id===p.id);
     if(a.key!=null && (typeof a.key!=="string"||!a.key.length||Buffer.byteLength(a.key)>2400||/[\r\n\x00]/.test(a.key)))throw Error("Enter a valid single-line API key.");
     if(idx<0&&next.profiles.length>=32)throw Error("Model profile limit reached.");
     const entry:Entry={...p,slots:idx<0?[]:next.profiles[idx].slots,legacy:idx<0?[]:next.profiles[idx].legacy};
     if(a.key&&!entry.slots.includes(p.url)){
       if(entry.slots.length>=32)throw Error("Endpoint limit reached. Create a new profile.");entry.slots.push(p.url);
     }
     if(idx<0)next.profiles.push(entry);else {if(entry.url!==next.profiles[idx].url)next.teamEnabled=false;next.profiles[idx]=entry;}
     activate(next,p.id);
     const old=db!;save(next);
     try{if(a.key)access(site(entry,p.url),a.key);}catch(e){save(old);throw e;}
     return state();
   }
   else if(op==="profileDelete"){
     const p=row(a.id);if(next.profiles.length<=1)throw Error("Keep at least one model profile.");
     if(a.confirm!==true)throw Error("Confirm profile and key removal.");
     for(const url of new Set([...p.slots,...p.legacy]))access(site(p,url),null);
     next.profiles=next.profiles.filter(x=>x.id!==p.id);next.teamIds=next.teamIds.filter(x=>x!==p.id);
     activate(next,next.activeId===p.id?next.profiles[0].id:next.activeId);
   }
   else throw Error("Unknown profile operation.");
   save(next);return state();
 }
 return {state,config,readKey,action};
}
