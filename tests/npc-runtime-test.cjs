// Production Game via real C++/WASM project and deterministic NPC route,
// authored dialogue, prerequisite/reward chain, no stale remote completion.
const assert=require("node:assert/strict"),fs=require("node:fs");
(async()=>{
  const {Project,core,tmp}=await require("./project-test.cjs").setup();
  let project=new Project(core);
  const scene=()=>project.scene,active=()=>project.active;
  const put=(kind,patch)=>scene().run("create",{kind,...patch});
  const tick=(keys=[],n=1)=>{active().game.keys=new Set(keys);for(let i=0;i<n&&!active().game.result;i++)project.tick(1/60);return active().game.status();};
  const tap=()=>{tick();return tick(["KeyE"]);};
  const p=id=>active().game.rows.find(o=>o.id===id).p;
  try {
    scene().run("set",{id:1,s:[22,.2,16]});
    // The installed editor can convert an existing static mesh into a Player.
    // Runtime Physics makes it dynamic, so it must not block its own interaction.
    scene().run("set",{id:2,p:[4,.52,0],s:[1,1,1],body:"Static",role:"Player",rpg:{type:"player",maxHp:20}});
    const wall=put("Cube",{name:"Wall",p:[0,1.3,0],s:[.55,3,4],body:"Static"});
    const enemy=put("Cube",{name:"Seeking bandit",p:[-3,.5,0],s:[.7,1,.7],rpg:{type:"enemy",speed:2,hp:3,damage:1,radius:1,navigate:true}});
    const patrol=put("Sphere",{name:"Patrol",p:[-3,.5,-5],s:[.6,.6,.6],rpg:{type:"enemy",aggro:0,speed:2,radius:.35,patrol:[[-3,-5],[-3,5]],hp:1,damage:1}});
    const start=JSON.stringify(project.serialize());
    project.play();
    let far=0,passed=false;
    for(let i=0;i<420;i++){
      const s=tick(),pos=p(enemy);
      // Observed position, not mere claims made by a path planner.
      assert(!(Math.abs(pos[0])<.27+.34-1e-4&&Math.abs(pos[2])<2+.34-1e-4),"enemy crossed expanded collider "+JSON.stringify(pos));
      far=Math.max(far,Math.abs(pos[2]));
      if(pos[0]>.7)passed=true;
      assert(!active().game.hidden.has(enemy));
      if(i<30)assert.equal(s.rpg.hp,20,"wall should block enemy contact");
    }
    assert(far>2.3&&passed,"enemy must take a route around the wall");assert(p(enemy)[0]>2.5);
    assert(p(patrol)[2]>-4,"script-free patrol should move along waypoints");
    assert(active().game.status().rpg.npc.some(o=>o.id===patrol&&o.mode==="patrol"));
    project.stop();assert.equal(JSON.stringify(project.serialize()),start);

    for(const id of [enemy,patrol,wall])scene().run("delete",{id});
    scene().run("set",{id:2,p:[0,.52,0]});
    const guide=put("Cube",{name:"Guide",p:[-1,.5,0],s:[.6,1,.6],rpg:{type:"npc",dialogue:["Welcome.","Get the herb."],radius:1.3,speed:0}});
    const herb=put("Sphere",{name:"Herb",p:[0,.5,0],rpg:{type:"item",key:"Herb",radius:.7}});
    const first=put("Cube",{name:"Market",p:[2,.5,0],rpg:{type:"quest",key:"Herb",title:"Deliver herb",radius:.85,dialogue:["Thanks!","Take this seal."],chain:{id:"market",reward:{key:"Seal",amount:1}}}});
    const second=put("Cube",{name:"Lighthouse",p:[0,.5,2],rpg:{type:"quest",key:"Seal",title:"Light the beacon",radius:.85,chain:{id:"lighthouse",requires:"market",finish:true}}});
    const pristine=JSON.stringify(project.serialize());
    project.play();
    let s=tap();assert.equal(s.rpg.inventory.Herb,1);assert.deepEqual(s.rpg.dialogue,{id:guide,speaker:"Guide",text:"Welcome.",index:0,total:2});
    assert.equal(tick(["KeyE"],8).rpg.dialogue.index,0,"holding E advances only once");
    assert.equal(tap().rpg.dialogue.text,"Get the herb.");
    assert.equal(tap().rpg.dialogue,null);
    // First visit locked final quest from current spawn.
    tick(["KeyS"],26); s=tap();assert(s.rpg.events.some(e=>e.type==="questLocked"&&e.id===second));
    assert.deepEqual(s.rpg.completedQuests,[]); assert.equal(s.result,"");
    tick(["KeyW"],26);tick(["KeyD"],26);s=tap();assert.equal(s.rpg.dialogue?.id,first);
    assert.equal(s.rpg.inventory.Herb,1);
    // Walk away before finishing lines. No remote quest or reward.
    s=tick(["KeyA"],22);assert.equal(s.rpg.dialogue,null);assert.deepEqual(s.rpg.completedQuests,[]);
    tick(["KeyD"],22);assert.equal(tap().rpg.dialogue.index,0);assert.equal(tap().rpg.dialogue.index,1);
    s=tap();assert.equal(s.rpg.dialogue,null);assert.equal(s.rpg.inventory.Seal,1);assert.equal(s.rpg.inventory.Herb,undefined);
    assert.deepEqual(s.rpg.completedQuests,["market"]);assert.equal(s.result,"");assert.equal(s.rpg.quest,"Light the beacon");
    s=tap();assert.equal(s.rpg.inventory.Seal,1,"completed quest cannot reward twice");
    tick(["KeyA"],26);tick(["KeyS"],26);s=tap();assert.equal(s.result,"You win");assert.deepEqual(s.rpg.completedQuests,["market","lighthouse"]);
    assert.equal(s.rpg.inventory.Seal,undefined);project.stop();assert.equal(JSON.stringify(project.serialize()),pristine);
    project.play();assert.deepEqual(active().game.status().rpg.completedQuests,[]);project.stop();

    const pre=scene().rows();
    const limiter=put("Group",{name:"Fill inventory"});
    scene().run("set",{id:first,rpg:{type:"quest",key:"Herb",radius:1.5,chain:{id:"market",reward:{key:"Seal",amount:999}}}});
    project.play();
    // Saturate the existing reward stack using the actual inventory API.
    for(let i=0;i<10;i++)active().game.rpg.commandBatch([["give","Seal",999]],limiter);
    active().game.rpg.commandBatch([["give","Seal",9]],limiter);
    tick(["KeyD"],14);s=tap();
    assert.equal(s.rpg.inventory.Herb,1,"blocked reward may not spend required item");
    assert.equal(s.rpg.inventory.Seal,9999);assert.deepEqual(s.rpg.completedQuests,[]);
    project.stop();scene().run("undo");scene().run("undo");assert.deepEqual(scene().rows(),pre);
    scene().run("set",{id:first,rpg:{type:"quest",key:"Herb",chain:{id:"market",requires:"lighthouse"}}});
    assert.throws(()=>project.play(),/Cyclic quest chain/);
    scene().run("undo");assert.deepEqual(scene().rows(),pre);
    scene().run("set",{id:first,rpg:{type:"quest",key:"Herb",chain:{id:"lighthouse"}}});
    assert.throws(()=>project.play(),/Duplicate quest ID/);scene().run("undo");
    scene().run("set",{id:first,rpg:{type:"quest",key:"Herb",chain:{id:"market",requires:"missing"}}});
    assert.throws(()=>project.play(),/Unknown prerequisite quest/);scene().run("undo");
    console.log("PASS NPC: real collider navigation and patrol, dialogue edges + departure cancellation, chain prerequisite/reward/final victory, saved/reset isolation, cyclic/duplicate/missing validation.");
  }finally{project.close();fs.rmSync(tmp,{force:true,recursive:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
