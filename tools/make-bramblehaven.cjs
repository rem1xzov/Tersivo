// Reproducible, hand-authored RPG village using Tersivo's real terrain generator.
// This is an offline sample, not the output of a paid language model.
const fs = require('node:fs');
const path = require('node:path');
const es = require('esbuild');
const Module = require('node:module');
const {Color} = require('three');
const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'samples/MosslightPost.tersivo'), 'utf8');
const m = JSON.parse(src);
const art = Object.fromEntries(Object.entries(m.assets).map(([id,a]) => [a.name,[id,a]]));
for (const name of ['WillowCrossing','WindwardStation']) {
  const existing = JSON.parse(fs.readFileSync(path.join(root,'samples',name+'.tersivo')));
  for(const [id,a] of Object.entries(existing.assets))if(a.type==='Model')art[a.name] ||= [id,a];
}
const { expandWorld, terrainHeight, worldAsset, worldCatalog } = (() => {
  const result = es.buildSync({ stdin:{contents:'export * from "./world-generator"; export {terrainHeight} from "./world-terrain"; export {worldAsset,worldCatalog} from "./world-assets";',resolveDir:path.join(root,'src')}, bundle: true, write: false, platform: 'node', format: 'cjs', logLevel: 'error' });
  const mod = new Module(__filename);
  mod.filename = __filename; mod.paths = module.paths;
  // Compile the checked-in source bundle, never user/game scripts.
  mod._compile(result.outputFiles[0].text, __filename);
  return mod.exports;
})();
const cfg = {op:'world',seed:212518,size:28,biome:'temperate',relief:1.6,water:true,trees:12,buildings:3,roads:true,p:[0,0,0]};
const assets = {}, objects = [];
const h=(x,z)=>terrainHeight(cfg,x,z), pt=(x,z,y=0)=>[x,h(x,z)+y,z];
const playerClips={idle:0,walk:1,run:2,jump:3};
function mesh(kind,name,p,s=[1,1,1],opts={}){
 const id=objects.length+1;objects.push({id,kind,name,p,r:[0,0,0],s,...opts});return id;
}
function importAsset(id,a){assets[id]=a;return id;}
function model(name,p,source,s=1,opts={}){
 const a=typeof source==='string'?art[source+'.gltf']:source;if(!a)throw Error('Missing art: '+source);
 return mesh('Model',name,p,typeof s==='number'?[s,s,s]:s,{asset:importAsset(...a),...opts});
}
function variant(suffix,name,cape,trim){
 const g=JSON.parse(Buffer.from(art['Mosslight courier.gltf'][1].data.split(',')[1],'base64'));
 g.asset.generator='Tersivo Bramblehaven Workshop';
 for(const a of g.materials){const c=a.name==='#347f80'?cape:a.name==='#f3b657'?trim:undefined;if(!c)continue;const rgb=new Color(c).toArray();a.pbrMetallicRoughness.baseColorFactor=[...rgb,1];if(a.emissiveFactor)a.emissiveFactor=rgb.map(v=>.58*v);}
 return ['4e4bc88e-7205-4636-8c95-cac6e8eb20'+suffix,{type:'Model',name:name+'.gltf',data:'data:model/gltf+json;base64,'+Buffer.from(JSON.stringify(g)).toString('base64')}];
}
const rowan=variant('01','Rowan gatekeeper','#b96c36','#e9cd86');
const herb=variant('02','Herbalist','#82934e','#eae8be');
const smith=variant('03','Blacksmith','#a04f48','#d3c3a9');
const lantern=variant('04','Beacon keeper','#53548d','#ffd16b');
const guard=variant('05','Village watch','#3f657a','#dac395');
const gift=art['Field Case.gltf'];
const p= model('Moss courier',pt(-10,0,.82),'Mosslight courier',1,{r:[0,-90,0],role:'Player',speed:3.3,bounce:0,character3d:{view:'third',distance:5.7,eyeHeight:.5,runMultiplier:1.65,jumpSpeed:4.7,clips:playerClips},collider3d:{parts:[{shape:'capsule',size:[.51,1.26,.51]}]},rpg:{type:'player',maxHp:5}});
const welcome=model('Gatekeeper Rowan',pt(-8.55,.3,.76),rowan,1,{r:[0,90,0],rpg:{type:'npc',radius:2,dialogue:['Welcome to Bramblehaven, courier.','Find the case by the western trail and take it to the herbalist.']}});
const herbcase=model('Lost herb case',pt(-6.25,0,.05),gift,.8,{rpg:{type:'item',key:'HerbCase',amount:1,radius:1.25}});
const market=model('Herbalist Fern',pt(-3,.5,.75),herb,1,{r:[0,90,0],rpg:{type:'quest',radius:1.75,key:'HerbCase',title:'Bring the herbalist the lost case',chain:{id:'market',reward:{key:'BrassSeal',amount:1}},dialogue:['My case! The village can make medicine again.','Take this brass seal to the blacksmith for lantern oil.']}});
const metal=model('Blacksmith Ash',pt(3,.5,.75),smith,1,{r:[0,90,0],rpg:{type:'quest',radius:1.75,key:'BrassSeal',title:'Exchange the brass seal with the blacksmith',chain:{id:'smith',requires:'market',reward:{key:'LanternOil'}},dialogue:['A seal from Fern? The harbor lamp needs this oil.','Take it east to Beacon Keeper Reed.']}});
const destination=model('Beacon Keeper Reed',pt(10,.5,.75),lantern,1,{r:[0,90,0],rpg:{type:'quest',radius:1.75,key:'LanternOil',title:'Bring the oil to the eastern beacon keeper',chain:{id:'beacon',requires:'smith',finish:true},dialogue:['The oil has arrived! The harbor beacon will shine again.','Safe passage for the village. Thank you, Moss courier.']},feedback:{event:'win',particles:'sparks',sound:'none',volume:0}});
const enemy=model('Thorn wisp',pt(.6,-.65,.72),'Bramble wisp',1,{rpg:{type:'enemy',radius:1.2,hp:2,damage:1,speed:.83,aggro:2.8,navigate:true,clearance:.4,patrol:[[.6,-.65],[1.7,-.65],[.6,-.65]]}});
const watch=model('Village watch',pt(-.1,-1.7,.75),guard,.95,{animation:{clip:1,speed:.75},r:[0,90,0],rpg:{type:'npc',radius:1.1,speed:1.05,clearance:.3,patrol:[[-.1,-1.7],[-2.6,-1.7],[-.8,-1.7]],dialogue:['I keep the main road safe, but a thorn wisp still patrols it.','Use E twice while close to defeat it. Avoid lingering in its reach.']}});
const relay=model('Eastern beacon',pt(10.2,-1.7,0),'Relay Lantern',1.8,{r:[0,24,0]});
const glow=mesh('Sphere','Beacon crystal',pt(10.2,-1.7,1.9),[.14,.14,.14],{color:'#ffe5a0',script:`if (!game.state.lit && game.messages.some(m => m.key === "oilReady" && m.value === true)) {
  game.state.lit = true; game.emit("oilLamp");
}
const glow: number = game.state.lit ? .40+.06*Math.sin(time*5) : .14;
self.s = [glow,glow,glow];`});
// Separate authored scripts communicate through the next-tick mailbox. The
// smith's lamp notices real inventory, sends a signal to the eastern beacon,
// and pulses only when the courier has actually received oil. Both stay lit
// after the final quest consumes the oil.
model('Smiths signal lantern',pt(3,-1.7,0),'Relay Lantern',.95);
mesh('Sphere','Smiths oil signal',pt(3,-1.7,1.05),[.13,.13,.13],{color:'#9de7b8',script:`const oil: boolean = (game.inventory.LanternOil || 0) > 0;
if (oil && !game.state.sent) {
  game.send(${glow}, "oilReady", true); game.state.sent = true; game.emit("oilSent");
}
const glow: number = game.state.sent ? .23+.03*Math.sin(time*5) : .13;
self.s = [glow,glow,glow];`});
// Dawn lighting, an editor overview, and real generated terrain + rocks, flora,
// roads, lake and three catalog structures. Editable, not baked screenshot art.
mesh('Camera','Village overview',[21,15,20],[1,1,1],{r:[-29,46,0]});
mesh('Light','Warm dawn',[8,18,11],[1,1,1],{light:'Directional',color:'#ffe9cb',intensity:2});
const generated=expandWorld(cfg,worldCatalog);
// All generated objects are ordinary validated scene rows. Host catalog assets
// are attached using exactly the same catalog as ordinary agent placement.
for(const {op,tag,...r} of generated){
 if(r.kind==='Model' && !assets[r.asset]){
  importAsset(r.asset, worldAsset(r.asset));
 }
 mesh(r.kind,r.name,r.p,r.s,{...r,id:objects.length+1});
}
// Hand place useful village landmarks and ornament without obstructing the road.
// Generated settlement sites face north, toward the road. Keep entrance paths
// unobstructed. Market boxes, rails and lichen receive real reused glTF meshes.
for (const [name,x,z,k,yaw,scale] of [
 ['Fern herb boxes',-4.8,2.25,'Field Case',18,.84],['Fern supplies',-4.2,2.9,'Field Case',-7,.63],
 ['Village gate rail',-10.5,2.5,'Split Rail',10,1.4],['Western trail rail',-10.5,-2.5,'Split Rail',-5,1.4],
 ['Fern garden rail',-6.1,3.8,'Split Rail',0,1.1],['Smith garden rail',1.5,3.8,'Split Rail',0,.9],
 ['Harbor lane rail',8.4,2.9,'Split Rail',6,1.12],['Lakeside limestone',7.9,-4.7,'Lichen Boulders',38,1.08],
 ['Herb roadside stones',-7.8,2.2,'Lichen Boulders',21,.82],['East lane stones',11.1,2.9,'Lichen Boulders',80,.95],
 ['Old beacon oak',11.2,-2.5,'Valley Oak',24,1.07], ['Gate shade birch',-9.2,-3.3,'Silver Birch',17,1.03],
 ['Smith wind rotor',.9,3.1,'Wind Rotor',0,.9]
]) model(name,pt(x,z,.025),k,scale,{r:[0,yaw,0]});
const doc={version:3,id:'4e4bc88e-7205-4636-8c95-cac6e8eb2000',title:'Bramblehaven',menu:false,current:'village',start:'village',levels:[{id:'village',name:'Bramblehaven village',next:null,music:null,objects}],prefabs:[],assets,ui:[
 {id:'vitals',kind:'health',anchor:'top-left',label:'Vitality'},
 {id:'task',kind:'objective',anchor:'top-left',label:'Quest'},
 {id:'bag',kind:'inventory',anchor:'top-right',label:'Courier bag'},
 {id:'journal',kind:'button',anchor:'bottom-right',label:'Field journal',action:'openMenu'},
 {id:'use',kind:'button',anchor:'bottom-right',label:'Interact',action:'interact'},
 {id:'journalTitle',kind:'label',anchor:'center',screen:'menu',label:'Bramblehaven'},
 {id:'journalText',kind:'label',anchor:'center',screen:'menu',label:'Travel east along the road; speak to the villagers with E.'},
 {id:'resume',kind:'button',anchor:'center',screen:'menu',label:'Continue',action:'closeMenu'}
]};
fs.writeFileSync(path.join(root,'samples/Bramblehaven.tersivo'),JSON.stringify(doc,null,2)+'\n');
