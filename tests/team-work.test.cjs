const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),os=require('node:os'),path=require('node:path'),fs=require('node:fs');
const out=fs.mkdtempSync(path.join(os.tmpdir(),'tersivo-team-'));
require('esbuild').buildSync({stdin:{resolveDir:path.resolve(__dirname,'../src'),loader:'ts',contents:'export * from "./team-work";export * from "./turn-activity";export * from "./autonomous-provider";'},bundle:true,format:'cjs',platform:'node',external:['koffi'],outfile:out+'/runtime.cjs'});
const {teamRoster,consultTeam,compactTeamScene,createTurnActivity,requestPlan}=require(out+'/runtime.cjs');
test.after(()=>fs.rmSync(out,{force:true,recursive:true}));
test('No hidden team; per-run roster and lead must match the elected native team',()=>{
 const s={activeId:'lead',teamEnabled:true,teamIds:['a','b','c']},native={state:()=>s,config:id=>({profileId:id,model:id,url:'https://example.com/v1'})};
 assert.deepEqual(teamRoster({},native),[]); const arg={teamEnabled:true,profileId:'lead',teamIds:s.teamIds};
 assert.deepEqual(teamRoster(arg,native).map(x=>x.profileId),s.teamIds);
 for(const teamIds of [['a'],['a','b','d'],['a','a','c'],['a','b','c','d']])assert.throws(()=>teamRoster({...arg,teamIds},native));
 assert.throws(()=>teamRoster({...arg,profileId:'nope'},native));
});
test('Three scoped HTTP consultations use distinct endpoint credentials, no previous conversation/scripts/keys; replies available to one lead',async(t)=>{
 const s=http.createServer(),requests=[];
 s.on('request',async(req,res)=>{
   try{let b='';for await(const c of req)b+=c;const id=req.url.slice(1),body=JSON.parse(b);
   requests.push({id,key:req.headers.authorization,b});
   assert.equal(req.headers.authorization,'Bearer private-'+id);assert(!b.includes('private-'));assert(!b.includes('unexpected script'));assert.equal(body.model,id);
   res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({suggestion:'Advice-'+id+' [private-'+id+']'})}}]}));
   }catch(e){res.statusCode=500;res.end();}});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>{s.closeAllConnections();s.close()});
 const url=id=>'http://127.0.0.1:'+s.address().port+'/'+id;
 const make=id=>({profileId:id,format:'Chat',url:url(id),model:id});
 const rows=[{id:7,name:'Oak private-B',kind:'Model',p:[1,0,0],script:'unexpected script'},{id:8,name:'different',kind:'Floor'}];
 const subset=compactTeamScene(rows,7);assert.equal(subset.length,1);const events=[];
 const result=await consultTeam(['A','B','C'].map(make),'request private-A private-Lead',subset,new AbortController().signal,
  requestPlan,
  i=>events.push(i),(u,id)=>{assert.equal(u,url(id));return 'private-'+id;},make('Lead'));
 assert.equal(requests.length,3);assert.deepEqual(events,[0,1,2]);assert.equal(result.length,3);
 assert.deepEqual(result.map(x=>x.role),['layout','gameplay','validation']);assert(!JSON.stringify(result).includes('private-'));
 for(const x of requests)assert.equal(JSON.parse(JSON.parse(x.b).messages.at(-1).content).objects[0].id,7);
});
test('Stop aborts all workers; malformed advice stops peers and never produces partial team result',async()=>{
 const make=id=>({profileId:id,url:id}),workers=['a','b','c'].map(make);
 for(const stop of [false,true]){
   let arrived=0;const ac=new AbortController(),signals=[];
   const p=consultTeam(workers,'task',[],ac.signal,async (cfg,k,data,signal)=>{
    arrived++;signals.push(signal);
    if(!stop && cfg.profileId==='b')return {suggestion:''};
    return new Promise((ok,no)=>{signal.addEventListener('abort',()=>no(Error('aborted')),{once:true})});
   },()=>{},()=>'',make('lead'));
   assert.equal(arrived,3);if(stop)ac.abort();await assert.rejects(p);assert(signals.every(x=>x.aborted));
 }
});
test('Timeline is scoped to the matching active conversation and suppresses late events after Stop',()=>{
 const led=createTurnActivity(),ref={abort:new AbortController(),pair:'p'};
 led.start(ref,'a');led.add(ref,'scene_read');led.add(ref,'model_request');
 assert.equal(led.read('b',()=>true).phase,'idle');assert.equal(led.read('a',()=>false).phase,'idle');
 ref.abort.abort();led.finish(ref,'cancelled');led.add(ref,'apply_edits');
 assert.deepEqual(led.read('a',()=>true).events.map(x=>x.op),['scene_read','model_request']);
 assert.equal(led.read('a',()=>true).phase,'cancelled');
});
