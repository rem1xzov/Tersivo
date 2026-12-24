// Four independently configured, real HTTP endpoints on loopback; no production providers or keys.
const http=require('node:http'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
module.exports=async function(ipc,tool){
 const old=await ipc('profilesState'),orig=await ipc('chatState'),base=await tool('state'),models=['lead','layout','logic','qa'],ids=models.map(()=>randomUUID());
 const requests=[],chat=await ipc('chatNew',{projectId:orig.projectId});
 const srv=http.createServer(async(req,res)=>{
  try{
   let raw='';for await(const b of req)raw+=b;const wire=JSON.parse(raw),id=req.url.slice(1),task=JSON.parse(wire.messages.at(-1).content);
   requests.push({id,wire,task});assert.equal(wire.model,id);
   const payload=id==='lead'?{message:'Combined the three recommendations.',actions:[{op:'create',kind:'Cube',name:'Team '+task.teamNotes.map(n=>n.suggestion).join('-')}]}
   :{suggestion:id};res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(payload)}}]}));
  }catch{res.statusCode=500;res.end();}
 });await new Promise(r=>srv.listen(0,'127.0.0.1',r));const made=[];
 try{
  for(const [i,name] of models.entries()){
   const profile={id:ids[i],name,provider:'Custom',format:'Chat',model:name,url:'http://127.0.0.1:'+srv.address().port+'/'+name};
   const changed=await ipc('profileSave',{profile});assert(!changed.error,JSON.stringify(changed));made.push(ids[i]);
  }
  await ipc('profileSelect',{id:ids[0]});const team=await ipc('profileTeam',{ids:ids.slice(1),enabled:true});assert.equal(team.teamEnabled,true);
  const a={profileId:ids[0],teamIds:ids.slice(1),teamEnabled:true,autoApply:true,runId:'native-team-test',prompt:'Add one cube.',conversation:{chatId:chat.activeId,projectId:chat.projectId}};
  const r=await ipc('ask',a);assert.equal(r.applied,true,JSON.stringify(r));assert.equal(requests.length,4);assert.equal(requests.at(-1).id,'lead');
  assert.equal((await tool('state')).objects.filter(x=>x.name==='Team layout-logic-qa').length,1);const events=(await ipc('chatState')).messages.at(-1).events;
  assert.equal(events.filter(x=>x.op==='team_consult').length,3);assert.equal(events.filter(x=>x.op==='model_request').length,1);
  for(const req of requests.filter(x=>x.id!=='lead')){assert.equal(req.wire.messages.length,2);assert(req.task.objects.length<=16);assert(!('teamNotes' in req.task));}
  await tool('undo');assert.deepEqual((await tool('state')).objects,base.objects);
 }finally{
  await ipc('profileSelect',{id:old.activeId});await ipc('profileTeam',{ids:old.teamIds,enabled:old.teamEnabled});
  for(const id of made)await ipc('profileDelete',{id,confirm:true});
  await ipc('chatDelete',{id:chat.activeId,projectId:chat.projectId});await ipc('chatSelect',{id:orig.activeId,projectId:orig.projectId});
  srv.closeAllConnections();await new Promise(r=>srv.close(r));
 }console.log('PASS: native four-profile team via actual HTTP; three read-only advisors -> lead -> Auto -> one Undo.');
};
