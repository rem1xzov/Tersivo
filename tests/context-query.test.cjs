// Offline provider-context/read protocol fixtures. No network or provider key.
// The native query→observation→review path is covered by the reliability replay.
const test=require("node:test"),assert=require("node:assert/strict"),path=require("node:path"),
  fs=require("node:fs"),os=require("node:os");
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"tersivo-context-query-"));
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
require("esbuild").buildSync({stdin:{resolveDir:path.resolve(__dirname,"../src"),loader:"ts",
  contents:'export * from "./context-query";export {requestPlan} from "./autonomous-provider";export {editContext} from "./harness"'},
  bundle:true,external:["electron","koffi"],platform:"node",outfile:tmp+"/bundle.cjs",logLevel:"error"});
const {readContextQuery,editContext,requestPlan,QUERY_PAGE,QUERY_BYTES}=require(tmp+"/bundle.cjs");
const base = i=>({id:i,name:"Scenery "+i,kind:"Cube",p:[i,0,0],s:[1,1,1],r:[0,0,0],body:"Off"});
const read=(rows,query)=>readContextQuery({query},rows,[],23);
test("authoritative query returns a target initially omitted; no script, filename, dialogue or asset data",()=>{
  const rows=Array.from({length:80},(_,n)=>base(n+1));
  Object.assign(rows[75],{name:"Берёза   в Лесу",trigger:{when:"enter",radius:1,set:"approach",meter:{key:"coins",add:1}},script:"NEVER_INCLUDE_SOURCE",sourcePath:"NEVER_INCLUDE_PATH",rpg:{type:"npc",dialogue:["NEVER_INCLUDE_DIALOGUE"]}});
  rows.slice(0,40).forEach(r=>{r.rpg={type:"npc"}});
  const before=JSON.stringify(rows);
  const scene=editContext(rows,"Build a garden",[],[],false,{revision:23});
  assert(!scene.objects.some(r=>r.id===76));assert.deepEqual(scene.authoredSignals,{sources:[{id:76,setsFlag:"approach",meter:"coins"}],omitted:0});
  const result=readContextQuery({query:{name:" БЕРЕЗА  В лесу "}},rows,[{data:"NEVER_INCLUDE_ASSET"}],23);
  assert.equal(result.key,read(rows,{name:"берёза в лесу",offset:0}).key);
  assert.equal(result.observation.revision,23);assert.equal(result.observation.total,1);
  assert.equal(result.observation.objects[0].id,76);assert.equal(result.observation.objects[0].hasScript,true);
  assert.equal(result.observation.objects[0].trigger.set,"approach");assert.equal(result.observation.nextOffset,null);
  assert(!JSON.stringify(result).includes("NEVER_INCLUDE"));assert.equal(JSON.stringify(rows),before);
});
test("stable pagination in world space with explicit unknown references and no guessed target",()=>{
  const rows=Array.from({length:19},(_,n)=>base(n+1));rows[0].kind="Group";rows[0].p=[100,0,0];
  Object.assign(rows[1],{parent:1,p:[1,0,0],role:"Pickup"});
  Object.assign(rows[2],{p:[101.5,0,0],role:"Pickup"});
  const near=read(rows,{near:2}).observation;
  assert.equal(near.objects[0].id,3);assert.equal(near.objects[0].distance,.5);
  assert.deepEqual(near.objects[0].world,[101.5,0,0]);assert.deepEqual(near.objects[0].bounds,{min:[101,-.5,-.5],max:[102,.5,.5]});
  assert.equal(near.objects.length,QUERY_PAGE);assert.equal(near.nextOffset,QUERY_PAGE);
  const page2=read(rows,{near:2,offset:near.nextOffset}).observation;
  assert(!page2.objects.some(r=>near.objects.some(o=>o.id===r.id)));
  const role=read(rows,{role:"Pickup"}).observation;
  assert.deepEqual(role.objects.map(r=>r.id),[2,3]);assert.deepEqual(role.objects[0].world,[101,0,0]);
  assert.deepEqual(role.objects[0].local.p,[1,0,0]);
  assert.deepEqual(read(rows,{ids:[2,60]}).observation.missingIds,[60]);
  assert.equal(read(rows,{ids:[60,2]}).key,read(rows,{ids:[2,60]}).key);
  assert.equal(read(rows,{near:999}).observation.missingReferenceId,999);
  assert.deepEqual(read(rows,{near:999}).observation.objects,[]);
  assert.equal(read(rows,{name:"unknown"}).observation.total,0);
});
test("UTF8 byte cap and pagination never skip a match",()=>{
  const rows=Array.from({length:11},(_,n)=>({...base(n+1),name:"珠".repeat(64),tags:Array(8).fill("𓀀".repeat(16)),
    trigger:{set:"t".repeat(32),require:"r".repeat(32),radius:100,meter:{key:"m".repeat(32),add:30}},
    sourcePath:"NEVER_INCLUDE_THIS"}));
  const ids=[];let offset=0;
  for(let i=0;i<rows.length;i++){
    const o=read(rows,{role:"None",offset}).observation;
    assert(Buffer.byteLength(JSON.stringify(o))<=QUERY_BYTES);
    assert(o.objects.length && o.objects.length<=QUERY_PAGE);ids.push(...o.objects.map(r=>r.id));
    if(o.nextOffset===null)break;assert(o.nextOffset>offset);offset=o.nextOffset;
  }
  assert.deepEqual(ids,rows.map(r=>r.id));
});
test("read-only exclusive envelope; normal proposals unaffected",()=>{
  const rows=[base(1)];assert.equal(readContextQuery({actions:[]},rows,[],0),null);
  for(const raw of [{query:{ids:[1]},actions:[]},{query:{near:1,test:{}}},{query:{ids:[],name:"hi"}},
    {query:{name:"  "}},{query:{name:"a".repeat(65)}},{query:{near:-1}},{query:{role:"player"}},
    {query:{ids:[1,1]}},{query:{ids:Array(9).fill(1)}},{query:{ids:[1],offset:2001}},{query:{shell:"x"}},
    {query:{name:"name",ids:[1]}},{query:{name:"name",offset:0.1}}])
    assert.throws(()=>readContextQuery(raw,rows,[],1),/Invalid context query/);
});
test("signal index cannot grow with unbounded rows, and omitted does not mean absent",()=>{
  const rows=Array.from({length:100},(_,n)=>({...base(n+1),door:{flag:"open"+n},trigger:{when:"enter",radius:1,require:"arrive"+n,set:"ready"+n}}));
  const scene=editContext(rows,"Inspect Door #85",[],[],false,{revision:7},{compact:true});
  assert.equal(scene.authoredSignals.sources[0].id,85);
  assert.equal(scene.authoredSignals.sources.length+scene.authoredSignals.omitted,100);
  assert(Buffer.byteLength(JSON.stringify(scene.authoredSignals))<925);
});
test("local HTTP boundary: lookup is opt-in; observation, task and fixed assertions reach the provider intact",async t=>{
  const http=require("node:http"),packets=[];
  const server=http.createServer(async(req,res)=>{
    const chunks=[];for await(const c of req) chunks.push(c);
    const bytes=Buffer.concat(chunks);packets.push({body:JSON.parse(bytes.toString()),bytes:bytes.length});
    res.end(JSON.stringify({choices:[{message:{content:'{"message":"fixture only","actions":[]}'}}]}));
  });
  await new Promise((ok,no)=>{server.once("error",no);server.listen(0,"127.0.0.1",ok)});
  t.after(async()=>{server.closeAllConnections();await new Promise(ok=>server.close(ok));});
  const config={format:"Chat",url:"http://127.0.0.1:"+server.address().port+"/v1",model:"fixture"};
  const rows=Array.from({length:48},(_,i)=>({...base(i+1),name:"珠".repeat(64),tags:Array(8).fill("𓀀".repeat(16))}));
  const observed=read(rows,{ids:[47]}).observation;
  const fixedTests={final:{steps:[{keys:[],frames:1}],expect:{objectAt:{id:47,p:[47,0,0],tolerance:.1}}}};
  const input={request:"Проверь маяк у сцены. ".repeat(80),scene:{objects:rows},fixedTests,observations:[observed],canQuery:true};
  const ask=(kind,input,custom)=>requestPlan(config,kind,input,new AbortController().signal,()=>{},()=>"",custom);
  await ask("plan",input);
  const pkt=packets.at(-1),sys=pkt.body.messages[0].content,data=JSON.parse(pkt.body.messages.at(-1).content);
  assert.match(sys,/return only \{"query"/);assert(pkt.bytes<=24000);
  assert.equal(data.request,input.request);assert.deepEqual(data.fixedTests,fixedTests);assert.deepEqual(data.observations,[observed]);
  assert(data.scene.omittedObjects>0);assert.equal(input.scene.objects.length,rows.length);
  await ask("plan",{request:"fixture",canQuery:false});
  assert.doesNotMatch(packets.at(-1).body.messages[0].content,/return only \{"query"/);
  await ask("repair",{request:"fixture",canQuery:true});
  assert.match(packets.at(-1).body.messages[0].content,/return only \{"query"/);
  await ask("plan",{request:"fixture",canQuery:true},"Custom project planner protocol.");
  assert.equal(packets.at(-1).body.messages[0].content,"Custom project planner protocol.");
  await ask("plan",{request:"fixture",rejectedPlan:{code:"failed_route"},route:{geometry:{actionIndex:1}}});
  assert.match(packets.at(-1).body.messages[0].content,/preserve its y, all other actions, assertions and route steps/);
});
