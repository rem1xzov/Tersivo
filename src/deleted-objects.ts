// Memory of committed removals belongs to exactly one live Scene. Nothing here is
// exported, written to disk, passed to a provider, or accepted from a model.
import { keyForAsset } from "./semantic-catalog";

type Row = { id: number; name?: string; kind: string; asset?: string; [key: string]: any };
const MAX_ROWS = 32, MAX_BYTES = 512 * 1024;
const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/ё/g,"е");
const words = (s: string) => normalize(s).match(/[\p{L}\p{N}]+/gu) || [];
const aliases: Record<string,string[]> = {
  birch:["birch","берез","tree","дерев"],oak:["oak","дуб","tree","дерев"],pine:["pine","сосн","tree","дерев"],cottage:["cottage","домик","коттедж","дом"],
  lodge:["lodge","домик","дом"],fence:["fence","изгород","забор"],rock:["rock","камн","камен"],meadow:["meadow","полян"],
  cube:["cube","куб"],sphere:["sphere","сфер","шар"],camera:["camera","камер"],light:["light","свет"],
  floor:["floor","пол"],group:["group","групп"],
};
const filler = new Set(words("the a an that this my please last previous it deleted removed object model mesh эту этот это ту тот его ее мой мою пожалуйста последний последнюю удаленную удаленный удаленное удаленные удаленного удалённую объект модель модельку обратно назад"));
const stateTerms = /(?:\b(?:to|position|rotation|scale|color|material|location|undo|settings|version|and|or)\b|(?:^|\s)(?:на|в|к|и|или|цвет|материал|позици\p{L}*|масштаб|поворот|координат\p{L}*|состояни\p{L}*)(?=\s|$))/u;
function parseIntent(text: string) {
  const full = normalize(text.trim()).replace(/[.!?]+$/, "");
  const m = full.match(/^(?:(?:please|пожалуйста)[,\s]+)?(?:(?:верни(?:те)?|восстанови(?:те)?|возврати(?:те)?|restore|undelete|return)\s+(.+)|bring\s+(?:back\s+(.+)|(.+)\s+back)|put\s+(.+)\s+back)$/u);
  if (!m) return null;
  let phrase = m.slice(1).find(Boolean)!;
  // Object retrieval, not "return the door to its previous position" or compound edits.
  if (stateTerms.test(phrase) || /[;\n]/.test(phrase)) return null;
  const ids = [...phrase.matchAll(/(?:#|№|\b(?:id|no)\.?\s*[:=]?\s*)\s*(\d{1,9})(?!\d)/gi)].map(x=>Number(x[1]));
  phrase = phrase.replace(/(?:#|№|\b(?:id|no)\.?\s*[:=]?\s*)\s*\d{1,9}(?!\d)/gi," ");
  if(!ids.length && /^\d{1,9}$/.test(phrase.trim())){ids.push(Number(phrase.trim()));phrase="";}
  return {ids, terms:words(phrase).filter(w=>!filler.has(w)), ru:/[а-я]/.test(full)};
}

export class DeletedObjects {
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
  plan(text: string) {
    const want=parseIntent(text); if(!want)return null;
    const {ids,terms,ru}=want;
    const rows=[...this.entries.values()].map(e=>e.row).reverse();
    const matching=(row,terms,ids)=>{
      if(ids.length && (new Set(ids).size!==1 || row.id!==ids[0]))return false;
      const key=keyForAsset(row.asset), tokens=words([row.kind,row.name,key?.name,key?.key].filter(Boolean).join(" "));
      const tags=[...(aliases[normalize(row.kind)]||[]),...(key?aliases[key.key]||[]:[])];
      // Match all meaningful words rather than accidentally restoring a different object of this kind.
      return terms.every(t=>tokens.includes(t)||tags.some(tag=>t===tag || (/^[а-я]+$/.test(tag) && t.startsWith(tag) && t.length-tag.length<=3)));
    };
    let matches=rows.filter(row=>matching(row,terms,ids));
    // Bare trailing numbers are often names ("Lamp 2"); prefer the actual name.
    // Only then interpret "берёзу 10" as an explicit ID qualified by the noun.
    const last=terms.at(-1);
    if(!matches.length && !ids.length && last && /^\d{1,9}$/.test(last))
      matches=rows.filter(row=>matching(row,terms.slice(0,-1),[Number(last)]));
    if(matches.length!==1) {
      const list=matches.slice(0,8).map(o=>"#"+o.id+" "+(o.name||o.kind)).join(", ");
      return {message:matches.length
        ? (ru?"Какой объект вернуть? Укажи номер: ":"Which object should I restore? Specify its ID: ")+list
        : ru?"В истории удалений открытой сцены такого объекта нет.":"No matching object in this open scene’s recent deletions.",
        actions:[]};
    }
    const row=matches[0],label=(row.name||row.kind)+" #"+row.id;
    return {message:ru?"Восстановление исходного объекта: "+label+".":"Restore the original object: "+label+".",
      actions:[{op:"restore",id:row.id,name:row.name||row.kind}],restoreId:row.id};
  }
}
