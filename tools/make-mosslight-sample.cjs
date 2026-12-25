// Rebuild the checked-in, offline Mosslight Post sample. All character, spirit,
// prism art and animation below are original Tersivo assets, released under MIT.
const fs = require("node:fs");
const path = require("node:path");
const T = require("three");
const dir = path.join(__dirname, "..");
const teal = "#347f80", ink = "#283746", honey = "#f3b657", cream = "#e7d6a5";
const quat = (x=0,y=0,z=0) => new T.Quaternion().setFromEuler(new T.Euler(x,y,z)).toArray();
function model(label, draw) {
  const materials=[], meshes=[], nodes=[], animations=[], bufferViews=[], accessors=[], bytes=[];
  const shapes=new Map(), palette=new Map();
  let length=0;
  function accessor(values, type, dim) {
    const data=Buffer.alloc(values.length*4);
    values.forEach((v,i)=>data.writeFloatLE(v,i*4));
    const min=Array(dim).fill(Infinity), max=Array(dim).fill(-Infinity);
    values.forEach((v,i)=>{min[i%dim]=Math.min(min[i%dim],v);max[i%dim]=Math.max(max[i%dim],v);});
    const bufferView=bufferViews.push({buffer:0,byteOffset:length,byteLength:data.length})-1;
    bytes.push(data);length+=data.length;
    return accessors.push({bufferView,componentType:5126,count:values.length/dim,type,min,max})-1;
  }
  function geometry(kind) {
    const g=({box:()=>new T.BoxGeometry(1,1,1),gem:()=>new T.OctahedronGeometry(.5),ball:()=>new T.IcosahedronGeometry(.5),stem:()=>new T.CylinderGeometry(.5,.46,1,7),skirt:()=>new T.CylinderGeometry(.29,.50,1,8),cone:()=>new T.ConeGeometry(.5,1,6)})[kind]();
    const flat=g.index ? g.toNonIndexed():g;
    flat.computeVertexNormals();
    return {POSITION:accessor([...flat.attributes.position.array],"VEC3",3),NORMAL:accessor([...flat.attributes.normal.array],"VEC3",3)};
  }
  const geo=new Map();
  function mesh(kind,color,glow) {
    if(!geo.has(kind)) geo.set(kind,geometry(kind));
    const mKey=color+":"+glow;
    if(!palette.has(mKey)) {
      const c=new T.Color(color).toArray();
      palette.set(mKey,materials.push({name:color,pbrMetallicRoughness:{baseColorFactor:[...c,1],metallicFactor:.06,roughnessFactor:.84},...(glow?{emissiveFactor:c.map(v=>.58*v)}:{})})-1);
    }
    const key=kind+mKey;
    if(!shapes.has(key))shapes.set(key,meshes.push({name:kind+" "+color,primitives:[{attributes:geo.get(kind),material:palette.get(mKey)}]})-1);
    return shapes.get(key);
  }
  const root=nodes.push({name:label.replaceAll(" ","_"),children:[]})-1;
  function part(name,kind,color,translation,scale=[1,1,1],opt={}) {
    const parent=opt.parent??root;
    nodes[parent].children??=[];
    const id=nodes.push({name,...(kind?{mesh:mesh(kind,color,!!opt.glow)}:{}),translation,scale,...(opt.rotation?{rotation:quat(...opt.rotation)}:{})})-1;
    nodes[parent].children.push(id);
    return id;
  }
  function clip(name, duration, tracks) {
    const samplers=[],channels=[];
    for(const [target,property,values] of tracks) {
      const dim=property==="rotation"?4:3;
      const sampler=samplers.push({input:accessor(values.map((_,i)=>duration*i/(values.length-1)),"SCALAR",1),output:accessor(values.flat(),dim===4?"VEC4":"VEC3",dim),interpolation:"LINEAR"})-1;
      channels.push({sampler,target:{node:target,path:property}});
    }
    animations.push({name,samplers,channels});
  }
  draw(part,clip);
  const buffer=Buffer.concat(bytes);
  const gltf={asset:{version:"2.0",generator:"Tersivo Mosslight Workshop",copyright:"Original Tersivo contributors, MIT"},scene:0,scenes:[{nodes:[root]}],nodes,meshes,materials,buffers:[{byteLength:length,uri:"data:application/octet-stream;base64,"+buffer.toString("base64")}],bufferViews,accessors,...(animations.length?{animations}:{})};
  return {type:"Model",name:label+".gltf",data:"data:model/gltf+json;base64,"+Buffer.from(JSON.stringify(gltf)).toString("base64")};
}

