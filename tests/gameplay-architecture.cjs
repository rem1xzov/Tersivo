// Consumers: tests/gameplay-test.cjs (Game/QuickJS) and project-test.cjs (native Scene/Project).
const assert = require("node:assert/strict");
const spin = {axis:"y",degreesPerSecond:45};
const defaults = {kind:"Cube",role:"None",body:"Off",mass:1,bounce:.2,p:[0,0,0],r:[0,0,0],s:[1,1,1]};
const row = (id, patch={})=>structuredClone({...defaults,id,...patch});
exports.simulate = (Game, compile) => {
  function run(rows, check) {
    const g=new Game(rows,compile(rows),true);
    try { g.step(1/60); check(g); } finally { g.close(); }
  }
  run([row(1),row(2,{kind:"Sphere",spin:{axis:"z",degreesPerSecond:-90}}),row(3,{spin,body:"Static"})],g=>{
    assert.deepEqual(g.rows.map(o=>o.r),[[0,0,0],[0,0,-1.5],[0,0,0]]);
  });
  // Collect, trigger win, script command loss and legacy hazard all use the same
  // run-local outcome reducer; authored order cannot turn a loss back to a win.
  for(const order of [false,true]) {
    const test=[row(1,{role:"Player"}),row(2,{role:"Pickup"}),row(3,{role:"Hazard"}),
      row(4,{trigger:{when:"enter",radius:2,finish:"win",message:"At the door",set:"touched"}}),
      row(5,{kind:"Group",script:'game.give("coin",1);game.finish("win");'})];
    run(order?test.reverse():test,g=>{
      const s=g.status();
      assert.equal(s.result,"Game over");assert.equal(s.score,1);assert.deepEqual(s.flags,["touched"]);
      assert.equal(s.objective,"At the door");assert.equal(s.rpg.inventory.coin,1);
    });
  }
  // Script and contact item share the same inventory and bounded event order.
  run([row(1,{role:"Player"}),row(2,{rpg:{type:"item",key:"gem",amount:2,radius:1}}),
       row(3,{kind:"Group",script:'if(time<0.03) game.give("gem",1);'})],g=>{
    assert.equal(g.status().rpg.inventory.gem,3);
    assert.deepEqual(g.status().hidden,[2]);
    assert.deepEqual(g.status().rpg.events.map(e=>e.type),["give","item"]);
  });
  // The maximum inventory stack is 9,999. A failed quest reward cannot spend
  // a different required key or end the round; a full pickup remains visible.
  {
    const rows=[row(1,{role:"Player"}),row(2,{rpg:{type:"quest",key:"pass",chain:{id:"final",reward:{key:"gem"},finish:true}}}),
      row(3,{kind:"Group",script:`if (time < dt*1.5) {game.give("pass",1);for(let i=0;i<7;i++) game.give("gem",999);}
        else if (time < dt*2.5) {for(let i=0;i<3;i++) game.give("gem",999);game.give("gem",9);}`}),
      row(4,{rpg:{type:"item",key:"gem",amount:1,radius:.1},p:[2,0,0]})];
    const g=new Game(rows,compile(rows),true);
    try {
      g.step(1/60);g.step(1/60);rows[3].p=[...g.player.p];
      g.keys.add("KeyE");g.step(1/60);
      assert.equal(g.result,"");assert.equal(g.status().rpg.inventory.pass,1);
      assert.equal(g.status().rpg.inventory.gem,9999);assert(!g.hidden.has(4));
      assert(g.status().rpg.events.some(e=>e.type==="questNeeds"&&e.detail==="gem"));
    } finally { g.close(); }
  }

};
exports.projects = (Project,core) => {
  const legacy=[row(1),row(2,{kind:"Sphere"}),row(3,{body:"Static"}),row(4,{script:"self.r[1]+=dt;"}),row(5,{role:"Player"})];
  const planar=[row(1),row(2,{kind:"Camera",camera2d:{height:8},p:[0,0,10]})];
  const input={version:3,id:"AAAAAAAA-BBBB-4CCC-ADDD-EEEEEEEEEEEE".toLowerCase(),title:"Migration",menu:false,current:"3d",start:"3d",
    levels:[{id:"3d",name:"3D",objects:legacy},{id:"2d",name:"2D",objects:planar}],
    prefabs:[{id:"block",name:"Glass block",objects:[row(1)]}]};
  const pristine=JSON.stringify(input);
  let p=new Project(core,input);
  try{
    assert.deepEqual(p.scene.rows().map(o=>o.spin),[spin,undefined,undefined,undefined,undefined]);
    const doc=p.serialize();
    assert.equal(doc.gameplayVersion,1);assert.deepEqual(doc.prefabs[0].objects[0].spin,spin);
    assert.equal(doc.levels[1].objects[0].spin,undefined);
    assert.equal(JSON.stringify(input),pristine);
    p.play();p.tick(1/60);assert.ok(p.active.rows().find(o=>o.id===1).r[1]>0);p.stop();
    assert.throws(()=>p.scene.run("create",{kind:"Light",spin}),/Spin requires/);
    const id=p.scene.run("create",{kind:"Cube"});
    p.scene.run("set",{id:1,spin:null});
    const saved=JSON.parse(JSON.stringify(p.serialize()));p.close();p=new Project(core,saved);
    p.play();p.tick(1/60);assert.equal(p.active.rows().find(o=>o.id===1).r[1],0);
    assert.equal(p.active.rows().find(o=>o.id===id).r[1],0);
    p.stop();assert.throws(()=>p.scene.run("set",{id,spin:{axis:"w",degreesPerSecond:0}}));
    assert.throws(()=>p.scene.run("set",{id,spin:{axis:"x",degreesPerSecond:721}}));
  }finally{p.close();}
  for(const v of [undefined,1,2]){
    p = new Project(core,{version:v,objects:legacy});try{assert.deepEqual(p.scene.rows()[0].spin,spin);}finally{p.close();}
  }
  p = new Project(core);try{p.play();p.tick(1/60);assert.equal(p.active.rows()[1].r[1],0);}finally{p.close();}
};
