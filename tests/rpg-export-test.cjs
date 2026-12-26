// Exports a real RPG, plays it in Chromium/WebGL, exercises spawn and removal in
// the production player and presses E to turn in the inventory quest.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url"),{chromium}=require("playwright");
(async()=>{
 const {Project,core,tmp,out,exportGame}=await require("./project-test.cjs").setup();
 const project=new Project(core);let browser;
 try {
   const s=project.scene;s.run("set",{id:2,p:[0,.51,0],s:[1,1,1],role:"Player",rpg:{type:"player",maxHp:3}});
   const prism=s.run("create",{kind:"Sphere",name:"prism",p:[0,.5,0],rpg:{type:"item",key:"prism"}});
   s.run("create",{kind:"Group",parent:prism,script:'if (game.pressed("KeyE")) game.finish("lose");'});
   s.run("create",{kind:"Cube",name:"post",p:[1,.5,0],rpg:{type:"quest",key:"prism",title:"Deliver prism"}});
   s.run("create",{kind:"Group",script:`if(time<=dt){game.spawn("Sphere","Lantern",[0,2,0]);}else if(game.spawned.length>0){game.remove(game.spawned[0]);}`});
   for(const f of ["player.js","LICENSE","NOTICE","THREE-LICENSE","Dependencies.txt"])fs.copyFileSync(path.resolve("out",f),path.join(out,f));
   fs.copyFileSync("LICENSE",path.join(tmp,"LICENSE"));
   const {entry}=await exportGame(tmp,"web",s,project.serialize());
   browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:["--enable-unsafe-swiftshader"]});
   const page=await browser.newPage({viewport:{width:720,height:540},locale:"en-US"}),bad=[],net=[];
   page.on("pageerror",e=>bad.push(String(e)));page.on("request",r=>{if(/^https?:/.test(r.url()))net.push(r.url());});
   await page.goto(pathToFileURL(entry).href);await page.waitForFunction(()=>document.querySelector("#hud").textContent.includes("Restart"));
   await page.waitForTimeout(100);assert(!/You win|Game over/.test(await page.textContent("#hud")));
   await page.keyboard.down("e");await page.waitForFunction(()=>/You win|Game over/.test(document.querySelector("#hud").textContent));await page.keyboard.up("e");assert.match(await page.textContent("#hud"),/You win/);
   await page.keyboard.press("r");await page.waitForFunction(()=>!document.querySelector("#hud").textContent.includes("You win"));
   assert.deepEqual(bad,[]);assert.deepEqual(net,[]);
   console.log("PASS exported offline RPG: spawn/remove player draw, pickup + E interaction win, restart with no persisted outcome or network requests.");
 }finally{await browser?.close();project.close();fs.rmSync(tmp,{force:true,recursive:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
