const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'tersivo-provider-contract-'));
const file=path.join(scratch,'provider.cjs');
require('esbuild').buildSync({stdin:{resolveDir:path.resolve(__dirname,'../src'),contents:'export {agent} from "./agent";export {requestPlan,InvalidPlanResponse} from "./autonomous-provider";'},bundle:true,format:'cjs',platform:'node',external:['electron','koffi'],outfile:file});
const {agent,requestPlan,InvalidPlanResponse}=require(file);
test.after(()=>fs.rmSync(scratch,{force:true,recursive:true}));
const cfg={format:'Chat',prompt:'Build a timed bridge crossing',model:'local-fixture',design:true};
const scene={objects:[{id:7,name:'Player bridge',kind:'Cube'}]};
const design={message:'A timed crossing.',actions:[{op:'create',kind:'Cube',name:'Start bell',trigger:{when:'enter',radius:1,clock:{seconds:20,label:'Time'}}},{op:'create',kind:'Cube',name:'Finish line',trigger:{when:'enter',radius:1,finish:'win'}}]};
const starter={message:'Pick a route.',layout:'ring',title:'Orbit',player:'#abcdef',prize:'#ffffaa',floor:'#334433',count:3,hazards:1,speed:4};
async function fixture(t,respond) {
 const packets=[],handlers=[];
 const srv=http.createServer(async(req,res)=>{const chunks=[];for await(const chunk of req)chunks.push(chunk);packets.push(JSON.parse(Buffer.concat(chunks).toString()));await respond(res,req,packets.at(-1));});
 await new Promise((ok,no)=>{srv.once('error',no);srv.listen(0,'127.0.0.1',ok)});
 t.after(async()=>{srv.closeAllConnections();await new Promise(r=>srv.close(r))});
 return {url:'http://127.0.0.1:'+srv.address().port+'/v1',packets};
}
const key=()=>'';const chat=content=>({choices:[{message:{content}}]});
test('Generate uses the current scene and validated game components; a provider cannot opt in to replacement, deletion, scripts or play',async t=>{
 let next=design;
 const {url,packets}=await fixture(t,res=>res.end(JSON.stringify(chat(JSON.stringify(next)))));
 const ask=extra=>agent({...cfg,url,...extra},scene,undefined,[],undefined,key);
 const plan=await ask();assert.equal(plan.replace,false);assert.deepEqual(plan.actions,design.actions);
 assert.deepEqual(JSON.parse(packets.at(-1).messages.at(-1).content).scene,scene);
 for(const other of [starter,{...design,replace:true},{message:'delete',actions:[{op:'delete',id:7}]},{message:'run',actions:[{op:'play'}]},{message:'script',actions:[{op:'set',id:7,script:''}]}]) {
   next=other;await assert.rejects(ask,InvalidPlanResponse);
 }
 next=starter;assert.equal((await ask({starterTemplate:true})).replace,true);
 assert.equal(JSON.parse(packets.at(-1).messages.at(-1).content).scene,undefined);
 next={message:'editor control',actions:[{op:'play'}]};assert.deepEqual((await ask({design:false})).actions,next.actions);
});
test('Chat/Responses/Anthropic: both entrypoints read only visible output, concatenate fragments, keep distinct limits and scopes',async t=>{
 let fmt;
 const {url,packets}=await fixture(t,res=>{
   const halves=[JSON.stringify(design).slice(0,20),JSON.stringify(design).slice(20)];
   const parts=type=>halves.map(text=>({type,text}));
   const out=fmt==='Chat'?chat(parts('text')):fmt==='Responses'?{output:[{type:'reasoning',summary:'unrelated'},{type:'message',role:'assistant',content:parts('output_text')}]}:{content:[{type:'thinking',thinking:'unrelated'},...parts('text')]};
   res.end(JSON.stringify({...out,usage:{input_tokens:42,output_tokens:42}}));
 });
 for(fmt of ['Chat','Responses','Anthropic']){
   const c={...cfg,url,format:fmt};let usage;
   const manual=await agent(c,scene,undefined,[],undefined,key);
   assert.deepEqual(manual.actions,design.actions);
   const scoped=await requestPlan(c,'plan',{request:c.prompt,scene},new AbortController().signal,x=>usage=x,key);
   assert.deepEqual(scoped,design);assert.deepEqual(usage,{inputTokens:42,outputTokens:42});
   const bodies=packets.slice(-2);assert.deepEqual(bodies.map(v=>v.max_tokens||v.max_output_tokens),[4096,1800]);
   assert(!JSON.stringify(bodies[1]).includes('Generate mode permits'));assert(!JSON.stringify(bodies[0]).includes('previously approved simulation'));
 }
});
test('Manual and autonomous share byte limits, JSON diagnostics, cancellation, usage cap, no status-body disclosure or retries',async t=>{
 let reply;let started;
 const {url,packets}=await fixture(t,res=>reply(res));
 const c={...cfg,url};
 for(const invoke of [
   (input,signal)=>agent(c,input,undefined,[],signal,key),
   (input,signal)=>requestPlan(c,'plan',input,signal,()=>{},key)
 ]){
   const ask=(input={},signal=new AbortController().signal)=>invoke(input,signal);
   let count=packets.length;await assert.rejects(()=>ask({context:'Я'.repeat(50000)}),/context exceeds/);assert.equal(packets.length,count);
   reply=res=>{res.statusCode=429;res.end('PRIVATE BODY')};
   await assert.rejects(ask,e=> e.message.includes('HTTP 429')&&!e.message.includes('PRIVATE'));assert.equal(packets.length,++count);
   reply=res=>res.end('x'.repeat(196609));await assert.rejects(ask,/response exceeds its size budget/);
   reply=res=>res.end('{');await assert.rejects(ask,/invalid response JSON/);
   reply=res=>res.end(JSON.stringify(chat('a malformed {} and trailing text')));await assert.rejects(ask,/invalid plan JSON/);
   reply=res=>res.end(JSON.stringify({...chat('{}'),usage:{completion_tokens:99999}}));await assert.rejects(ask,/output limit/);
   const arrived=new Promise(resolve=>started=resolve);reply=res=>{res.writeHead(200);res.write('{');started()};
   const ac=new AbortController(),pending=ask({},ac.signal);await arrived;ac.abort();await assert.rejects(pending,e=>e.name==='AbortError');
 }
});
test('Explicit token-limit or incomplete output is never accepted even when visible text parses as a full plan',async t=>{
 let fmt, stopped;
 const {url,packets}=await fixture(t,res=>{
   const text=JSON.stringify(design);
   const full=fmt==='Chat'?{choices:[{message:{content:text},finish_reason:stopped?'length':'stop'}]}:
    fmt==='Anthropic'?{content:[{type:'text',text}],stop_reason:stopped?'max_tokens':'end_turn'}:
     {status:stopped?'incomplete':'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text}]}]};
   res.end(JSON.stringify({...full,usage:{input_tokens:42,output_tokens:42}}));
 });
 for(fmt of ['Chat','Anthropic','Responses']){
   const c={...cfg,url,format:fmt};const invoke=[
     ()=>agent(c,scene,undefined,[],undefined,key),
     ()=>requestPlan(c,'plan',{request:c.prompt,scene},new AbortController().signal,()=>{},key)
   ];
   for(const ask of invoke){
     stopped=true;let n=packets.length;await assert.rejects(ask,/did not finish the plan/);assert.equal(packets.length,n+1);
     stopped=false;assert.deepEqual((await ask()).actions,design.actions);
   }
 }
});

test("valid JSON accompanying unfinished tools, refusals or pending messages is not a plan",async t=>{
  let packet;
  const {url}=await fixture(t,res=>res.end(JSON.stringify(packet)));
  const text=JSON.stringify(design);
  const cases=[
    ["Chat",{choices:[{message:{content:text},finish_reason:"tool_calls"}]}],
    ["Chat",{choices:[{message:{content:text,refusal:"declined"},finish_reason:"stop"}]}],
    ["Anthropic",{content:[{type:"text",text}],stop_reason:"pause_turn"}],
    ["Anthropic",{content:[{type:"text",text}],stop_reason:"tool_use"}],
    ["Responses",{status:"completed",output:[{type:"message",status:"in_progress",content:[{type:"output_text",text}]}]}],
    ["Responses",{status:"completed",output:[{type:"message",content:[{type:"output_text",text},{type:"refusal",refusal:"declined"}]}]}],
  ];
  let accepted=0;
  for(const [format,body] of cases){
    packet=body;
    const config={...cfg,url,format};
    for(const ask of [
      ()=>agent(config,scene,undefined,[],undefined,key),
      ()=>requestPlan(config,"plan",{request:cfg.prompt,scene},new AbortController().signal,()=>{},key),
    ]) {
      try {await ask(); accepted++;}
      catch(e){assert.match(e.message,/did not finish the plan/);}
    }
  }
  console.log("HTTP fixture unsafe plan acceptances:",accepted,"/ 12");
  assert.equal(accepted,0);
});
