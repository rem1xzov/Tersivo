/* Acceptance of the shipped village using the native C++/WASM Project Play
 * API and the exported offline HTML file. Inputs are ordinary game controls;
 * neither test modifies a game transform, inventory or result directly. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const root = path.join(__dirname,'..');
const artifacts = process.env.TERSIVO_OUT || path.join(root,'out');
const sample = path.join(root,'samples/Bramblehaven.tersivo');
async function main(){
 const {Project,core,exportGame,tmp,out} = await require('./project-test.cjs').setup();
 let p,browser;
 try {
  const doc = JSON.parse(fs.readFileSync(sample));
  p = new Project(core,doc);
  const original = p.scene.rows();
  const find=name=>original.find(o=>o.name===name);
  const terrain=original.find(o=>o.terrain);
  assert.equal(terrain.terrain.size,28);
  assert.equal(terrain.terrain.water,true);
  assert.equal(terrain.terrain.roads,true);
  assert.equal(original.filter(o=>/^(Cottage|Lodge) \d/.test(o.name)).length,3);
  assert.equal(original.filter(o=>/^(Oak|Birch|Pine) \d/.test(o.name)).length,12);
  assert.equal(original.filter(o=>o.kind==='Model'&&o.body==='Static').length,15);
  assert.deepEqual(original.filter(o=>o.rpg?.chain).map(o=>o.rpg.chain.id),['market','smith','beacon']);
  const actor=JSON.parse(Buffer.from(doc.assets[find('Moss courier').asset].data.split(',')[1],'base64'));
  assert.deepEqual(actor.animations.map(a=>a.name),['Idle','Walk','Run','Jump']);
  assert(!JSON.stringify(doc).includes('http://'));
  const verifyRun=(verify)=>{
   p.play();
   const g=p.active.game;const status=()=>g.status();
   const advance=(keys=[],limit=1,until=()=>false)=>{
    g.keys.clear();keys.forEach(k=>g.keys.add(k));let i=0;
    for(;i<limit&&!until()&&!g.result;i++)p.tick(1/60);
    g.keys.clear();return i;
   };
   const interact=()=>{advance(['KeyE']);advance();};
   const moveTo=x=>{advance([g.player.p[0]<x?'KeyW':'KeyS'],420,()=>Math.abs(g.player.p[0]-x)<.08);advance([],4);assert.ok(Math.abs(g.player.p[0]-x)<.16,'Cannot reach '+x+' from real input: '+g.player.p);};
   const talk=speaker=>{
    interact();assert.equal(status().rpg.dialogue?.speaker,speaker,JSON.stringify(status().rpg));
    const n=status().rpg.dialogue.total;
    for(let i=1;i<=n;i++){interact();if(i<n)assert.equal(status().rpg.dialogue?.index,i);}
    assert.equal(status().rpg.dialogue,null);
   };
   verify({g,status,advance,interact,talk,moveTo});
   p.stop();assert.deepEqual(p.scene.rows(),original,'Play must leave the editable village unchanged.');
  };
  verifyRun(({g,status,advance,moveTo,talk,interact})=>{
   assert.equal(status().rpg.maxHp,5);
   const patrolStart=structuredClone(g.rows.find(o=>o.id===8).p);
   advance([],3);
   talk('Gatekeeper Rowan');
   assert.equal(g.result,'');
   assert.deepEqual(status().rpg.completedQuests,[]);
   assert.match(status().rpg.quest,/lost case/);
   moveTo(-6.25);
   assert.equal(status().rpg.inventory.HerbCase,1,'Walk along the real road to collect the case.');
   assert.ok(Math.hypot(...g.rows.find(o=>o.id===8).p.map((v,i)=>v-patrolStart[i]))>.2,'The watch actually patrols.');
   moveTo(-3.55);talk('Herbalist Fern');
   assert.deepEqual(status().rpg.completedQuests,['market']);
   assert.deepEqual(status().rpg.inventory,{BrassSeal:1});
   assert.match(status().rpg.quest,/blacksmith/);
   const patrol=g.rows.find(o=>o.id===7);
   assert.ok(status().rpg.npc.some(o=>o.id===7&&o.mode==='patrol'),'Enemy patrols until it sees the player.');
   moveTo(.6);advance([],120,()=>Math.hypot(patrol.p[0]-g.player.p[0],patrol.p[2]-g.player.p[2])<=1);
   assert.ok(status().rpg.hp<5,'Enemy earns actual contact damage.');
   assert.ok(status().rpg.npc.some(o=>o.id===7&&o.mode==='chase'),'Enemy switches to chase.');
   interact();interact();assert.ok(status().rpg.defeated.includes(7),'Two interactions defeat the actual wisp.');
   moveTo(2.6);talk('Blacksmith Ash');
   assert.deepEqual(status().rpg.completedQuests,['market','smith']);
   assert.deepEqual(status().rpg.inventory,{LanternOil:1});
   advance([],6);assert.ok(status().rpg.events.some(e=>e.type==='signal'&&e.detail==='oilSent'));
   assert.ok(status().rpg.events.some(e=>e.type==='signal'&&e.detail==='oilLamp'),'Separate scripted lantern receives oilReady and emits observable event.');
   assert.ok(g.rows.find(o=>o.id===10).s[0]>.3);
   moveTo(9.6);talk('Beacon Keeper Reed');
   assert.deepEqual(status().rpg.completedQuests,['market','smith','beacon']);
   assert.deepEqual(status().rpg.inventory,{});
   assert.equal(g.result,'You win');
  });
  verifyRun(({g,status,advance,moveTo,interact})=>{
   // Ignore the herbalist, sprint through the wisp's reach, and try the final
   // quest. A chained quest must not accept an out-of-order visit.
   moveTo(9.6);interact();
   assert.equal(g.result,'');assert.deepEqual(status().rpg.completedQuests,[]);
   assert.ok(status().rpg.events.some(e=>e.type==='questLocked'&&e.id===6));
   moveTo(.6);advance([],1200);assert.equal(g.result,'Game over');assert.equal(status().rpg.hp,0);
  });
  console.log('PASS Bramblehaven native Project/WASM: terrain physics, NPC patrol/dialogues, full ordered chain, locked quest, enemy damage/defeat/loss, script mailbox, Play/Stop isolation.');
  if(process.argv.includes('--core'))return;
  for(const name of ['player.js','THREE-LICENSE','Dependencies.txt','LICENSE','NOTICE'])fs.copyFileSync(path.join(artifacts,name),path.join(out,name));
  fs.copyFileSync(path.join(root,'LICENSE'),path.join(tmp,'LICENSE'));
  const game=await exportGame(tmp,'web',p.scene,p.serialize());
  if(process.env.TERSIVO_BRAMBLE_EXPORT){
   const target = path.resolve(process.env.TERSIVO_BRAMBLE_EXPORT);
   if(fs.existsSync(target))throw Error('Use a new empty export target');
   fs.cpSync(game.dir,target,{recursive:true});
  }
  const {chromium}=require('playwright');
  browser=await chromium.launch({...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
  const page=await browser.newPage({viewport:{width:1280,height:800},locale:'en-US'}),errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
  const url=pathToFileURL(game.entry).href;
  await page.goto(url);
  await page.waitForFunction(()=>document.querySelector('[data-id="vitals"] progress')?.max===5);
  const frames=n=>page.evaluate(n=>new Promise(resolve=>{function tick(){if(--n<=0)resolve();else requestAnimationFrame(tick);}requestAnimationFrame(tick)}),n);
  const dlg=page.locator('.gw-dialogue');
  const next=page.locator('.gw-dialogue-next');
  const name=page.locator('.gw-dialogue-speaker');
  const bag=page.locator('[data-id="bag"]');
  const say=async speaker=>{
   await name.waitFor({state:'visible'});assert.equal(await name.textContent(),speaker);
   await next.click();await frames(3);assert.equal(await name.textContent(),speaker);
   await next.click();await dlg.waitFor({state:'hidden'});
  };
  await page.locator('[data-id="journal"]').click();
  await page.getByText('Travel east along the road; speak to the villagers with E.').waitFor({state:'visible'});
  await page.locator('[data-id="resume"]').click();
  await page.locator('canvas').click({position:{x:430,y:300},force:true});
  assert.ok(await page.locator('canvas').evaluate(c=>Boolean(c.getContext('webgl2'))));
  await page.locator('[data-id="use"]').click();
  await name.waitFor({state:'visible'});await frames(7);
  if(process.env.TERSIVO_BRAMBLE_DIALOGUE)await page.screenshot({path:process.env.TERSIVO_BRAMBLE_DIALOGUE});
  await say('Gatekeeper Rowan');
  await page.keyboard.down('w');
  try{await page.waitForFunction(()=>document.querySelector('[data-id="bag"]')?.textContent.includes('HerbCase ×1'),null,{timeout:30000});}
  finally{await page.keyboard.up('w');}
  // Walk east and interact periodically; each iteration waits for simulation
  // frames. Avoid fixed wall-clock sleeps on slower CI software renderers.
  const approach = async speaker=>{
   for(let i=0;i<100;i++){
    // Stop before opening a dialogue; otherwise leaving speaking range during
    // Playwright's click can close it. Do not rely on software GPU frame rate.
    await page.keyboard.down('w');
    try{await frames(3);}finally{await page.keyboard.up('w');}
    await frames(2);
    await page.locator('[data-id="use"]').click({force:true,timeout:5000});await frames(3);
    if(await name.isVisible()){
     const n=await name.textContent();if(n===speaker)return;
     // Close a different legitimate conversation before continuing east.
     for(let j=0;j<4&&await next.isVisible();j++){await next.click();await frames(3);}
    }
   }
   throw Error('Could not reach '+speaker+' in exported game');
  };
  await approach('Herbalist Fern');await say('Herbalist Fern');
  assert.match(await bag.textContent(),/BrassSeal ×1/);
  await approach('Blacksmith Ash');await say('Blacksmith Ash');
  assert.match(await bag.textContent(),/LanternOil ×1/);
  await approach('Beacon Keeper Reed');
  if(process.env.TERSIVO_BRAMBLE_FINAL)await page.screenshot({path:process.env.TERSIVO_BRAMBLE_FINAL});
  await say('Beacon Keeper Reed');
  assert.match(await page.locator('[data-id="task"]').textContent(),/You win/);
  assert.match(await bag.textContent(),/Empty/);
  await page.keyboard.press('r');
  await page.waitForFunction(()=>document.querySelector('[data-id="vitals"] progress')?.value===5&&document.querySelector('[data-id="bag"]')?.textContent.includes('Empty'));
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log('PASS Bramblehaven offline HTML/WebGL: real keyboard and authored HUD dialogue buttons, complete three-part quest and restart, zero external requests.');
  await page.close();
  if(process.env.TERSIVO_BRAMBLE_TOUCH_SHOT || process.argv.includes('--touch'))await require('./bramblehaven-touch.cjs')(browser,url);
 }finally{if(browser)await browser.close();if(p)p.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