const courier=model("Mosslight courier",(part,clip)=>{
  const body=part("Cape","skirt",teal,[0,-.05,0],[.64,.58,.48]);
  part("Collar","stem",honey,[0,.24,0],[.48,.10,.39]);
  part("Hood","ball",teal,[0,.39,0],[.68,.64,.59]);
  part("Mask","ball",cream,[0,.39,-.21],[.48,.38,.28]);
  for(const sign of [-1,1]){
    part("Eye_"+(sign+1),"gem",ink,[sign*.102,.415,-.324],[.046,.070,.035]);
    part("Hood_tip_"+(sign+1),"cone",teal,[sign*.17,.64,0],[.15,.24,.14],{rotation:[0,0,-sign*.45]});
  }
  part("Satchel","box","#9d623c",[.02,.04,.22],[.30,.26,.12],{rotation:[0,0,-.14]});
  part("Clasp","gem",honey,[.02,.05,.29],[.08,.08,.04],{glow:true});
  const legs=[],arms=[];
  for(const sign of [-1,1]){
    const hip=part("Hip_"+(sign+1),null,null,[sign*.13,-.29,0]);
    legs.push(hip);
    part("Boot_"+(sign+1),"stem",ink,[0,-.14,-.015],[.16,.27,.20],{parent:hip});
    const arm=part("Shoulder_"+(sign+1),null,null,[sign*.27,.15,0], [1,1,1]);
    arms.push(arm);
    part("Sleeve_"+(sign+1),"stem",teal,[sign*.01,-.10,.01],[.15,.25,.16],{parent:arm,rotation:[0,0,sign*.15]});
    part("Glove_"+(sign+1),"ball",cream,[sign*.04,-.24,0],[.16,.16,.15],{parent:arm});
    if(sign===1){
      part("Lantern_frame","stem",ink,[.055,-.43,-.015],[.16,.18,.16],{parent:arm});
      part("Lantern_light","gem",honey,[.055,-.42,-.036],[.18,.16,.18],{parent:arm,glow:true});
    }
  }
  clip("Idle",1.4,[[body,"scale",[[.64,.58,.48],[.65,.60,.49],[.64,.58,.48]]]]);
  for(const [name,duration,stride] of [["Walk",.83,.48],["Run",.49,.87]]){
    const tracks=[...legs,...arms].map((id,i)=>[id,"rotation",[0,1,0,-1,0].map(v=>quat(v*stride*[1,-1,-1,1][i],0,0))]);
    clip(name,duration,tracks);
  }
  clip("Jump",.9,legs.map((id,i)=>[id,"rotation",[0,1,0].map(v=>quat(v*(i?-.74:.46),0,0))]));
});
const spirit=model("Bramble wisp",(p,c)=>{
  const bob=p("Hover",null,null,[0,0,0]);
  p("Seed_shell","ball","#443e63",[0,0,0],[.93,1,.82],{parent:bob});
  p("Spirit_core","gem","#db8a8d",[0,.05,.32],[.56,.54,.31],{parent:bob,glow:true});
  for(const s of [-1,1]){
    p("Bramble_horn_"+(s+1),"cone","#746680",[s*.31,.47,0],[.25,.68,.28],{parent:bob,rotation:[0,0,-s*.44]});
    p("Leaf_"+(s+1),"gem","#7a888b",[s*.52,.06,.02],[.37,.28,.18],{parent:bob,rotation:[0,0,s*.32]});
    p("Ember_eye_"+(s+1),"gem","#ffdf97",[s*.12,.12,.43],[.075,.07,.07],{parent:bob,glow:true});
  }
  c("Hover",1.35,[[bob,"translation",[[0,-.03,0],[0,.09,0],[0,-.03,0]]]]);
});
const prism=model("Signal prism",(p,c)=>{
  const gem=p("Prism",null,null,[0,0,0]);
  p("Amber_core","gem","#ffd76e",[0,.08,0],[.71,.89,.54],{parent:gem,glow:true});
  for(const sign of [-1,1])p("Facet_"+(sign+1),"gem","#9be0ca",[sign*.29,-.12,.01],[.21,.41,.19],{parent:gem,rotation:[0,0,-sign*.37],glow:true});
  c("Turn",3.2,[[gem,"rotation",[0,.5,1,1.5,2].map(n=>quat(0,n*Math.PI,0))]]);
});
const assets={}, objects=[];
const custom={courier:["81d5460a-e722-4bf1-9337-32bc24fea701",courier],spirit:["81d5460a-e722-4bf1-9337-32bc24fea702",spirit],prism:["81d5460a-e722-4bf1-9337-32bc24fea703",prism]};
for(const [id,asset] of Object.values(custom))assets[id]=asset;
const willow=JSON.parse(fs.readFileSync(path.join(dir,"samples/WillowCrossing.tersivo")));
const field=JSON.parse(fs.readFileSync(path.join(dir,"samples/WindwardStation.tersivo")));
const kit={}; for(const [id,v] of [...Object.entries(willow.assets),...Object.entries(field.assets)])if(v.type==="Model")kit[v.name]=[id,v];
function obj(kind,name,p,s=[1,1,1],opts={}) {
 const id=objects.length+1;
 objects.push({id,kind,name,p,r:[0,0,0],s,...opts});return id;
}
function item(asset,name,p,s,opts={}) {
 const [id,v]=custom[asset] || kit[asset+".gltf"];
 assets[id]=v;
 return obj("Model",name,p,typeof s==="number"?[s,s,s]:s,{asset:id,...opts});
}
obj("Floor","Causeway bed",[0,-.16,0],[15,.30,10],{color:"#64765b",body:"Static"});
item("courier","Keeper", [0,.82,1.8],1,{role:"Player",speed:3.5,bounce:0,character3d:{view:"third",distance:6.4,eyeHeight:.45,runMultiplier:1.55,jumpSpeed:4.7,clips:{idle:0,walk:1,run:2,jump:3}},collider3d:{parts:[{shape:"capsule",size:[.51,1.26,.51]}]},rpg:{type:"player",maxHp:5}});
item("prism","Lost signal prism",[-3.8,.82,1.8],1,{rpg:{type:"item",key:"prism",amount:1,radius:1.18}});
item("Relay Lantern","Signal post",[3.8,.1,1.8],1.28,{rpg:{type:"quest",key:"prism",amount:1,radius:1.45,title:"Return the prism to the signal post"},feedback:{event:"win",particles:"sparks",sound:"none",volume:0}});
item("spirit","Bramble wisp",[-1.4,.74,-1.7],1,{rpg:{type:"enemy",hp:2,damage:1,speed:1.05,radius:1.2}});
obj("Camera","Causeway overview",[6.6,8.4,12.5],[1,1,1],{r:[-29,23,0]});
obj("Light","Dusk sky",[-3.5,7.8,5.4],[1,1,1],{light:"Directional",intensity:2,color:"#ffedce"});
item("Orchard Cottage","Keeper's cottage",[3.9,.05,-2.05],1.17,{r:[0,-12,0],body:"Static",collider3d:{parts:[{shape:"box",size:[2.15,1.5,1.65],offset:[0,.75,0]}]}});
item("Meadow Island","Moss garden",[0,.025,0],[1.39,1.0,1.08]);
for(const [name,x,z,size,rot] of [["Valley Oak",-4.6,-.7,1.09,36],["Silver Birch",-2.8,-2.2,.95,-14],["Ridge Pine",-1.7,-3.3,1.2,14],["Ridge Pine",1.1,-3.4,.96,-27],["Silver Birch",6,-1.3,1.14,25],["Valley Oak",-6.4,1.6,.67,18],["Lichen Boulders",-5.1,2.4,.94,68],["Lichen Boulders",2.3,-1.1,.8,33],["Split Rail",4.8,.3,1.0,-11],["Split Rail",6.2,.8,.82,-24],["Lichen Boulders",-2.05,-.3,.77,45]]){
  item(name,name+" "+(objects.length+1),[x,.05,z],size,{r:[0,rot,0]});
}
for(let i=0;i<9;i++){
 const x=(i-4)*.79,z=1.8+.14*Math.sin(i*.89);
 obj("Cube","Coastal flagstone "+(i+1),[x,.065,z],[.68,.075,.52],{color:i%3===0?"#aeac8d":"#bbb59a",body:"Static",bounce:0,r:[0,((i*17)%19)-8,0]});
}
// A real sandboxed author script: once the pickup is in the bag, light the
// eastern destination. The signal is observable via the text-only playtest.
obj("Sphere","Prism receiver",[3.8,1.64,1.8],[.13,.13,.13],{color:"#ffe1a2",script:
  'const active: boolean = (game.inventory.prism || 0) > 0;\n'+
  'if (active && self.s[0] < 0.2) game.emit("beaconLit");\n'+
  'const glow: number = active ? 0.34 + 0.06*Math.sin(time * 5) : 0.13;\n'+
  'self.s = [glow, glow, glow];'
});
const doc={version:3,id:"81d5460a-e722-4bf1-9337-32bc24fea710",title:"Mosslight Post",menu:false,current:"causeway",start:"causeway",levels:[{id:"causeway",name:"Bramble Causeway",next:null,music:null,objects}],prefabs:[],assets,ui:[
 {id:"vitals",kind:"health",anchor:"top-left",label:"Vitality"},
 {id:"task",kind:"objective",anchor:"top-left",label:"Quest"},
 {id:"bag",kind:"inventory",anchor:"top-right",label:"Courier bag"},
 {id:"journal",kind:"button",anchor:"bottom-right",label:"Field journal",action:"openMenu"},
 {id:"use",kind:"button",anchor:"bottom-right",label:"Interact",action:"interact"},
 {id:"journalTitle",kind:"label",anchor:"center",screen:"menu",label:"Mosslight Post"},
 {id:"journalText",kind:"label",anchor:"center",screen:"menu",label:"Find the western prism; return to the eastern lantern."},
 {id:"resume",kind:"button",anchor:"center",screen:"menu",label:"Continue",action:"closeMenu"}
]};
fs.writeFileSync(path.join(dir,"samples/MosslightPost.tersivo"),JSON.stringify(doc,null,2)+"\n");
