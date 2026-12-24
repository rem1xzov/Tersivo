// Production renderer, controlled IPC fixture. The engine's mutation/abort/credential
// behavior is tested separately; this checks what a person can see and click.
const assert=require("node:assert/strict"),path=require("node:path"),{pathToFileURL}=require("node:url");
module.exports=async function(browser){
 const page=await browser.newPage({locale:"ru",viewport:{width:940,height:600},reducedMotion:"reduce"}),errors=[];
 page.on("pageerror",e=>errors.push(String(e)));
 await page.addInitScript(()=>{
  window.asks=[];window.cancelled=[];let finish,phase="idle";
  const record=()=>[{op:"scene_read",at:123},{op:"model_request",at:300,detail:"NOT FOR DISPLAY"}];
  window.call=async(op,a)=>{
   if(op==="viewState")return a==="1"?{token:"1",unchanged:true}:{token:"1",revision:1,snapshot:{objects:[],assets:[],errors:[],collisions:[],project:"Fixture",native:true,platform:"linux",dirty:false,playing:false,count:0,undo:false,redo:false,frame:0,game:null}};
   if(op==="ask"){window.asks.push(a);phase="running";
    if(a.prompt==="wait")return new Promise(ok=>finish=ok);
    phase=a.autoApply?"done":"review";return {message:"План",actions:[{op:"create",kind:"Cube"}],events:record(),...(a.autoApply?{applied:true}:{reviewId:"fixture"})};
   }
   if(op==="agentActivity")return {phase,events:record()};
   if(op==="cancelAgentTurn"){window.cancelled.push(a.runId);phase="cancelled";finish({cancelled:true,events:record(),actions:[]});return {cancelled:true};}
   if(op==="dismissPlan"){phase="done";return {ok:true};}
   if(op==="report")throw Error(String(a));
   return {};
  };
 });
 await page.goto(pathToFileURL(path.resolve(__dirname,"../index.html")).href);
 await page.click("#agentDockTab");await page.click("#expandAgent");
 assert(!await page.locator("#autoApply").isChecked());
 await page.fill("#prompt","manual");await page.click("#ask");await page.waitForSelector("#apply");await page.click("#discard");
 await page.check("#autoApply");await page.fill("#prompt","auto");await page.click("#ask");
 await page.waitForFunction(()=>document.querySelector("#reply").textContent.includes("Отмен"));
 assert(await page.locator("#apply").isHidden());assert(await page.locator("#discard").isHidden());
 assert.deepEqual(await page.evaluate(()=>window.asks.map(a=>a.autoApply)),[false,true]);
 await page.fill("#prompt","wait");await page.click("#ask");await page.waitForSelector("#classicStop");
 assert(await page.locator("#ask").isHidden());assert(await page.locator("#workingLabel").isVisible());
 assert.equal(await page.locator("#workingLabel span").evaluate(e=>getComputedStyle(e).animationName),"none");
 await page.click("#liveActivity summary");assert(await page.locator("#liveActivity li").count()===2);
 assert(!await page.locator("#liveActivity").textContent().then(s=>s.includes("NOT FOR DISPLAY")));
 await page.click("#classicStop");await page.waitForFunction(()=>document.querySelector("#reply").textContent==="Ответ остановлен.");
 await page.waitForSelector("#classicStop",{state:"hidden"});assert(await page.locator("#ask").isVisible());assert(await page.locator("#apply").isHidden());
 assert.deepEqual(await page.evaluate(()=>window.cancelled),[await page.evaluate(()=>window.asks[2].runId)]);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),940);
 assert.deepEqual(errors,[]);await page.close();console.log("PASS manual review, Auto applies without review, real Stop IPC, sanitized timeline, reduced motion");
};
