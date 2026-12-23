// A file authored without an editor is then opened by the actual project loader
// and played through in native WASM + game physics. No model or GUI is mocked.
const assert = require("node:assert/strict"), fs = require("node:fs"), os = require("node:os"), path = require("node:path"), { spawnSync } = require("node:child_process");
const skill = path.resolve(require("node:path").resolve(__dirname, ".."), "plugins/tersivo/skills/build-game");
const { setup } = require(path.join(process.env.TERSIVO_EDITOR_ROOT || require("node:path").resolve(__dirname, ".."), "tests/project-test.cjs"));
(async () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "Tersivo file first "));
  let resources;
  try {
    const run = (...args) => spawnSync(process.execPath,[path.join(skill,"scripts/new-game.cjs"),...args],{cwd:workspace,encoding:"utf8"});
    assert.equal(run("2d","Лунная трасса.tersivo").status,0);
    assert.equal(run("3d","Moon Gate.tersivo").status,0);
    const f2 = path.join(workspace,"Лунная трасса.tersivo"), f3 = path.join(workspace,"Moon Gate.tersivo");
    const initial = fs.readFileSync(f2);
    assert.notEqual(run("3d","Лунная трасса.tersivo").status,0);
    assert.deepEqual(fs.readFileSync(f2),initial);
    for(const bad of ["../other.tersivo","C:\\bad.tersivo","nul.tersivo","file.txt"]) assert.notEqual(run("2d",bad).status,0);
    assert.notEqual(run("4d","other.tersivo").status,0);
    const a=JSON.parse(initial),b=JSON.parse(fs.readFileSync(f3));
    // Simulate ordinary workspace edits on only the two brand-new files.
    const gem=a.objects.find(o=>o.role==="Pickup");
    gem.p[0]+=0.4;gem.name="Moonstone";
    const key=b.objects.find(o=>o.trigger?.set==="have_key"), exit=b.objects.find(o=>o.trigger?.require==="have_key");
    key.name="Moon key";key.trigger.set=exit.trigger.require="moon_key";exit.trigger.message="Moon gate open!";
    fs.writeFileSync(f2,JSON.stringify(a));fs.writeFileSync(f3,JSON.stringify(b));
    resources = await setup();
    for(const [f,is2d] of [[f2,true],[f3,false]]) {
      const project=new resources.Project(resources.core,JSON.parse(fs.readFileSync(f)));
      try{
        assert.equal(project.serialize().version,3);
        project.play();
        const game=project.active.game;
        assert.equal(Boolean(game.status().planar),is2d);
        const step=(key,n,dt)=>{game.keys=new Set(key?[key]:[]);for(let i=0;i<n&&!game.result;i++)project.tick(dt);};
        if(is2d) {
          step(null,120,1/120);step("KeyD",420,1/120);
          assert.equal(game.score,3);
        } else {
          step(null,2,1/60);step("KeyD",42,1/60);assert.equal(game.result,"");
          step("KeyA",84,1/60);assert.deepEqual(game.status().flags,["moon_key"]);
          step("KeyD",90,1/60);
        }
        assert.equal(game.result,"You win");
      }finally{project.close();}
    }
    console.log("PASS file-first: closed-editor 2D and 3D file creation, same-name/path protection, customized files reopened by real Project/WASM, both game loops won.");
  }finally{if(resources?.tmp)fs.rmSync(resources.tmp,{recursive:true,force:true});fs.rmSync(workspace,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
