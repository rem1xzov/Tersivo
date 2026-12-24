// The packaged editor + real Windows Credential Manager. Run only on a disposable
// Windows CI account; only UUID-named synthetic profile keys are written/removed.
const { _electron }=require("playwright"),assert=require("node:assert/strict"),os=require("node:os"),fs=require("node:fs"),path=require("node:path"),http=require("node:http"),{randomUUID}=require("node:crypto");
(async()=>{
 if(process.platform!=="win32"||!process.env.CI||!process.env.TERSIVO_EXE)throw Error("Requires disposable Windows CI and the packaged executable.");
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"tersivo-profile-check-")),appData=path.join(dir,"roaming"),ud=path.join(dir,"profile");
 fs.mkdirSync(appData,{recursive:true});fs.mkdirSync(ud,{recursive:true});
 const fakeKeys=[randomUUID(),randomUUID()],sent=[];let app,page;
 const server=http.createServer(async(req,res)=>{let buf="";for await(const data of req)buf+=data;
   sent.push({model:JSON.parse(buf).model,ok:fakeKeys.findIndex(x=>req.headers.authorization==="Bearer "+x)});
   res.setHeader("Content-Type","application/json");res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({message:"Profile smoke passed",actions:JSON.parse(buf).messages?.some(m=>String(m.content).includes("synthetic staged edit"))?[{op:"create",kind:"Cube",name:"Fixture cube"}]:[]})}}]}));});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));const url="http://127.0.0.1:"+server.address().port+"/"+randomUUID();
 async function open(){app=await _electron.launch({executablePath:process.env.TERSIVO_EXE,args:["--user-data-dir="+ud],env:{...process.env,APPDATA:appData},timeout:30000});
   page=await app.firstWindow();await page.locator("#tree button").first().waitFor();await page.waitForFunction(()=>document.querySelector("#profileEdit")?.options.length>0);
   if(!await page.locator("#current").isVisible())await page.click("#agentDockTab");
 }
 const ipc=(op,a)=>page.evaluate(([op,a])=>window.call(op,a),[op,a]);
 const check=async(n)=>{const s=await ipc("profilesState"),r=await ipc("ask",{profileId:s.activeId,prompt:"Synthetic profile routing check",repairOnce:false});
   assert(!r.error,r.error);assert.deepEqual(sent.at(-1),{model:"profile-fixture-"+n,ok:n});};
 try{
   await open();
   for(let i=0;i<2;i++){
     await page.click("#current");await page.click("#profileNew");await page.selectOption("#provider","Custom");await page.fill("#profileName","Worker "+i);
     await page.fill("#url",url);await page.fill("#model","profile-fixture-"+i);await page.fill("#secret",fakeKeys[i]);await page.click("#connect");await page.locator("#settings").waitFor({state:"hidden"});
   }
   const first=await ipc("profilesState"),a=first.profiles.find(p=>p.name==="Worker 0"),b=first.profiles.find(p=>p.name==="Worker 1");
   assert.equal(first.activeId,b.id);assert.equal((await ipc("profileKeyStatus",{id:b.id})).saved,true);
   const meta=path.join(await app.evaluate(({app})=>app.getPath("userData")),"model-profiles-v1.json");
   for(const k of fakeKeys)assert(!fs.readFileSync(meta,"utf8").includes(k),"Profile metadata must not contain credentials");
   await app.close();app=null;await open();await check(1);
   await page.selectOption("#profileQuick",a.id);await page.waitForFunction(id=>window.call("profilesState").then(s=>s.activeId===id),a.id);await check(0);
   const plan=await ipc("ask",{profileId:a.id,prompt:"one synthetic staged edit",repairOnce:false});
   assert(plan.reviewId,plan.error);assert((await ipc("profileSelect",{id:b.id})).error,"cannot change agents during active review");
   assert.equal((await ipc("profilesState")).activeId,a.id);assert((await ipc("dismissPlan",{reviewId:plan.reviewId})).ok);
   await page.click("#current");await page.click("#connect");await page.locator("#settings").waitFor({state:"hidden"});await check(0); // blank save retains existing key
   await page.click("#current");await page.click("#forget");await page.waitForFunction(id=>window.call("profileKeyStatus",{id}).then(s=>s.saved===false),a.id);
   await page.keyboard.press("Escape");assert.equal((await ipc("profileKeyStatus",{id:b.id})).saved,true);
   for(const p of [a,b])await ipc("profileDelete",{id:p.id,confirm:true});
   console.log("PASS installed Windows editor: UI creates 2 profiles on one endpoint, OS keys survive process restart + blank save, quick switch uses the selected credential; explicit forget is isolated.");
 }finally{
   try{if(app){for(const p of ((await ipc("profilesState")).profiles||[]).filter(p=>p.url===url))await ipc("profileDelete",{id:p.id,confirm:true});}}finally{if(app)await app.close();await new Promise(r=>server.close(r));fs.rmSync(dir,{recursive:true,force:true,maxRetries:12,retryDelay:200});}
 }
})().catch(err=>{console.error(err.message);process.exitCode=1;});
