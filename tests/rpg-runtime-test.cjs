// Production Project/Scene + C++/WASM + Cannon + QuickJS. In a disposable
// project, apply normal editor scene actions, press Play/tick/Stop and reopen.
const assert=require("node:assert/strict"),fs=require("node:fs");
(async()=>{
  const {Project,core,tmp}=await require("./project-test.cjs").setup();
  let project=new Project(core);
  const scene=()=>project.scene,active=()=>project.active;
  const put=(kind,patch)=>scene().run("create",{kind,...patch});
  const tick=(keys=[],n=1)=>{active().game.keys=new Set(keys);for(let i=0;i<n;i++)project.tick(1/60);return active().game.status();};
  const hp=()=>active().game.status().rpg.hp;
  try {
    // Keep diagnostics small without treating the 64-ID tail as a lifetime count.
    // Use real run events and the observer the editor and MCP both call.
    {
      const probe=require("node:path").join(tmp,"rpg-counts.cjs");
      require("esbuild").buildSync({stdin:{resolveDir:require("node:path").resolve("src"),contents:'export {RpgRun} from "./rpg";export {observation,evaluateExtras} from "./playtest-observe";'},bundle:true,platform:"node",outfile:probe,logLevel:"error"});
      const {RpgRun,observation,evaluateExtras}=require(probe);
      const player={id:1,kind:"Cube",role:"Player",p:[0,0,0],rpg:{type:"player",maxHp:999}};
      const mobs=Array.from({length:65},(_,i)=>({id:i+2,kind:"Sphere",p:[0,0,1],rpg:{type:"enemy",speed:0,hp:1}}));
      const game={rows:[player,...mobs],player,hidden:new Set(),physics:{remove(){}},keys:new Set(),time:0,result:""};
      const run=new RpgRun(game);
      for(const mob of mobs){
        game.keys.add("KeyE");run.step(1/60);
        game.keys.delete("KeyE");run.step(1/60);
        run.begin();run.commandBatch([["remove",mob.id]],1);
      }
      const state={rpg:run.status()};
      assert.equal(state.rpg.defeated.length,64);assert.equal(state.rpg.removed.length,64);
      const summary=observation(game,state).rpg;
      assert.equal(summary.defeatedCount,65);assert.equal(summary.removedCount,65);
      assert.equal(evaluateExtras({defeatedAtLeast:65},state,game,new Set()).checks.defeatedAtLeast,true);
      assert.equal(evaluateExtras({defeatedAtLeast:66},state,game,new Set()).checks.defeatedAtLeast,false);
    }
    scene().run("set",{id:2,p:[0,.52,0],s:[1,1,1],role:"Player",rpg:{type:"player",maxHp:5}});
    assert.throws(()=>scene().run("set",{id:2,role:"None"}),/Player role/);
    const enemy=put("Sphere",{p:[0,.5,1.3],rpg:{type:"enemy",speed:0,hp:2,damage:2,radius:1.6}});
    const item=put("Cube",{p:[2.3,.5,0],rpg:{type:"item",key:"prism",radius:.65}});
    const quest=put("Cube",{p:[3.5,.5,0],rpg:{type:"quest",key:"prism",radius:1.2,title:"Deliver prism"}});
    const mark=put("Cube",{p:[-2,.5,0],name:"Replace me"});
    const director=put("Group",{name:"Quest director",script:`
      if(time <= dt){
        if(typeof process !== "undefined" || typeof require !== "undefined" || typeof fetch !== "undefined") throw Error("Unexpected host");
        game.give("rations",2);game.take("rations",1);game.damage(1);game.heal(1);
        game.spawn("Sphere","Lantern",[0,2,0]);game.remove(${mark});game.emit("ready");
      }
      if(keys.includes("KeyW") && game.spawned.length) game.remove(game.spawned[0]);
    `});
    const pristine=JSON.stringify(project.serialize()),count=scene().items.size;
    project.play();
    const s=tick();
    assert.equal(s.rpg.hp,3);assert.equal(s.rpg.inventory.rations,1);
    assert.deepEqual(s.rpg.removed,[mark]);const lantern=s.rpg.spawned[0];
    assert(lantern>director);assert(active().items.has(lantern));assert(!active().items.has(mark));
    assert.equal(active().registry.entityCount(),count);assert(s.rpg.events.some(e=>e.type==="signal"&&e.detail==="ready"));
    assert.deepEqual(tick(["KeyE"],10).rpg.defeated,[],"holding E must not attack repeatedly");
    tick();assert.deepEqual(tick(["KeyE"]).rpg.defeated,[enemy]);assert.equal(hp(),3);
    const moved=tick(["KeyD"],43);assert.equal(moved.rpg.inventory.prism,1);assert(active().game.hidden.has(item));
    assert.equal(moved.rpg.quest,"Deliver prism");assert.equal(moved.result,"");
    const noLantern=tick(["KeyW"]);assert(!active().items.has(lantern));assert(!noLantern.rpg.spawned.length);
    assert.equal(tick(["KeyE"]).result,"You win");assert.equal(active().game.status().rpg.inventory.prism,undefined);
    assert(active().game.status().rpg.events.some(e=>e.type==="quest"&&e.id===quest));
    project.stop();assert.equal(JSON.stringify(project.serialize()),pristine,"transient state leaked into editor");
    assert.equal(scene().registry.entityCount(),count);
    project.play();assert.equal(hp(),5);assert.equal(active().game.status().rpg.inventory.rations,undefined);
    tick([],140);assert.equal(active().game.result,"Game over","sustained contact must lose");project.stop();

    scene().run("set",{id:enemy,p:[-3,.5,0],rpg:{type:"enemy",speed:2,hp:3,damage:1,radius:.8}});
    project.play();const feet=active().rows().find(o=>o.id===enemy).p[0];tick([],40);
    assert(active().rows().find(o=>o.id===enemy).p[0]>feet+.8,"enemy must pursue, not merely damage on overlap");
    project.stop();
    scene().run("set",{id:director,script:'for(let n=0;n<9;n++)game.emit("tick");'});
    project.play();assert.throws(()=>tick(),new RegExp("Script #"+director+": Game command budget"));project.stop();
    scene().run("set",{id:director,script:'game.remove(game.playerId);'});
    project.play();assert.throws(()=>tick(),/ordinary root leaf/);project.stop();
    scene().run("set",{id:director,script:'game.finish("lose");game.finish("win");'});
    project.play();assert.equal(tick().result,"Game over");project.stop();
    scene().run("set",{id:director,script:'if(time<0.03){game.spawn("Sphere","Not persisted",[1,2,3]);return;}game.finish("win");'});
    const saved=JSON.parse(JSON.stringify(project.serialize()));
    project.close();project=new Project(core,saved);project.play();tick();
    assert(active().rows().some(o=>o.name==="Not persisted"));
    assert.equal(tick().result,"You win");project.stop();assert(!scene().rows().some(o=>o.name==="Not persisted"));
    console.log("PASS native RPG: health, pursuit contact, key edges, inventory, quest, death/reset; bounded QuickJS commands, live spawn/remove, authored IDs preserved after Stop/reopen.");
  }finally{project.close();fs.rmSync(tmp,{force:true,recursive:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
