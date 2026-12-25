// Local history for exactly one open Scene. Deletions include within-batch
// snapshots; edits reuse existing Undo checkpoints instead of keeping a second
// scene journal. No snapshots are written to disk or sent to a provider.
import { isDeepStrictEqual } from "node:util";
import { findHistoryObjects, parseHistoryIntent, type HistoryRow as Row } from "./object-reference";
const MAX_ROWS = 32, MAX_BYTES = 512 * 1024;

export function lastObjectEdit(live:Row, past:readonly Row[][]):Row|undefined {
  for(let i=past.length-1;i>=0;i--){
    const old=past[i].find(row=>row.id===live.id);
    // Don't cross an entity creation, deletion/restore, or project/scene boundary.
    if(!old)return;
    if(!isDeepStrictEqual(old,live))return old;
  }
}

export class ObjectHistory {
  private entries = new Map<number, { row: Row; size: number }>();
  private bytes = 0;
  private forget(id: number) {
    const e=this.entries.get(id);
    if(e){this.entries.delete(id);this.bytes-=e.size;}
  }
  collect(deleted: Row[], live: Map<number,unknown>) {
    for(const id of this.entries.keys()) if(live.has(id)) this.forget(id);
    for(const row of deleted) {
      if(live.has(row.id)) continue;
      this.forget(row.id);
      const size=new TextEncoder().encode(JSON.stringify(row)).length;
      if(size>MAX_BYTES)continue;
      while(this.entries.size>=MAX_ROWS || this.bytes+size>MAX_BYTES)
        this.forget(this.entries.keys().next().value!);
      this.entries.set(row.id,{row:structuredClone(row),size}); this.bytes+=size;
    }
  }
  get(id: number) {
    const entry=this.entries.get(id);
    if(!entry)throw Error("Deleted object is no longer available.");
    return structuredClone(entry.row);
  }
  plan(text:string,live:()=>Row[],past:readonly Row[][],assets:Record<string,any>){
    const want=parseHistoryIntent(text);
    if(!want)return null;
    const {ru,mode}=want;
    const rows=mode==="edit"?live():[...this.entries.values()].map(e=>e.row).reverse();
    const matches=findHistoryObjects(rows,want,assets);
    if(matches.length!==1){
      const list=matches.slice(0,8).map(o=>"#"+o.id+" "+(o.name||o.kind)).join(", ");
      return {message:matches.length
        ? (ru?"Укажи номер нужного объекта: ":"Specify the object ID: ")+list
        : mode==="edit"?(ru?"В открытой сцене такого объекта нет.":"No matching object in this open scene.")
        :(ru?"В истории удалений открытой сцены такого объекта нет.":"No matching object in this open scene’s recent deletions."), actions:[]};
    }
    const row=matches[0],label=(row.name||row.kind)+" #"+row.id;
    if(mode==="edit" && !lastObjectEdit(row,past))
      return {message:ru?"Нет предыдущего изменения объекта: "+label+".":"No earlier edit available for "+label+".",actions:[]};
    const message=mode==="deleted"?(ru?"Восстановление исходного объекта: ":"Restore the original object: "):
      (ru?"Отмена последнего изменения объекта: ":"Undo the last edit to: ");
    return {message:message+label+".",restoreMode:mode,restoreId:row.id,
      actions:[{op:mode==="edit"?"restore_edit":"restore",id:row.id,name:row.name||row.kind}]};
  }
}
