// Mobile Chromium with real CDP touch events, never keyboard/logic injection.
// Exercises the very same exported file, not a separately staged fixture.
const assert=require("node:assert/strict");
module.exports=async function(browser,url){
 const page=await browser.newPage({viewport:{width:800,height:450},hasTouch:true,isMobile:true,deviceScaleFactor:1,locale:"en-US"}), errors=[], net=[];
 page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>{if(/^https?:/.test(r.url()))net.push(r.url())});
 try {
  await page.goto(url);await page.locator('[data-id="vitals"] progress').waitFor();
  const cdp=await page.context().newCDPSession(page);
  async function press(code){
   // Resume updates the touch pad on the next animation frame. Wait for the
   // actual visible target rather than racing that frame on slower CI hosts.
   const target=page.locator('#touch-pad button[data-code="'+code+'"]');
   await target.waitFor({state:"visible",timeout:10000});
   const b=await target.boundingBox();
   assert.ok(b&&b.width>=44&&b.height>=44,"Visible touch target for "+code);
   await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2,id:1}]});
  }
  const up=()=>cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  const frames=n=>page.evaluate(n=>new Promise(resolve=>{function tick(){if(--n<=0)resolve();else requestAnimationFrame(tick);}requestAnimationFrame(tick)}),n);
  await page.locator('[data-id="journal"]').tap();
  await page.locator('[data-id="resume"]').tap();
  await press("KeyA");
  try{await page.waitForFunction(()=>document.querySelector('[data-id="bag"]')?.textContent.includes("prism ×1"),null,{timeout:30000})}finally{await up()}
  for(let i=0;i<35;i++){
   await press("KeyD");try{await frames(6)}finally{await up()}
   await page.locator('[data-id="use"]').tap();await frames(2);
   if((await page.locator('[data-id="task"]').textContent()).includes("You win"))break;
  }
  assert.match(await page.locator('[data-id="task"]').textContent(),/You win/);
  await page.locator("#touch-restart").tap();
  await page.waitForFunction(()=>document.querySelector('[data-id="vitals"] progress')?.value===5&&document.querySelector('[data-id="bag"]')?.textContent.includes("Empty"));
  if(process.env.TERSIVO_MOSSLIGHT_TOUCH_SHOT)await page.screenshot({path:process.env.TERSIVO_MOSSLIGHT_TOUCH_SHOT});
  assert.deepEqual(errors,[]);assert.deepEqual(net,[]);
  console.log("PASS exported RPG on emulated 800×450 phone: touch-only journal, pickup, interact, victory and restart.");
 }finally{await page.close();}
}
