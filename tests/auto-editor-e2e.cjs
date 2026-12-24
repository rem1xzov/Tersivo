// Runs against actual packaged renderer -> Electron IPC -> scene; all model endpoints are local fixtures.
const http=require('node:http'),assert=require('node:assert/strict');
module.exports=async function(ipc,tool){
 const base=await tool('state'),prior=await ipc('chatState'),chat=await ipc('chatNew',{projectId:prior.projectId});
 let started,release;const replies={make:{message:'Placing oak',actions:[{op:'create',kind:'Cube',name:'auto-smoke'}]},play:{message:'Start?',actions:[{op:'play'}]}};
 const srv=http.createServer(async(req,res)=>{let b='';for await(const s of req)b+=s;const input=JSON.parse(JSON.parse(b).messages.at(-1).content);
   if(input.request.startsWith('wait')){started?.();await new Promise(r=>release=r);}
   res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(input.request==='control'?replies.play:replies.make)}}]}));
 });await new Promise(r=>srv.listen(0,'127.0.0.1',r));
 try{
  const args={url:'http://127.0.0.1:'+srv.address().port+'/team-fixture',model:'fixture',format:'Chat',conversation:{projectId:chat.projectId,chatId:chat.activeId},autoApply:true};
  const applied=await ipc('ask',{...args,prompt:'make it',runId:'auto-native'});assert.equal(applied.applied,true,JSON.stringify(applied));assert.equal((await tool('state')).count,base.count+1);
  assert.deepEqual((await ipc('agentActivity',{runId:'auto-native'})).events.map(e=>e.op),['scene_read','model_request','plan_check','apply_edits']);
  assert.equal((await ipc('cancelAgentTurn',{runId:'auto-native'})).cancelled,false);
  assert((await ipc('apply',{reviewId:applied.reviewId})).error);await tool('undo');assert.deepEqual((await tool('state')).objects,base.objects);
  const control=await ipc('ask',{...args,prompt:'control',runId:'auto-control'});assert.equal(control.applied,false);assert.equal((await tool('state')).playing,false);await ipc('dismissPlan',{reviewId:control.reviewId});
  for(const stale of [false,true]){
   const ready=new Promise(r=>started=r);const runId='auto-'+stale;const late=ipc('ask',{...args,prompt:'wait '+stale,runId});
   await Promise.race([ready,new Promise((_,no)=>{const timer=setTimeout(()=>no(Error('No native fixture request')),6000);timer.unref();})]);
   assert.equal((await ipc('agentActivity',{runId})).phase,'running');
   if(stale)await tool('create',{kind:'Group',name:'separate human edit'});
   else{assert.equal((await ipc('cancelAgentTurn',{runId:'other'})).cancelled,false);assert.equal((await ipc('cancelAgentTurn',{runId})).cancelled,true);}
   release();const r=await late;
   if(stale){assert(r.error);assert.equal((await tool('state')).count,base.count+1);await tool('undo');}
   else assert(r.cancelled);
   assert.deepEqual((await tool('state')).objects,base.objects);
  }
  console.log('PASS: native per-turn Auto/Undo, real activity, play control review, stale scene and HTTP Stop fencing.');
 }finally{release?.();await ipc('chatDelete',{id:chat.activeId,projectId:chat.projectId});await ipc('chatSelect',{id:prior.activeId,projectId:prior.projectId});srv.closeAllConnections();await new Promise(r=>srv.close(r));}
};
