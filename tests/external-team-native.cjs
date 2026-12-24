const assert=require("node:assert/strict");
// Invoked by the actual unpacked/downloadable desktop smoke on Windows and Linux.
// Client is disposable Playwright test's MCP SDK connection, not a paid CLI/model.
module.exports=async function externalTeamNative(page,client){
 const ipc=(op,a)=>page.evaluate(([op,a])=>window.call(op,a),[op,a]);
 const remote=async(name,args={})=>{const r=await client.callTool({name,arguments:args});return {error:!!r.isError,data:JSON.parse(r.content[0].text)};};
 const before=await remote("scene_query",{limit:1});const id=(await ipc("mcpTeam",{action:"start",brief:"Review walking space near the door."})).id;
 assert.equal(typeof id,"string");
 try{
  const args={invitation:id}, brief=await remote("team_brief",args);
  assert(!brief.error);assert.equal(brief.data.revision,before.data.revision);
  const readonly=await remote("create",{kind:"Cube"});assert(readonly.error);assert.match(readonly.data.error,/paused/);
  const suggestion=await remote("team_contribute",{...args,note:"Leave space in front of the door."});assert.deepEqual(suggestion,{error:false,data:{accepted:true,applied:false}});
  const actual=await ipc("mcpTeam",{action:"status"});assert.equal(actual.notes.length,1);assert.equal(actual.readers,1);assert.equal(actual.notes[0].note,"Leave space in front of the door.");
  assert.equal((await remote("scene_query",{limit:1})).data.revision,before.data.revision);
 }finally{await ipc("mcpTeam",{action:"close",id});}
 assert((await remote("team_brief",{invitation:id})).error);console.log("PASS installed editor: invite → real stdio brief + reply, reject live edit, no scene mutation, revoke.");
};
