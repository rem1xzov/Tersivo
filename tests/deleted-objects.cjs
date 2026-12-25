const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
exports.exercise=function(Project,core){
  require("./object-history.cjs").exerciseHistory(Project,core);
  const sample=JSON.parse(fs.readFileSync(path.join(__dirname,"../samples/WillowCrossing.tersivo")));
  const p=new Project(core,sample), scene=p.active, rows=()=>scene.rows(), get=id=>rows().find(o=>o.id===id);
  try{
    scene.run("set",{id:4,color:"#449911",roughness:.64,metalness:.18,r:[0,34,0],script:"self.r[1] += dt;"});
    const original=get(4);
    // Source is an actual embedded glTF, not geometry re-created by a fixture.
    assert.equal(scene.assets[original.asset].type,"Model");
    scene.run("delete",{id:4});
    const ask=()=>scene.deletedPlan("верни эту березу");
    assert.equal(ask().restoreId,4);assert(!JSON.stringify(ask()).includes(original.script));
    assert.deepEqual(ask().actions,[{op:"restore",id:4,name:"Streamside birch"}]);
    assert(!get(4)); // proposal is read only
    assert.equal(scene.deletedPlan("верни дверь на прежнее место"),null);
    assert.deepEqual(scene.deletedPlan("restore purple cottage").actions,[]);
    scene.run("set",{id:2,p:[9,0,9]});
    const unrelated=rows();
    scene.restoreDeleted(ask().restoreId);
    assert.deepEqual(get(4),original);
    assert.deepEqual(rows().filter(o=>o.id!==4),unrelated);
    assert.throws(()=>scene.restoreDeleted(4));
    assert.deepEqual(ask().actions,[]); // restored rows are no longer in the bin
    scene.run("undo");assert.equal(get(4),undefined);assert.equal(ask().restoreId,4);
    scene.run("redo");assert.deepEqual(get(4),original);assert.deepEqual(ask().actions,[]);
    assert.throws(()=>scene.batch([{op:"delete",id:4},{op:"set",id:99999,name:"no"}]));
    assert.deepEqual(get(4),original);assert.deepEqual(ask().actions,[]); // failed transaction didn't leak
    scene.batch([{op:"set",id:4,name:"New birch"},{op:"delete",id:4},{op:"delete",id:8}]);
    assert.deepEqual(ask().actions,[]);assert.match(ask().message,/#4/);assert.match(ask().message,/#8/);
    assert.equal(scene.deletedPlan("верни березу 4").restoreId,4);
    const exact=scene.deletedPlan("верни #4");assert.equal(exact.restoreId,4);
    scene.restoreDeleted(exact.restoreId);assert.equal(get(4).name,"New birch");
    assert.equal(ask().restoreId,8);
    const newlyCreated=scene.run("create",{kind:"Cube"});
    assert.notEqual(newlyCreated,4);assert.notEqual(newlyCreated,8);
    // No implicit cross-scene lookup, disk history, or model-supplied arbitrary snapshot.
    const reloaded=new Project(core,structuredClone(p.serialize()));
    try{assert.deepEqual(reloaded.active.deletedPlan("bring back the birch").actions,[]);}finally{reloaded.close();}
    const parent=scene.run("create",{kind:"Group"}),child=scene.run("create",{kind:"Cube",parent});
    scene.run("delete",{id:child});scene.run("delete",{id:parent});
    assert.throws(()=>scene.deletedPlan("restore #"+child),/parent/);
    assert.throws(()=>scene.restoreDeleted(child),/parent/); assert.equal(get(child),undefined);
    scene.restoreDeleted(parent);scene.restoreDeleted(child);assert.equal(get(child).parent,parent);
    for(let i=0;i<34;i++){const id=scene.run("create",{kind:"Cube"});scene.run("delete",{id});}
    assert.deepEqual(ask().actions,[]); // oldest tombstone evicted
  }finally{p.close();}
};

// Called against installed packaged Electron on CI. The MCP client creates a real
// glTF; the same trusted renderer IPC as the composer proposes and restores it.
exports.editorCheck=async function(ipc,tool){
  const cfg={format:"Chat",url:"http://127.0.0.1:1/never-contact",model:"offline-only"};
  const base=await tool("state"),add=await tool("apply_batch",{revision:base.revision,actions:[{op:"place",key:"birch",name:"Restoration test birch",p:[4,0,-2],yaw:33,size:1.75}]});
  const id=add.results[0].id,original=(await tool("state")).objects.find(o=>o.id===id);
  await tool("delete",{id});
  const revision=(await tool("state")).revision;
  const queried=await tool("history_query",{revision,prompt:"верни эту березу"});
  assert.equal(queried.applied,false);assert.equal(queried.candidate.actions[0].id,id);
  assert(!JSON.stringify(queried).includes(original.asset));
  assert(!(await tool("state")).objects.some(o=>o.id===id));
  const response=await ipc("ask",{...cfg,prompt:"верни эту березу"});
  assert(!response.error,JSON.stringify(response));assert.equal(response.actions[0].op,"restore");
  assert(response.events.some(e=>e.op==="restore_object"));assert(!response.events.some(e=>e.op==="model_request"));
  assert.equal(response.actions[0].id,id);assert(response.reviewId);
  assert(!(await tool("state")).objects.some(o=>o.id===id));
  // No network access or key was available. Preview has only safe name+ID.
  assert(!JSON.stringify(response).includes(original.asset));assert((await ipc("apply",{reviewId:response.reviewId})).ok);
  assert.deepEqual((await tool("state")).objects.find(o=>o.id===id),original);
  for(let i=0;i<3;i++)await tool("undo");
  assert.deepEqual((await tool("state")).objects,base.objects);
  const created=await tool("create",{kind:"Cube",name:"Красная машина",p:[1,2,3]});
  const car=created.id;
  const snapshot=(await tool("state")).objects.find(o=>o.id===car);
  const edit={id:car,p:[7,8,9],name:"Красная машина"};
  await tool("set",edit);
  const prompt="отмени последнее изменение красной машины";
  const review=await ipc("ask",{...cfg,prompt});
  assert.equal(review.actions[0].op,"restore_edit");assert(!JSON.stringify(review).includes("model_request"));
  await tool("set",{id:car,p:[9,9,9]});
  const stale=await ipc("apply",{reviewId:review.reviewId});assert(stale.error);
  assert.deepEqual((await tool("state")).objects.find(o=>o.id===car).p,[9,9,9]);
  const fresh=await ipc("ask",{...cfg,prompt,autoApply:true});
  assert.equal(fresh.applied,true,JSON.stringify(fresh));
  assert.deepEqual((await tool("state")).objects.find(o=>o.id===car).p,edit.p);
  await tool("set",{id:car,script:"// local_history_private_source"});
  await tool("set",{id:car,script:""});
  const script=await ipc("ask",{...cfg,prompt,autoApply:true});
  assert.equal(script.applied,false);assert(script.reviewId);
  assert(!JSON.stringify(script).includes("local_history_private_source"));
  assert.equal((await tool("state")).objects.find(o=>o.id===car).script,"");
  assert((await ipc("apply",{reviewId:script.reviewId})).ok);
  assert.equal((await tool("state")).objects.find(o=>o.id===car).script,"// local_history_private_source");
  for(let i=0;i<7;i++)await tool("undo");
  assert.deepEqual((await tool("state")).objects,base.objects);
  assert.deepEqual(snapshot.p,[1,2,3]);
};
