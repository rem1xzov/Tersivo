import { registerRussian, t, localizeStatic, liveText, diagnostic } from "./i18n";
import {guardForm,saveForm} from "./selection-ui";
registerRussian({
  "RPG player":"Игрок RPG","RPG enemy":"Противник RPG","RPG item":"Предмет RPG","RPG quest":"Задание RPG",
  "Start with a health pool.":"Задать запас здоровья.","Follow the player and deal contact damage.":"Следовать за игроком и наносить урон при касании.",
  "Collect an inventory item on approach.":"Добавлять предмет в инвентарь при приближении.","Interact to turn in items and win.":"Сдать предметы при взаимодействии и победить.",
  "RPG behavior":"Поведение RPG","Maximum HP":"Макс. здоровье","Enemy HP":"Здоровье противника","Contact damage":"Урон при касании","Pursuit speed":"Скорость преследования",
  "Item ID":"ID предмета","Quantity":"Количество","Quest title":"Название задания","Interaction radius":"Радиус взаимодействия",
  "RPG components require a root cube, sphere or model":"Для RPG нужен корневой куб, сфера или модель.",
  "RPG player needs the Player role":"Для игрока RPG нужна роль «Игрок».",
  "RPG item, enemy and quest require role None and physics Off":"Для предметов, противников и заданий RPG нужны роль «Нет» и выключенная физика."
});
const defaults:any={player:{maxHp:100},enemy:{hp:2,damage:1,speed:1,radius:1.5},item:{key:"gem",amount:1,radius:1.5},quest:{key:"gem",amount:1,radius:2,title:""}};
const fields:any={maxHp:["Maximum HP",1,999],hp:["Enemy HP",1,999],damage:["Contact damage",1,999],speed:["Pursuit speed",0,12,"any"],radius:["Interaction radius",.1,32,"any"],key:["Item ID"],amount:["Quantity",1,999],title:["Quest title"]};
export function rpgChoices(o:any,rows:any[]) {
  if(!o || o.parent || !["Cube","Sphere","Model"].includes(o.kind)||o.rpg||o.tilemap2d||o.trigger||o.door)return [];
  const choices=[];
  if(!o.script && (!o.role||["Player","None"].includes(o.role)) && !rows.some(r=>r.id!==o.id&&r.role==="Player"))
    choices.push({id:"rpg-player",label:"RPG player",hint:"Start with a health pool.",patch:{role:"Player",rpg:{type:"player",maxHp:100}}});
  if((!o.role||o.role==="None")&&(!o.body||o.body==="Off"))for(const [type,label,hint] of [
    ["enemy","RPG enemy","Follow the player and deal contact damage."],["item","RPG item","Collect an inventory item on approach."],["quest","RPG quest","Interact to turn in items and win."]]){
    const rpg:any={type,...defaults[type]};if(type==="quest")rpg.title="Return the gem";
    choices.push({id:"rpg-"+type,label,hint,patch:{rpg}});
  }
  return choices;
}
let pane:HTMLDetailsElement,form:HTMLFormElement,body:HTMLDivElement,sig="",lastId=0,kind="",busy=false;
function mount() {
  pane=document.createElement("details");pane.id="rpg-behavior";
  pane.innerHTML='<summary>RPG behavior</summary><form><div></div><button type="submit">Apply</button> <button type="button">Remove</button><output role="status" aria-live="polite"></output></form>';
  document.getElementById("extra")!.append(pane); localizeStatic(pane);
  form=pane.querySelector("form")!;body=form.querySelector("div")!;guardForm(form);
  async function write(remove:boolean) {
    if(busy||!lastId||!kind)return;
    const id=lastId,cfg:any={type:kind};
    if(!remove)for(const [k,v] of new FormData(form)){
      if(!Object.hasOwn(defaults[kind],k))continue;
      if(v!=="")cfg[k]=fields[k].length>1?Number(v):String(v);
    }
    busy=true;
    try{const r=await saveForm(form,id,{rpg:remove?null:cfg});
      if(lastId===id)liveText(form.querySelector("output")!,()=>r?.error?diagnostic(r.error):t(remove?"Removed":"Saved"));
    }catch(e){if(lastId===id)liveText(form.querySelector("output")!,()=>diagnostic(e));}
    finally{busy=false;}
  }
  form.onsubmit=e=>{e.preventDefault();void write(false);};
  form.querySelector<HTMLButtonElement>('[type="button"]')!.onclick=()=>void write(true);
}
export function syncRpgPanel(o:any,playing:boolean) {
  if(!pane)mount();
  pane.hidden=!o?.rpg;
  if(pane.hidden){lastId=0;kind="";sig="";pane.open=false;return;}
  const next=JSON.stringify([o.id,o.rpg,playing]);if(next===sig)return;
  if(lastId!==o.id){pane.open=true;liveText(form.querySelector("output")!,()=>"");}
  sig=next;lastId=o.id;kind=o.rpg.type;
  // Own-value assignments only: no user text is pasted into markup.
  body.replaceChildren();
  for(const [k,fallback] of Object.entries(defaults[kind]||{})){
    const [label,min,max,step]=fields[k],l=document.createElement("label"),i=document.createElement("input");
    l.textContent=label;i.name=k;
    if(min!==undefined){i.type="number";i.min=String(min);i.max=String(max);i.step=step||"1";}
    else{i.type="text";i.maxLength=k==="title"?96:32;if(k==="key")i.pattern="[a-zA-Z][a-zA-Z0-9_]{0,31}";}
    i.required=k!=="title";i.value=String(o.rpg[k]??fallback);l.append(i);body.append(l);localizeStatic(l);
  }
  for(const el of form.querySelectorAll<HTMLInputElement|HTMLButtonElement>("input,button"))el.disabled=playing;
}
