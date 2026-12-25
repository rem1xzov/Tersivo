// Actual packaged editor IPC. No real paid provider credentials or remote models.
const http=require('node:http'),assert=require('node:assert/strict');
module.exports=async function(ipc){
 const before=(await ipc('state')).objects;
 const markerName='Bridge finish zone';
 const exit={op:'create',kind:'Cube',name:markerName,p:[2,.5,0],trigger:{when:'enter',radius:1,finish:'win'}};
 let value={message:'Added the win zone.',actions:[exit]},wire;
 const srv=http.createServer(async(req,res)=>{const chunks=[];for await(const chunk of req)chunks.push(chunk);wire=JSON.parse(Buffer.concat(chunks).toString());res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(value)}}]}))});
 await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)});
 const cfg={url:'http://127.0.0.1:'+srv.address().port+'/game',format:'Chat',model:'local-fixture',prompt:'Build a timed crossing with a finish zone.',design:true,autoApply:true};
 const rows=async()=>(await ipc('state')).objects;
 try{
   const r=await ipc('ask',cfg);assert.equal(r.applied,true,JSON.stringify(r));assert.equal(r.replace,false);
   assert(JSON.parse(wire.messages.at(-1).content).scene.objects.length);
   const live=await rows();assert.equal(live.length,before.length+1);assert.deepEqual(live.filter(x=>x.name!==markerName),before);
   assert.equal(live.find(x=>x.name===markerName).trigger.finish,'win');await ipc('undo');assert.deepEqual(await rows(),before);
   value={layout:'route',title:'Route',message:'Reach the gate.',player:'#aaffbb',floor:'#334455',speed:4,checkpoints:[
     {name:'Key',x:-2,z:0,color:'#ffaa00',objective:'Find key'},{name:'Gate',x:2,z:0,color:'#4455ff',objective:'Finish'}]};
   assert((await ipc('ask',cfg)).error);assert.deepEqual(await rows(),before);
   const starter=await ipc('ask',{...cfg,starterTemplate:true});assert.equal(starter.replace,true);assert.equal(starter.applied,false);
   assert.equal(JSON.parse(wire.messages.at(-1).content).scene,undefined);assert.deepEqual(await rows(),before);
   assert((await ipc('apply',{reviewId:starter.reviewId})).ok);assert((await rows()).some(x=>x.name==='Gate'));
   await ipc('undo');assert.deepEqual(await rows(),before);
 }finally{srv.closeAllConnections();await new Promise(r=>srv.close(r));}
 console.log('PASS editor Generate: general goal on existing scene, legacy starter requires Review despite Auto, Undo restores both.');
};
