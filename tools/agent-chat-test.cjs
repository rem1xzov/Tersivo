const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),es=require('esbuild'),{chromium}=require('playwright'),{pathToFileURL}=require('url');
const root=path.join(__dirname,'..'),sample=process.env.CHAT_SAMPLE||'WindwardStation';
(async()=>{const {Project,core,tmp}=await require('../tests/project-test.cjs').setup(),p=new Project(core,JSON.parse(fs.readFileSync(path.join(root,'samples',sample+'.tersivo')))),file=path.join(tmp,'chat.cjs');
es.buildSync({entryPoints:[process.env.TERSIVO_CHAT_STORE||path.join(root,'src/chat-memory.ts')],platform:'node',bundle:true,outfile:file});
const {chatStore}=require(file),browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{for(const [width,height,lang] of [[1440,900,'en'],[940,600,'ru']]){
const id=p.info().id,dir=path.join(tmp,'profile-'+lang),sceneId=p.info().current,ru=lang==='ru',ctx={sceneId,scope:'scene',endpoint:'https://fixture.invalid'},proj=path.join(tmp,'Example.tersivo');
let st=chatStore(dir),run,asks=0;st.bind(id,proj);
function seed(prompt,text){const m=st.begin(null,{...ctx,prompt});st.finish(m,'answered',text);}
seed(ru?'Уровень и освещение':'Lighting notes',ru?'Обсудим освещение уровня.':"Let's look at the level lighting.");st.nav('chatNew',{projectId:id});
const title=ru?'Какие объекты есть в сцене?':'Which objects are in the scene?';
seed(title,(ru?'В сцене есть: ':'This scene contains: ')+p.active.rows().filter(o=>o.kind==='Model').slice(0,3).map(o=>o.name).join(', ')+'.');
const previous=st.state().activeId,errors=[],page=await browser.newPage({locale:lang,viewport:{width,height},reducedMotion:ru?'reduce':'no-preference'});page.on('pageerror',e=>errors.push(String(e)));
await page.exposeFunction('call',async(op,a)=>{
if(op==='viewState'){if(a==='rev')return {token:'rev',unchanged:true};const s=p.active;return{token:'rev',revision:1,snapshot:{count:s.items.size,objects:s.rows(),assets:Object.entries(s.assets).map(([id,z])=>({id,name:z.name,type:z.type})),playing:false,platform:'linux',native:true,dirty:false,project:sample,errors:[],collisions:[],campaign:p.info()}};}
if(op==='asset')return p.active.assets[a]?.data;if(op==='chatState')return st.state();if(['chatSelect','chatNew','chatDelete'].includes(op))return st.nav(op,a);
if(op==='ask'){asks++;assert.equal(a.conversation.chatId,st.state().activeId);run=st.begin(a.conversation,{...ctx,prompt:a.prompt});const message=ru?'Поставлю светильник у входа. Примени план, чтобы увидеть его в сцене.':"I'll place a light at the entrance. Review and apply the edit to see it in the scene.";st.finish(run,'proposed',message);return{reviewId:'fixture-review',actions:[{op:'create',kind:'Light',name:'Entry light'}],message};}
if(op==='dismissPlan'){assert.equal(a.reviewId,'fixture-review');st.finish(run,'dismissed');return{};}if(op==='report')errors.push(String(a));return{};});
async function open(){await page.goto(pathToFileURL(path.join(root,'index.html')).href);await page.click('#agentDockTab');await page.waitForFunction(()=>document.querySelectorAll('#chatMessages article').length>=2);}
await open();assert.equal(await page.locator('#chatHeading').innerText(),title);
await page.fill('#prompt',ru?'Добавь лампу у входа':'Add a light by the entrance');await page.keyboard.press('Shift+Enter');assert.equal(asks,0);await page.keyboard.press('Enter');await page.waitForSelector('#apply');assert.equal(asks,1);assert.equal(await page.locator('#chatMessages article').count(),2);assert(await page.locator('#chatNew').isDisabled());
await page.click('#summary');assert.match(await page.locator('#actions').innerText(),/Entry light/);await page.click('#summary');await page.click('#discard');await page.waitForSelector('#chatComposer:visible');
st=chatStore(dir);st.bind(id,proj);await open();await page.waitForFunction(()=>document.querySelectorAll('#chatMessages article').length===4);
const pos=await page.evaluate(()=>{const r=id=>document.getElementById(id).getBoundingClientRect();return[r('agentThread').bottom,r('prompt').top,r('ask').bottom,r('agent').bottom,r('port').height,document.documentElement.scrollWidth];});assert(pos[0]<=pos[1]&&pos[2]<=pos[3]&&pos[4]>180&&pos[5]<=width,JSON.stringify(pos));
if(ru)assert.equal(await page.locator('.chat-message').first().evaluate(e=>getComputedStyle(e).animationName),'none');
if(process.env.SCREENSHOT_DIR){fs.mkdirSync(process.env.SCREENSHOT_DIR,{recursive:true});await page.waitForTimeout(350);await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,'chat-'+width+'-'+lang+'.png')});}
await page.click('#expandAgent');assert(!(await page.locator('#left').isVisible()));await page.click('#expandAgent');await page.click('#chatNew');await page.waitForSelector('#chatEmpty:visible');
if(!(await page.locator('#chatSidebar').isVisible()))await page.click('#chatHistoryToggle');await page.locator('[data-chat-id="'+previous+'"]').click();await page.waitForFunction(()=>document.querySelectorAll('#chatMessages article').length===4);
if(!(await page.locator('#chatSidebar').isVisible()))await page.click('#chatHistoryToggle');await page.click('#chatDelete');await page.click('#chatDeleteCancel');assert.equal(st.state().chats.length,3);await page.click('#chatDelete');await page.click('#chatDeleteConfirm');await page.waitForFunction(()=>document.querySelectorAll('#chatList button').length===2);
assert.deepEqual(errors,[]);await page.close();console.log('PASS chat transcript/plan, restart, switch/new/delete; '+width+'×'+height+' '+lang);
}}finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
