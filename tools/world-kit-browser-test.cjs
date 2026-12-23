const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),{chromium}=require("playwright"),{pathToFileURL}=require("node:url");
const root=path.join(__dirname,".."),shot=process.env.TERSIVO_WORLD_SHOTS;
async function run(){
 const {Project,core,tmp,out,exportGame}=await require("../tests/project-test.cjs").setup();
 let p,browser;try{
 const sample=JSON.parse(fs.readFileSync(path.join(root,"samples/WillowCrossing.tersivo")));
 p=new Project(core,sample);
 for(const name of ["player.js","LICENSE","NOTICE","THREE-LICENSE","Dependencies.txt"])fs.copyFileSync(path.join(root,"out",name),path.join(out,name));
 fs.copyFileSync(path.join(root,"LICENSE"),path.join(tmp,"LICENSE"));
 const {entry}=await exportGame(tmp,"web",p.scene,p.serialize());
 const bad=[],net=[],requested=new Set();
 browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:["--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader"]});
 const size={width:1250,height:840},ed=await browser.newPage({viewport:size});
 function watch(page){page.on("pageerror",e=>bad.push(String(e)));page.on("request",r=>{if(/^https?:/.test(r.url()))net.push(r.url())});}
 watch(ed);await ed.exposeFunction("call",(op,a)=>{
  const scene=p.scene;
  if(op==="viewState"){if(a==="1")return {token:"1",unchanged:true};return {token:"1",revision:1,snapshot:{revision:1,campaign:p.info(),objects:scene.rows(),assets:Object.entries(scene.assets).map(([id,z])=>({id,name:z.name,type:z.type})),game:null,errors:[],collisions:[],platform:"linux",native:true,count:scene.items.size,playing:false,frame:0,undo:false,redo:false,project:"Willow Crossing"}};}
  if(op==="asset"){requested.add(a);return scene.assets[a].data;}
  if(op==="report"){bad.push(String(a));return {};}if(op==="mcpEvidence")return {external:[]};if(op==="key")return {saved:false};return {};
 });
 await ed.goto(pathToFileURL(path.join(root,"index.html")).href);
 await ed.locator("#tree button").filter({hasText:"Keeper's cottage"}).click();
 await ed.waitForFunction(()=>/Model\s*#2/.test(document.querySelector('#title')?.textContent));
 await ed.waitForTimeout(800);
 assert.equal(requested.size,7);
 if(shot){fs.mkdirSync(shot,{recursive:true});await ed.screenshot({path:path.join(shot,"willow-editor.png")});}
 const game=await browser.newPage({viewport:{width:1080,height:760}});
 watch(game);await game.goto(pathToFileURL(entry).href);await game.waitForSelector("canvas");
 let pixels;for(let i=0;i<8;i++){
   await game.waitForTimeout(250);const frame=await game.locator("canvas").screenshot();
   pixels=await game.evaluate(async data=>{const img=await createImageBitmap(await(await fetch("data:image/png;base64,"+data)).blob());const cv=document.createElement("canvas");cv.width=img.width;cv.height=img.height;const c=cv.getContext("2d");c.drawImage(img,0,0);img.close();const rgba=c.getImageData(0,0,cv.width,cv.height).data,stats={roof:0,leaves:0,paleWalls:0};for(let k=0;k<rgba.length;k+=4){const [r,g,b]=rgba.subarray(k,k+3);if(r>95&&r>g*1.17&&g>b*1.08)stats.roof++;if(g>75&&g>r*1.04&&g>b*1.12)stats.leaves++;if(r>115&&g>105&&r>b*1.13&&Math.abs(r-g)<45)stats.paleWalls++;}return stats;},frame.toString("base64"));
   if(pixels.roof>600&&pixels.leaves>2400&&pixels.paleWalls>900){if(shot)fs.writeFileSync(path.join(shot,"willow-export.png"),frame);break;}
 }
 assert(pixels.roof>600&&pixels.leaves>2400&&pixels.paleWalls>900,JSON.stringify(pixels));
 assert.deepEqual(bad,[]);assert.deepEqual(net,[]);
 console.log("PASS real editor opens/selects cottage, loads seven embedded 3D assets; offline exported WebGL scene shows colored roof, foliage and walls with no network.",pixels);
 }finally{await browser?.close();p?.close();fs.rmSync(tmp,{recursive:true,force:true});}}
run().catch(e=>{console.error(e);process.exitCode=1;});