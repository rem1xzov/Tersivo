const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),os=require("node:os"),{randomUUID}=require("node:crypto");
const {buildSync}=require("esbuild");
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"tersivo-profiles-test-"));
const mod=path.join(tmp,"store.cjs");buildSync({entryPoints:[path.resolve(__dirname,"../src/profile-store.ts")],platform:"node",bundle:true,outfile:mod});
const {createProfileStore}=require(mod);
function fixture(){
 const dir=fs.mkdtempSync(path.join(tmp,"profile-"));
 const slots=new Map();
 function vault(k,v){if(v===null)slots.delete(k);else if(v!==undefined)slots.set(k,v);else return slots.get(k)||"";}
 return {dir,slots,vault,open:()=>createProfileStore(dir,vault)};
}
const entry=(name,url)=>({id:randomUUID(),name,provider:"Custom",url,model:name+"-model",format:"Chat"});
test("two agents on one URL have different credentials after restart; selecting, team membership, blank save and explicit forget",()=>{
 const f=fixture(),u="http://127.0.0.1:7777/fixture",a=entry("A",u),b=entry("B",u),k1=randomUUID(),k2=randomUUID();
 let s=f.open();s.action("profilesInit");s.action("profileSave",{profile:a,key:k1});s.action("profileSave",{profile:b,key:k2});
 s.action("profileTeam",{ids:[a.id],enabled:true});assert.equal(s.state().activeId,b.id);
 s=f.open();assert.equal(s.state().activeId,b.id);assert.equal(s.readKey(u,b.id),k2);assert.equal(s.readKey(u,a.id),k1);assert.deepEqual(s.state().teamIds,[a.id]);assert(s.state().teamEnabled);
 s.action("profileSelect",{id:a.id});assert.deepEqual(s.state().teamIds,[b.id]);assert(s.state().teamEnabled);
 const saved=s.action("profileSave",{profile:a});assert.equal(s.readKey(u,a.id),k1);
 for(const publicData of [saved,s.config(a.id),s.action("profileKeyStatus",{id:b.id}),fs.readFileSync(path.join(f.dir,"model-profiles-v1.json"),"utf8")]){
   assert(!JSON.stringify(publicData).includes(k1));assert(!JSON.stringify(publicData).includes(k2));
 }
 s.action("profileForget",{id:a.id});assert.equal(f.open().readKey(u,a.id),"");assert.equal(s.readKey(u,b.id),k2);
 s.action("profileDelete",{id:b.id,confirm:true});assert(!f.slots.size);assert.equal(f.open().state().teamEnabled,false);
});
test("legacy prefs recover old OS slot exactly once without copying keys into the profile file or a sibling",()=>{
 const f=fixture(),u="https://example.test/compat",key=randomUUID();f.vault(u,key);
 const s=f.open(),state=s.action("profilesInit",{activeProvider:"Qwen",configs:{Qwen:{url:u,model:"qwen-old",format:"Chat"}}});
 const orig=state.profiles.find(p=>p.provider==="Qwen");assert.equal(orig.model,"qwen-old");assert.equal(s.readKey(u,orig.id),key);
 const b=entry("custom",u);s.action("profileSave",{profile:b});assert.equal(s.readKey(u,b.id),"");
 s.action("profileForget",{id:b.id});assert.equal(s.readKey(u,orig.id),key);
 const restarted=f.open();assert.equal(restarted.action("profilesInit",{activeProvider:"DeepSeek"}).activeId,b.id);
 assert(!fs.readFileSync(path.join(f.dir,"model-profiles-v1.json"),"utf8").includes(key));
});
test("different endpoint never receives old credential; reverting endpoint recovers it; delete explicitly clears all owned slots",()=>{
 const f=fixture(),s=f.open(),a=entry("A","https://one.test/a"),burl="https://two.test/b",key=randomUUID();
 s.action("profileSave",{profile:a,key});assert.throws(()=>s.readKey(burl,a.id),/endpoint changed/);
 s.action("profileSave",{profile:{...a,url:burl}});assert.equal(s.readKey(burl,a.id),"");assert.throws(()=>s.readKey(a.url,a.id),/endpoint changed/);
 s.action("profileSave",{profile:a});assert.equal(s.readKey(a.url,a.id),key);
 assert.throws(()=>s.action("profileDelete",{id:a.id}),/Confirm/);assert.equal(s.readKey(a.url,a.id),key);
 s.action("profileDelete",{id:a.id,confirm:true});assert(!f.slots.size);
});
test("broken or locked OS keyring never falls back to plaintext, selections and keys don't move on failed save",()=>{
 const f=fixture(),a=entry("A","http://localhost:9090/v1");const key=randomUUID();
 const s=createProfileStore(f.dir,(n,v)=>{if(v)throw Error("Locked");return f.vault(n,v);});const old=s.state();
 assert.throws(()=>s.action("profileSave",{profile:a,key}),/Locked/);assert.deepEqual(f.open().state(),old);
 assert(!fs.readFileSync(path.join(f.dir,"model-profiles-v1.json"),"utf8").includes(key));
});
test("no disabling TLS for remote hosts, no duplicate members and corrupted metadata is not overwritten",()=>{
 const f=fixture(),s=f.open(),a=entry("A","http://remote.test/path");assert.throws(()=>s.action("profileSave",{profile:a}),/HTTPS/);
 const u=entry("B","https://example.test/x");s.action("profileSave",{profile:u});
 assert.throws(()=>s.action("profileTeam",{ids:[u.id],enabled:true}),/three/);
 assert.throws(()=>s.action("profileTeam",{ids:[randomUUID()],enabled:true}),/three/);
 const meta=path.join(f.dir,"model-profiles-v1.json");fs.writeFileSync(meta,"invalid");
 assert.throws(()=>f.open().state(),/not overwritten/);assert.equal(fs.readFileSync(meta,"utf8"),"invalid");
});
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
