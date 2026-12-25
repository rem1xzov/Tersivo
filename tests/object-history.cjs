const assert = require("node:assert/strict");
exports.exerciseHistory = function(Project, core) {
  const p = new Project(core,{objects:[],version:2});
  const s=p.scene, find=id=>s.rows().find(x=>x.id===id);
  try{
    const car=s.run("create",{kind:"Cube",name:"Красная машина",p:[1,2,3],script:"// DO_NOT_SHOW_HISTORY_SOURCE"});
    const other=s.run("create",{kind:"Cube",name:"Зелёная машина"});
    const original=find(car),findCar=()=>s.historyPlan("верни красную машину");
    s.run("delete",{id:other});s.run("delete",{id:car});
    assert.equal(findCar().restoreId,car);assert.equal(findCar().requireReview,true);
    assert.deepEqual(s.historyPlan("верни машину").actions,[]); // ambiguity, no last-wins heuristic
    assert.deepEqual(s.historyPlan("restore DO_NOT_SHOW_HISTORY_SOURCE").actions,[]);
    assert(!JSON.stringify(findCar()).includes("DO_NOT_SHOW"));
    s.restoreDeleted(car);assert.deepEqual(find(car),original);
    s.run("set",{id:car,r:[22,0,0],p:[9,2,0],roughness:0.36,body:"Static",door:{flag:"open"}});
    const edited=find(car),lamp=s.run("create",{kind:"Light",name:"Lamp 2"});
    s.run("set",{id:lamp,name:"Bright lamp",p:[5,5,4]});
    const otherBefore=find(lamp);
    const plan=s.historyPlan("отмени последнее изменение красной машины");
    assert.equal(plan.restoreMode,"edit");assert.equal(plan.restoreId,car);assert(!plan.requireReview);
    assert(!JSON.stringify(plan).includes("DO_NOT_SHOW"));assert.deepEqual(find(car),edited);
    s.restorePreviousEdit(car);assert.deepEqual(find(car),original);assert.deepEqual(find(lamp),otherBefore);
    s.run("undo");assert.deepEqual(find(car),edited);
    s.run("redo");assert.deepEqual(find(car),original);
    // Imported filenames/tags are searchable; neither directory names nor asset
    // payloads participate in matching, including when a row has a generic label.
    const asset=Object.keys(s.assets)[0]??"e8c2cfcf-74c1-464f-8047-31ccad0abaa0";
    s.assets[asset]={name:"private_directory/CustomLathe.glb",type:"Model",metadata:{tags:["токарный станок"]},data:"data:model/gltf-binary;base64,UklGRg=="};
    const lathe=s.run("create",{kind:"Model",name:"Workshop prop",asset});
    s.run("delete",{id:lathe});
    assert.equal(s.historyPlan("restore CustomLathe").restoreId,lathe);
    assert.equal(s.historyPlan("верни токарный станок").restoreId,lathe);
    assert.deepEqual(s.historyPlan("restore private_directory").actions,[]);
    // The test import is intentionally only a label: do not serialize it.
    delete s.assets[asset];
    const early=s.run("create",{kind:"Group",name:"New group"}); assert.deepEqual(s.historyPlan("undo last edit to #"+early).actions,[]);
    s.run("set",{id:car,script:"// second local secret"});
    assert(s.historyPlan("undo last edit to #"+car).requireReview);
    s.run("delete",{id:lamp}); assert.equal(s.historyPlan("restore bright lamp").restoreId,lamp);
    s.run("delete",{id:car});assert(s.historyPlan("верни объект #"+car).requireReview);
    assert.equal(s.historyPlan("верни красную машину и поверни"),null);
    s.restoreDeleted(car);
    // Old row for an ID before it was deleted cannot be used to revert a new incarnation.
    assert.deepEqual(s.historyPlan("undo last edit to #"+car).actions,[]);
    s.run("set",{id:car,name:"Renamed"});
    s.run("play");assert.throws(()=>s.restorePreviousEdit(car),/playback/);s.run("stop");
    const fresh=new Project(core,p.serialize());
    try{assert.deepEqual(fresh.scene.historyPlan("undo last edit to #"+car).actions,[]);}
    finally{fresh.close();}
  }finally{p.close();}
};
