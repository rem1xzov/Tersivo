// Exercise the exact modal/controller the renderer uses, with real Project-backed
// validation/save and isolated selection guards instead of an Electron IPC process.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),es=require("esbuild"),{chromium}=require("playwright");
(async()=>{
  const {Project,core,tmp}=await require("./project-test.cjs").setup();
  const project=new Project(core);let browser;
  try{
    const checkFile=path.join(tmp,"checker.cjs");
    es.buildSync({stdin:{resolveDir:path.resolve("src"),contents:'export {initialize} from "./simulation";export {checkScriptDraft} from "./script-check-client";'},bundle:true,platform:"node",loader:{".d.ts":"text"},outfile:checkFile,logLevel:"error"});
    const checker=require(checkFile);await checker.initialize();
    const ui=es.buildSync({stdin:{resolveDir:path.resolve("src"),contents:'import {setupScriptEditor} from "./script-editor";import {initLocale} from "./i18n";initLocale();Object.assign(window,{setupScriptEditor});'},bundle:true,platform:"browser",write:false,logLevel:"error"}).outputFiles[0].text;
    browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:["--enable-unsafe-swiftshader"]});
    const page=await browser.newPage({locale:"ru",viewport:{width:940,height:600}}),errors=[];
    page.on("pageerror",e=>errors.push(String(e)));
    const html=fs.readFileSync("index.html","utf8").match(/<dialog id="code"[\s\S]*?<\/dialog>/)[0];
    await page.setContent('<button id="editScript">Edit logic</button>'+html);
    await page.addStyleTag({path:"src/script-editor.css"});
    await page.addScriptTag({content:ui});
    const id=2,target={projectId:"project",sceneId:"level",revision:1,objectId:id};let source="";
    await page.exposeFunction("request",(op,a)=>{if(op==="validateScript")return checker.checkScriptDraft(project.scene.rows(),id,a.script,path.resolve(process.env.TERSIVO_OUT||"out","script-check-worker.js"));throw Error(op);});
    await page.exposeFunction("saveScriptFixture",(a,s)=>{assert.deepEqual(a,target);project.scene.run("set",{id,script:s});source=s;return {ok:true};});
    await page.evaluate(a=>{window.call=window.request;window.validSelection=true;window.lastSource="";window.setupScriptEditor({target:()=>a,confirmed:async()=>window.validSelection,name:()=>"Cube #2",source:()=>window.lastSource,save:async(t,s)=>{const r=await window.saveScriptFixture(t,s);window.lastSource=s;return r;},stale:()=>"Object changed"});},target);
    await page.locator("#editScript").click();assert.equal(await page.locator("#checkScript").innerText(),"Проверить скрипт");
    await page.locator("#source").fill('const value: number = "text";');await page.locator("#checkScript").click();await page.locator('#scriptCheckStatus[data-state="warn"]').waitFor();
    assert.match(await page.locator("#scriptIssues").innerText(),/TS2322/);assert.equal(source,"");
    await page.locator("#scriptIssues button").first().click();assert.equal(await page.locator("#source").evaluate(el=>el.selectionStart),6);
    const bad='self.p[0] = ;';await page.locator("#source").fill(bad);await page.locator("#saveScript").click();await page.locator('#scriptCheckStatus[data-state="failed"]').waitFor();assert.equal(source,"");
    await page.locator("#source").fill('if(game.pressed("KeyE")) self.p[0]=4;');await page.locator("#checkScript").click();await page.locator('#scriptCheckStatus[data-state="ok"]').waitFor();
    await page.locator("#saveScript").click();await page.locator("#code").waitFor({state:"hidden"});assert.match(source,/game.pressed/);project.play();project.active.game.keys.add("KeyE");project.tick(.016);assert.equal(project.active.rows().find(o=>o.id===id).p[0],4);project.stop();assert.equal(project.scene.rows().find(o=>o.id===id).p[0],0);
    await page.locator("#editScript").click();await page.locator("#source").fill('const n: number = "warn";');await page.locator("#saveScript").click();await page.locator('#scriptCheckStatus[data-state="warn"]').waitFor();assert.match(source,/game.pressed/);
    await page.locator("#saveScript").click();await page.locator("#code").waitFor({state:"hidden"});assert.match(source,/warn/);
    await page.locator("#editScript").click();await page.locator("#source").fill('game.damage(1);');await page.evaluate(()=>window.validSelection=false);await page.locator("#saveScript").click();await page.locator('#scriptCheckStatus[data-state="failed"]').waitFor();assert.match(source,/warn/);
    assert.deepEqual(errors,[]);console.log("PASS manual script editor in Russian: real TypeScript line/column diagnostics, no silent save on error/type warning, explicit warning override, preview behavior, Stop restore and stale-target guard.");
  }finally{await browser?.close();project.close();fs.rmSync(tmp,{force:true,recursive:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
