import {registerRussian,liveText,t,diagnostic,localizeStatic} from "./i18n";
import {guardForm,saveForm} from "./selection-ui";
import {canSpin} from "./spin";

registerRussian({
  "Spin":"Вращение",
  "Spin requires a cube, sphere or model":"Для вращения нужен куб, сфера или модель.",
  "Rotate this mesh during play.":"Вращать эту модель во время игры.",
  "Spin axis":"Ось вращения",
  "Degrees per second":"Градусы в секунду",
  "Spin is paused for this object in its current configuration.":"При текущих настройках объекта вращение приостановлено.",
});
let pane:HTMLDetailsElement, form:HTMLFormElement, selected=0, signature="", busy=false;
function mount() {
  pane=document.createElement("details"); pane.id="spin-component";
  pane.innerHTML='<summary>Spin</summary><form><label>Spin axis<select name="axis"><option value="x">X</option><option value="y">Y</option><option value="z">Z</option></select></label><label>Degrees per second<input type="number" step="any" min="-720" max="720" required name="speed"></label><p hidden>Spin is paused for this object in its current configuration.</p><button type="submit">Apply</button> <button type="button">Remove</button><output role="status" aria-live="polite"></output></form>';
  document.getElementById("extra")!.append(pane); form=pane.querySelector("form")!;
  localizeStatic(pane);guardForm(form);
  async function write(remove=false) {
    if(!selected||busy)return;
    const id=selected, data=new FormData(form);
    busy=true;
    try{
      const r=await saveForm(form,id,{spin:remove?null:{axis:data.get("axis"),degreesPerSecond:Number(data.get("speed"))}});
      if(selected===id)liveText(form.querySelector("output")!,()=>r?.error?diagnostic(r.error):t(remove?"Removed":"Saved"));
    }catch(e){if(selected===id)liveText(form.querySelector("output")!,()=>diagnostic(e));}
    finally{busy=false;}
  }
  form.onsubmit=e=>{e.preventDefault();void write();};
  form.querySelector<HTMLButtonElement>('[type="button"]')!.onclick=()=>void write(true);
}
export function syncSpinPanel(row:any,rows:any[],playing:boolean) {
  if(!pane)mount();
  pane.hidden=!row?.spin;
  if(pane.hidden){selected=0;signature="";pane.open=false;return;}
  const enabled=canSpin(row,rows.some(o=>o.kind==="Camera"&&o.camera2d));
  const next=JSON.stringify([row.id,row.spin,playing,enabled]);if(next===signature)return;
  if(row.id!==selected){pane.open=true;liveText(form.querySelector("output")!,()=>"");}
  signature=next;selected=row.id;
  (form.elements.namedItem("axis") as HTMLSelectElement).value=row.spin.axis;
  (form.elements.namedItem("speed") as HTMLInputElement).value=String(row.spin.degreesPerSecond);
  form.querySelector("p")!.hidden=enabled;
  for(const el of form.querySelectorAll<HTMLInputElement|HTMLButtonElement>("select,input,button"))el.disabled=playing;
}
