// Actual mobile touch controls on the exported village. No game-state writes.
const assert = require('node:assert/strict');
module.exports = async function(browser,url){
 const page=await browser.newPage({viewport:{width:800,height:450},hasTouch:true,isMobile:true,deviceScaleFactor:1,locale:'en-US'}),errors=[],requests=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
 try {
  await page.goto(url);await page.locator('[data-id="vitals"] progress').waitFor();
  const cdp=await page.context().newCDPSession(page);
  async function press(code){
   const b=await page.locator('#touch-pad button[data-code="'+code+'"]').boundingBox();
   assert(b&&b.width>=44&&b.height>=44,'Touch target for '+code);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2,id:1}]});
  }
  const up=()=>cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const frames=n=>page.evaluate(n=>new Promise(resolve=>{function tick(){if(--n<=0)resolve();else requestAnimationFrame(tick);}requestAnimationFrame(tick)}),n);
  await page.locator('[data-id="journal"]').tap();
  await page.locator('[data-id="resume"]').tap();
  const speaker=page.locator('.gw-dialogue-speaker'),next=page.locator('.gw-dialogue-next');
  await page.locator('#touch-pad button[data-code="KeyE"]').tap();
  await speaker.waitFor({state:'visible'});assert.equal(await speaker.textContent(),'Gatekeeper Rowan');
  await frames(4);
  if(process.env.TERSIVO_BRAMBLE_TOUCH_SHOT)await page.screenshot({path:process.env.TERSIVO_BRAMBLE_TOUCH_SHOT});
  await next.tap();await frames(3);assert.equal(await speaker.textContent(),'Gatekeeper Rowan');
  await next.tap();await speaker.waitFor({state:'hidden'});
  await press('KeyW');try{await page.waitForFunction(()=>document.querySelector('[data-id="bag"]')?.textContent.includes('HerbCase ×1'),null,{timeout:30000})}finally{await up()}
  await page.locator('#touch-restart').tap();
  await page.waitForFunction(()=>document.querySelector('[data-id="vitals"] progress')?.value===5&&document.querySelector('[data-id="bag"]')?.textContent.includes('Empty'));
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log('PASS Bramblehaven exported village on emulated 800×450 phone: touch-only journal, NPC dialogue, Next/Close, road travel, pickup and restart.');
 } finally {await page.close();}
};
