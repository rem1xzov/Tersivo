// Rerun from the repo root after editing the original Willow Crossing assets.
const es=require("esbuild"),fs=require("fs"),path=require("path"),os=require("os");
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"willow-sample-"));
try {
const target=path.join(tmp,"kit.cjs");
es.buildSync({stdin:{contents:'export {expandPlaces} from "./semantic-catalog";export {attachWorldAssets} from "./world-assets";',resolveDir:path.resolve("src")},platform:"node",bundle:true,outfile:target});
const {expandPlaces,attachWorldAssets}=require(target);
const place=(key,name,p,size=1,yaw=0,opt={})=>({op:"place",key,name,p,size,yaw,...opt});
const stone=(n,x,z,yaw)=>({op:"create",kind:"Cube",name:"Flagstone "+n,p:[x,.057,z],s:[.62,.045,.32],r:[0,yaw,0],body:"Static",color:"#b9ad87"});
const plan={message:"Дом на поляне: дверь выходит на дорожку, деревья обрамляют дом по сторонам и сзади.",actions:[
place("meadow","Willow clearing",[0,0,0],1,0,{tag:"green"}),
place("cottage","Keeper's cottage",[.15,.04,.05],1.03,-9,{tag:"home",relativeTo:"green"}),
place("oak","West oak",[-2.72,0,-.65],1.23,28,{relativeTo:"home"}),
place("birch","Streamside birch",[2.48,0,-.78],.93,-14,{relativeTo:"home"}),
place("pine","Northern fir",[.35,.04,-2.62],1.46),
place("pine","Edge of wood",[-1.42,.04,-2.44],1.22,16),
place("oak","Valley sapling",[-3.68,.04,.72],.69,-20),
place("birch","Meadow birch",[2.06,.04,-2.49],.83,23),
place("rock","Lichen stones",[-3.12,.06,1.87],1.33,39),
place("rock","Little stones",[3.58,.06,-.12],.86),
place("fence","Boundary rail",[1.35,.04,2.14],.82,9,{repeat:{count:2,step:[1.36,-.21]}}),
stone(1,-.28,1.39,-6),stone(2,-.14,1.81,-13),stone(3,.04,2.26,-22),stone(4,.23,2.7,-27),
{op:"create",kind:"Camera",name:"Clearing overlook",p:[5.9,5.5,9.8],r:[-22,31,0]},
{op:"create",kind:"Light",name:"Late afternoon",p:[-4.1,7.2,5.8],light:"Directional",intensity:2.55,color:"#fff0ce"}]};
const actions=expandPlaces(plan.actions),objects=actions.map(({op,...row},i)=>({id:i+1,p:[0,0,0],r:[0,0,0],s:[1,1,1],...row}));
fs.writeFileSync("assets/world-pack/willow-crossing.plan.json",JSON.stringify(plan,null,2)+"\n");
fs.writeFileSync("samples/WillowCrossing.tersivo",JSON.stringify({version:3,id:'f0d0a11d-3309-4775-98cd-4ac2d0b2a954',title:'Willow Crossing',menu:false,current:'village',start:'village',levels:[{id:'village',name:'Willow Crossing',objects,next:null,music:null}],prefabs:[],assets:attachWorldAssets({},actions)},null,2)+"\n");
} finally{fs.rmSync(tmp,{recursive:true,force:true});}