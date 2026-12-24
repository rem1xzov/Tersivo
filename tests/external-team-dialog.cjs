const assert=require("node:assert/strict");
module.exports=async function testExternalTeamDialog(browser,modal,js){
 const p=await browser.newPage();
 try{
  await p.setContent('<!doctype html><textarea id="prompt"></textarea><button id="ask">Send</button><button id="agentDockTab">Agent</button><select id="task"><option value="edit">Edit</option><option value="selected">Selection</option></select>'+modal);
  await p.evaluate(()=>{window.team={phase:"idle"};window.sent=0;document.querySelector("#ask").onclick=()=>window.sent++;
    window.call=async(op,a)=>{if(op==="mcpEvidence")return {external:[],registrations:[]};if(op!=="mcpTeam")throw Error(op);
      if(a.action==="start"){window.team={phase:"open",id:"demo",readers:0,notes:[],brief:a.brief};}
      if(a.action==="copy")return {prompt:"team_brief: demo",copied:false};
      if(a.action==="close")window.team={phase:"idle"};
      return window.team;};});
  await p.addScriptTag({content:js});
  await p.evaluate(()=>{window.setLanguage("ru");document.querySelector("#bridge").showModal();window.verify.opened();});
  await p.locator('#mcpTeamPanel summary').click();await p.locator('#mtBrief').fill("Расставь деревья");await p.locator('#mtStart').click();
  await p.waitForFunction(()=>!document.querySelector("#mtOpen").hidden);
  assert.match(await p.locator('#mtTask').innerText(),/Расставь/);
  await p.locator('#mtCopy').click();assert.equal(await p.locator('#mtClip').inputValue(),"team_brief: demo");
  await p.evaluate(()=>{window.team.readers=2;window.team.notes=[{name:"A",note:"У входа оставить тропу"},{name:"B",note:"Не выбранная заметка"}];});
  await p.waitForFunction(()=>document.querySelectorAll('#mtNotes input').length===2);
  assert.equal(await p.locator('#mtImport').isDisabled(),true);
  await p.locator('#mtNotes input').first().check();await p.evaluate(()=>{document.querySelector('#prompt').value='Мой черновик';});
  await p.locator('#mtImport').click();await p.waitForFunction(()=>!document.querySelector('#bridge').open);
  const output=await p.locator('#prompt').inputValue();assert.match(output,/Мой черновик/);assert.match(output,/Расставь деревья/);assert.match(output,/A: У входа оставить тропу/);assert(!output.includes("Не выбранная"));assert.equal(await p.evaluate(()=>window.sent),0);
  console.log("External team dialog PASS: Russian invite, two peer notes, explicit selection, preserve draft, no automatic model call (fixture IPC).");
 }finally{await p.close();}
};
