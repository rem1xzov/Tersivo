// Exercise the real transport with local fetch fixture (no external provider) and native WASM scene.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),es=require("esbuild");
const fixture=require("../assets/world-pack/willow-crossing.plan.json");
async function run(){
 const {core,Project,setup,saveProjectDocument,tmp}=await require("../tests/project-test.cjs").setup();
 let p,preview,restored;const oldFetch=globalThis.fetch;
 try{
 const lib=path.join(tmp,"kit-api.cjs");es.buildSync({stdin:{contents:'export {agent} from "./agent";export {worldAsset,worldCatalog} from "./world-assets";export {expandPlaces} from "./semantic-catalog";export {editContext,batch} from "./harness";export {loadAsset} from "./assets";',resolveDir:path.resolve(__dirname,"../src")},platform:"node",bundle:true,external:["electron","koffi"],outfile:lib});
 const {agent,worldAsset,worldCatalog,expandPlaces,editContext,batch,loadAsset}=require(lib);
 const find=key=>worldCatalog.find(x=>x.key===key);
 assert.equal(worldCatalog.length,11);assert.throws(()=>worldAsset("not-a-builtin"));
 for(const {key,id} of worldCatalog){
  const a=worldAsset(id),bytes=Buffer.from(a.data.split(",")[1],"base64"),g=JSON.parse(bytes);
  const local=path.join(tmp,key+".gltf");fs.writeFileSync(local,bytes);assert.equal(loadAsset(local,"Model").data,a.data);
  assert.match(g.asset.copyright,/MIT/);assert(g.buffers.every(b=>b.uri.startsWith("data:")));assert(!g.images?.length);
  assert(g.meshes.flatMap(m=>m.primitives).length>=2);
 }
 p=new Project(core,{objects:[],version:2});const ctx=editContext(p.scene.rows(),"Сценка с деревьями и домиком",[],[],false);
 let captured;let reply=fixture;globalThis.fetch=async(url,opt)=>{assert.match(String(url),/^http:\/\/127[.]0[.]0[.]1:/);captured=JSON.parse(opt.body);return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(reply)}}]}),{status:200,headers:{"Content-Type":"application/json"}});};
 const r=await agent({url:"http://127.0.0.1:41235/v1/chat/completions",format:"Chat",model:"offline-fixture",prompt:"Создай мне сценку с деревьями и домиком",design:false},ctx);
 assert(captured.messages[0].content.includes('"op":"place"'));assert(captured.messages.at(-1).content.includes("oak"));assert(!JSON.stringify(captured).includes("base64,"));
 reply={message:"Here is your house",actions:[{op:"create",kind:"Cube",name:"Домик"}]};await assert.rejects(()=>agent({url:"http://127.0.0.1:41235/v1/chat/completions",format:"Chat",model:"offline-fixture",prompt:"сценка с деревом и домиком"},ctx),/Use a place action/);
  assert.equal(r.actions.filter(x=>x.kind==="Model").length,12);assert(r.actions.every(a=>a.op==="create"));
 preview=new Project(core,p.serialize());preview.scene.next=p.scene.next;preview.scene.batch(r.actions);
 assert.equal(Object.keys(p.scene.assets).length,0,"preview imported into live project");assert.deepEqual(p.scene.rows(),[]);
 const before=p.scene.assets;
 assert.throws(()=>batch(p.scene,5,{revision:4,actions:fixture.actions}),/changed/);
 assert.throws(()=>batch(p.scene,5,{revision:5,actions:[fixture.actions[0],{op:"set",id:8372,name:"No"}]}),/Action 2/);assert.equal(p.scene.assets,before);
 assert.throws(()=>expandPlaces([{op:"place",key:"oak",p:[0,0,0],relativeTo:"missing"}]),/Unknown placement/);
 assert.throws(()=>expandPlaces(Array(3).fill({op:"place",key:"oak",p:[0,0,0],repeat:{count:11,step:[1,0]}})),/25/);
 assert.throws(()=>expandPlaces([{op:"place",key:"download",p:[0,0,0]}]));
 batch(p.scene,5,{revision:5,actions:fixture.actions});
 assert.deepEqual(p.scene.rows(),preview.scene.rows());
 const cottage=p.scene.rows().find(o=>o.asset===find("cottage").id),oak=p.scene.rows().find(o=>o.asset===find("oak").id);
 assert(oak.p[0]<cottage.p[0]-2);assert.equal(Object.keys(p.scene.assets).length,7,"instances share one embedded asset per type");
 const data=p.serialize();
 const file=path.join(tmp,"Willow.tersivo");saveProjectDocument(file,data);restored=new Project(core,JSON.parse(fs.readFileSync(file)));assert.deepEqual(restored.scene.rows(),p.scene.rows());
 const sample=JSON.parse(fs.readFileSync(path.resolve(__dirname,"../samples/WillowCrossing.tersivo")));
 const shipped=new Project(core,sample);try{assert.deepEqual(shipped.scene.rows(),p.scene.rows());assert.deepEqual(shipped.scene.assets,p.scene.assets);}finally{shipped.close();}
 p.scene.run("undo");assert.equal(p.scene.rows().length,0);p.scene.run("redo");assert(p.scene.rows().some(o=>o.name===cottage.name));
 console.log("PASS catalog + text-provider JSON (offline fixture), native preview isolation, immutable approved model placement, MCP batch & stale/rollback, tagged offsets, repeat budget, embedded glTF import/save/reopen/undo and shipped Willow Crossing.");
 }finally{globalThis.fetch=oldFetch;p?.close();preview?.close();restored?.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});