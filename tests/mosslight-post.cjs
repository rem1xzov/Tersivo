/* Exercise the shipped RPG through the editor's actual WASM Project/Play entry
 * and the actual standalone HTML5 entry. No provider, network or page-side
 * writes to the game state. TERSIVO_MOSSLIGHT_SHOT may name an optional file.
 * Set CHROME_EXECUTABLE for a locally installed Chromium. */
const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path"), {pathToFileURL}=require("node:url");
const root=path.join(__dirname,".."), artifacts=process.env.TERSIVO_OUT||path.join(root,"out");
async function main(){
 const {core,Project,exportGame,tmp,out}=await require("./project-test.cjs").setup();
 let p,browser;
 try{
  const doc=JSON.parse(fs.readFileSync(path.join(root,"samples/MosslightPost.tersivo")));
  p=new Project(core,doc);
  const original=p.scene.rows(),keeper=original.find(x=>x.id===2);
  assert.equal(keeper.rpg.type,"player");
  assert.equal(keeper.character3d.view,"third");
  const art=JSON.parse(Buffer.from(doc.assets[keeper.asset].data.split(",")[1],"base64"));
  assert.deepEqual(art.animations.map(x=>x.name),["Idle","Walk","Run","Jump"]);
  assert.ok(art.animations.every(a=>a.channels.length>0&&a.samplers.length===a.channels.length));
  assert.equal(p.serialize().ui.length,8);
  p.play();
  const g=p.active.game, status=()=>g.status();
  function frames(keys,limit,until=()=>false){
    g.keys.clear();for(const k of keys)g.keys.add(k);
    let i=0;while(i<limit&&!until()){p.tick(1/60);i++;}
    g.keys.clear();return i;
  }
  assert.equal(status().rpg.hp,5);
  frames(["KeyE"],1);frames([],2);
  assert.equal(g.result,"","Pressing E at the start is not a win.");
  frames(["KeyA"],110,()=>status().rpg.inventory.prism===1);
  assert.equal(status().rpg.inventory.prism,1,"Walk west to collect the signal prism.");
  frames(["KeyD"],160,()=>g.player.p[0]>=3.7);
  assert.equal(g.result,"","Reaching the post is not enough; interact.");
  assert.ok(status().rpg.events.some(e=>e.type==="signal"&&e.detail==="beaconLit"),"Inventory lights the destination via the real TypeScript script.");
  frames(["KeyE"],1);assert.equal(g.result,"You win");
  assert.ok(!status().rpg.inventory.prism,"Quest consumes the carried item.");
  p.stop();assert.deepEqual(p.scene.rows(),original);
  p.play();for(let i=0;i<1200&&!p.active.game.result;i++)p.tick(1/60);
  assert.equal(p.active.game.result,"Game over","Unopposed contact eventually depletes HP.");
  assert.equal(p.active.game.status().rpg.hp,0);
  p.stop();assert.deepEqual(p.scene.rows(),original);
  console.log("PASS Mosslight: real WASM project, pickup, quest payment/interaction, victory and loss; Stop restores authored state.");
  if(process.argv.includes("--core"))return;
  for(const name of ["player.js","THREE-LICENSE","Dependencies.txt","LICENSE","NOTICE"])fs.copyFileSync(path.join(artifacts,name),path.join(out,name));
  fs.copyFileSync(path.join(root,"LICENSE"),path.join(tmp,"LICENSE"));
  const game=await exportGame(tmp,"web",p.scene,p.serialize());
  const {chromium}=require("playwright");
  browser=await chromium.launch({...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),args:["--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader"]});
  const page=await browser.newPage({viewport:{width:960,height:600},locale:"en-US"}),errors=[],requests=[];
  page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
  await page.goto(pathToFileURL(game.entry).href);
  await page.waitForFunction(()=>document.querySelector('[data-id="vitals"] progress')?.max===5);
  assert.ok(await page.locator("canvas").evaluate(c=>Boolean(c.getContext("webgl2"))));
  await page.getByRole("button",{name:"Field journal"}).click();
  await page.getByText("Find the western prism; return to the eastern lantern.").waitFor({state:"visible"});
  await page.getByRole("button",{name:"Continue",exact:true}).click();
  // Give the canvas focus, not its authored buttons, before sending movement.
  await page.locator("canvas").click({position:{x:400,y:260},force:true});
  if(process.env.TERSIVO_MOSSLIGHT_SHOT)await page.screenshot({path:process.env.TERSIVO_MOSSLIGHT_SHOT});
  await page.keyboard.down("a");
  try {await page.waitForFunction(()=>document.querySelector('[data-id="bag"]')?.textContent.includes("prism ×1"),null,{timeout:30000});}
  finally{await page.keyboard.up("a");}
  await page.keyboard.down("d");
  try{
    // Use real Interact clicks every few rendered frames while crossing the
    // causeway. Wall-clock delays alone aren't portable to a software GPU.
    let won=false;
    for(let i=0;i<60&&!won;i++){
      await page.getByRole("button",{name:"Interact",exact:true}).click({force:true,timeout:5000});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
      won=(await page.locator('[data-id="task"]').textContent()).includes("You win");
    }
    assert.ok(won,"The exported keeper must hand in the prism through the actual HUD button.");
  }finally{await page.keyboard.up("d");}
  assert.match(await page.locator('[data-id="bag"]').textContent(),/Empty/);
  await page.keyboard.press("r");
  await page.waitForFunction(()=>document.querySelector('[data-id="vitals"] progress')?.value===5&&document.querySelector('[data-id="bag"]')?.textContent.includes("Empty"));
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log("PASS actual offline HTML/WebGL RPG: menu, inventory, HUD interaction, win and restart; zero external requests.");
  await page.close();
  await require("./mosslight-touch.cjs")(browser,pathToFileURL(game.entry).href);
 }finally{if(browser)await browser.close();if(p)p.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
