// Real project import, placement, native scene transaction and proposal parsing.
// No model is downloaded and there is no remote fetch.
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const es=require('esbuild');
test("one catalog: seeded world, arbitrary project mesh, honest primitive evidence and rollback",async()=>{
 const {Project,core,tmp}=await require('./project-test.cjs').setup(); let p,reopened;
 try{
  const bundle=path.join(tmp,"registry.cjs");
  es.buildSync({stdin:{resolveDir:path.resolve(__dirname,'../src'),contents:`export * from "./semantic-catalog";export * from "./asset-registry";export {loadAsset,library} from "./assets";export {worldAsset} from "./world-assets";export {parseProposal} from "./autonomous-plan";export {editContext,batch} from "./harness";`},platform:'node',bundle:true,external:['koffi','electron'],outfile:bundle});
  const api=require(bundle), rows=api.worldCatalog;
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  for(const a of rows){assert.ok(a.tags.length && a.aliases.length);assert.equal(api.assetForKey(a.key),api.keyForAsset(a.id));}
  const tree=api.assetForKey("birch");assert(tree.tags.includes("дерево"));assert(tree.aliases.includes("берёза"));
  const collider={parts:[{shape:'box',size:[1,2,3],offset:[0,1,0]}]};
  const model=JSON.parse(fs.readFileSync(path.resolve(__dirname,"../assets/world-pack/rock.gltf.json")));
  model.asset.extras={tersivo:{tags:['satellite','спутник'],size:[1,2,3],placement:'ground',collider}};
  const file=path.join(tmp,"U9.gltf");fs.writeFileSync(file,JSON.stringify(model));const raw=api.loadAsset(file,"Model");
  const uid="223e4567-e89b-42d3-a456-426614174000",plain="323e4567-e89b-42d3-a456-426614174000";
  p=new Project(core,{objects:[],version:2,assets:{[uid]:raw,[plain]:{type:"Model",name:"Spaceship.gltf",data:raw.data}}});
  const desc=api.projectAssetDescriptors(p.scene.assets);
  assert.deepEqual(desc.find(x=>x.id===uid).collider,collider);
  const mystery=desc.find(x=>x.id===plain);assert.equal(mystery.bounds,null);assert.equal(mystery.nominalSize,null);assert.equal(mystery.collider,null);assert.deepEqual(mystery.tags,[]);assert.equal(mystery.placement,'asset-origin');
  assert(!JSON.stringify(desc).includes("base64")); const ctx=api.editContext([],"U9",desc,[],false);
  assert.deepEqual(ctx.assets.find(x=>x.id===uid).tags,['satellite','спутник']);
  assert.throws(()=>api.library.parse({[tree.id]:raw}),/Reserved catalog ID/);
  const tx=[{op:'place',key:uid,name:'U9',p:[4,0,2],tag:'station'},{op:'place',key:plain,name:'Child orbit',p:[0,3,-2],relativeTo:'station'}];
  api.batch(p.scene,4,{revision:4,actions:tx}); const objects=p.scene.rows();assert.equal(objects[0].asset,uid);
  assert.deepEqual(objects[1].p,[4,3,0]); assert(!objects[0].collider3d,"plain visual place must not silently enable physics");
  assert.throws(()=>api.batch(p.scene,5,{revision:5,actions:[tx[0],{op:'place',key:'123e4567-e89b-42d3-a456-426614174000',p:[0,0,0]}]}),/Missing model asset/);
  assert.deepEqual(p.scene.rows(),objects);reopened=new Project(core,JSON.parse(JSON.stringify(p.serialize())));assert.deepEqual(reopened.scene.assets[uid].metadata,raw.metadata);
  model.asset.extras.tersivo.tags=Array(9).fill('oversize');fs.writeFileSync(file,JSON.stringify(model));assert.throws(()=>api.loadAsset(file,"Model"));
  const group={op:"create",kind:"Group",name:"Elsewhere"}, shape=name=>({op:"create",kind:"Cube",name});
  const verify=actions=>api.parseProposal({actions,message:"Proposed scene.",test:{steps:[{keys:[],frames:1}],expect:{minScore:1}}},"Create the items.");
  for(const label of ["small house","small house 2","old oak"]){assert.throws(()=>verify([group,shape("roof"),shape(label)]),/Use a place action/);}
  for(const label of ["Car", "Equipment","Wall","Blockout: small house","Блокаут: домик"]){const proposal=verify([group,shape(label)]);assert.match(proposal.message,/1 × Cube/);assert.match(proposal.message,/not detailed models/);assert.equal(proposal.actions.at(-1).name,label);}
  const building=verify([{op:"place",key:"lodge",p:[1,0,0]}]);assert.equal(building.message,"Proposed scene.");assert.equal(building.actions[0].asset,api.assetForKey('lodge').id);
  const sample=JSON.parse(fs.readFileSync(path.resolve(__dirname,"../samples/Bramblehaven.tersivo")));
  const existing=sample.levels[0].objects,land=existing.find(o=>o.terrain);
  const newRows=api.expandPlaces([{op:'world',...land.terrain,p:land.p,trees:12}]);
  for(const o of newRows.slice(1)){const original=existing.find(v=>v.name===o.name);assert.equal(original.asset,o.asset);assert.deepEqual(original.collider3d,o.collider3d);assert.deepEqual(original.p,o.p);}
 }finally{p?.close();reopened?.close();fs.rmSync(tmp,{recursive:true,force:true});}
});
