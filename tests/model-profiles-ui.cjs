// Drive the actual profile editor and store under Chromium. The injected vault is a
// fixture; the packaged Windows CI test separately verifies the native OS keyring.
const assert=require("node:assert/strict"),path=require("node:path"),os=require("node:os"),fs=require("node:fs"),{buildSync}=require("esbuild"),{chromium}=require("playwright");
const root=path.resolve(__dirname,".."),tmp=fs.mkdtempSync(path.join(os.tmpdir(),"tersivo-profile-ui-"));
const nativeFile=path.join(tmp,"store.cjs");buildSync({entryPoints:[path.join(root,"src/profile-store.ts")],bundle:true,platform:"node",outfile:nativeFile});const {createProfileStore}=require(nativeFile);
const ui=buildSync({stdin:{contents:'import {setupProfiles,providerConfig} from "./profile-ui"; import {initLocale,localizeStatic} from "./i18n"; initLocale();localizeStatic(document);setupProfiles();window.getProfile=providerConfig;',resolveDir:path.join(root,"src")},write:false,bundle:true,platform:"browser"}).outputFiles[0].text;
let store;const keys=new Map();const reboot=()=>store=createProfileStore(tmp,(k,v)=>{if(v===null)keys.delete(k);else if(v!==undefined)keys.set(k,v);else return keys.get(k)||"";});
(async()=>{reboot();const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:["--no-sandbox"]});
try{const page=await browser.newPage();await page.exposeFunction("call",(op,a)=>{try{return store.action(op,a);}catch(e){return {error:e.message};}});
const html=fs.readFileSync(path.join(root,"index.html"),"utf8").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,"").replace(/<link[^>]*>/gi,"").replace('<div id="agent" hidden>','<div id="agent">');
await page.route("https://profile.test/**",r=>r.request().url().endsWith("/profile.js")?r.fulfill({contentType:"text/javascript",body:ui}):r.fulfill({contentType:"text/html",body:html}));
async function open(){await page.goto("https://profile.test/");await page.addScriptTag({url:"https://profile.test/profile.js"});await page.waitForFunction(()=>window.getProfile?.()?.profileId);}
await open();
for(const [name,provider,model,key] of [["My DeepSeek","DeepSeek","Test-A","fixture-A"],["My Qwen","Qwen","Test-B","fixture-B"]]){
 await page.click("#current");await page.click("#profileNew");await page.fill("#profileName",name);await page.selectOption("#provider",provider);assert.equal(await page.inputValue("#profileName"),name);await page.fill("#model",model);await page.fill("#secret",key);await page.click("#connect");await page.locator("#settings").waitFor({state:"hidden"});
}
const a=store.state().profiles.find(p=>p.name==="My DeepSeek"),b=store.state().profiles.find(p=>p.name==="My Qwen");assert.equal(store.readKey(b.url,b.id),"fixture-B");
await page.selectOption("#profileQuick",a.id);await page.waitForFunction(id=>window.getProfile().profileId===id,a.id);
await page.click("#current");await page.locator('#profileTeamMembers input[value="'+b.id+'"]').check();await page.waitForFunction(id=>window.getProfile().teamIds.includes(id),b.id);await page.keyboard.press("Escape");await page.check("#profileTeamEnabled");await page.waitForFunction(()=>window.getProfile().teamEnabled);
reboot();await open();const cfg=await page.evaluate(()=>window.getProfile());assert.equal(cfg.profileId,a.id);assert.equal(cfg.teamEnabled,true);assert.deepEqual(cfg.teamIds,[b.id]);assert.equal(store.readKey(a.url,a.id),"fixture-A");
await page.click("#current");assert.equal(await page.inputValue("#secret"),"");await page.click("#connect");await page.locator("#settings").waitFor({state:"hidden"});assert.equal(store.readKey(a.url,a.id),"fixture-A");
await page.click("#current");await page.click("#forget");await page.waitForFunction(()=>document.querySelector("#forget").disabled&&document.querySelector("#status").textContent.includes("No saved key"));assert.equal(store.readKey(a.url,a.id),"");assert.equal(store.readKey(b.url,b.id),"fixture-B");
console.log("PASS actual profile picker/settings with fixture vault: distinct saved keys, preference reload, no raw key returned, team consent, explicit removal.");
}finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
