// Named-object references are interpreted locally; only allow-listed labels are
// searchable. Never tokenize a full row, data URI, script body or filesystem path.
import { russian } from "./i18n-ru";
import { keyForAsset } from "./asset-registry";

export type HistoryRow = { id: number; name?: string; kind: string; asset?: string; [key: string]: any };
type Intent = { mode: "deleted" | "edit"; ids: number[]; terms: string[]; ru: boolean };
const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/ё/g,"е");
const words = (s: string): string[] => Array.from(normalize(s).match(/[\p{L}\p{N}]+/gu) ?? []);
const filler = new Set(words("the a an that this my please last previous it deleted removed object model mesh эту этот это ту тот его ее мой мою пожалуйста последний последнюю удаленную удаленный удаленное удаленные удаленного удалённую объект объекта модель модельку обратно назад"));
const stateTerms = /(?:\b(?:to|position|rotation|scale|color|material|location|undo|settings|version|and|or)\b|(?:^|\s)(?:на|в|к|и|или|цвет|материал|позици\p{L}*|масштаб|поворот|координат\p{L}*|состояни\p{L}*)(?=\s|$))/u;

export function parseHistoryIntent(text: string): Intent | null {
  const full = normalize(text.trim()).replace(/[.!?]+$/, "").replace(/^(?:please|пожалуйста)[,\s]+/u,"");
  const edit = full.match(/^(?:undo (?:the )?last (?:edit|change) (?:to|on)|отмени(?:те)? последнее изменение(?: у)?)\s+(.+)$/u);
  const restore = !edit && full.match(/^(?:(?:верни(?:те)?|восстанови(?:те)?|возврати(?:те)?|restore|undelete|return)\s+(.+)|bring\s+(?:back\s+(.+)|(.+)\s+back)|put\s+(.+)\s+back)$/u);
  const match=edit||restore;
  if (!match) return null;
  let phrase=match.slice(1).find(Boolean)!;
  // Do not turn a compound editing instruction into an unconditional local undo.
  if (stateTerms.test(phrase) || /[;\n]/.test(phrase)) return null;
  const idExpr=/(?:#|№|\b(?:id|no)\.?\s*[:=]?\s*)\s*(\d{1,9})(?!\d)/gi;
  const ids=[...phrase.matchAll(idExpr)].map(x=>Number(x[1]));
  phrase=phrase.replace(idExpr," ");
  if(!ids.length && /^\d{1,9}$/.test(phrase.trim())){ids.push(Number(phrase.trim()));phrase="";}
  return {mode:edit?"edit":"deleted",ids,terms:words(phrase).filter(w=>!filler.has(w)),ru:/[а-я]/.test(full)};
}

// Compare whole words and conservative Russian nominal inflections, not arbitrary
// prefixes/substrings. This handles unseen names ("Красная машина" / "красную
// машину") without an asset-specific dictionary. Explicit IDs handle irregular names.
function wordKey(word:string) {
  if(!/^[а-я]+$/.test(word))return word;
  const adj=word.match(/^([а-я]{3,}?)(?:ыми|ими|ого|его|ому|ему|ую|юю|ая|яя|ое|ее|ые|ие|ых|их|ый|ий|ым|им)$/u);
  if(adj)return adj[1];
  return word.replace(/^([а-я]{3,}?)(?:ьями|ьях|ьев|ья|ами|ями|ому|ой|ей|ом|ем|ах|ях|ов|ев|ам|ям|а|я|ы|и|у|ю|е|о|ь)$/u,"$1");
}
function matchTerms(terms:string[],fields:string[]) {
  const labels=fields.flatMap(words);
  const exact=new Set(labels), stems=new Set(labels.map(wordKey));
  return terms.every(t=>exact.has(t)||stems.has(wordKey(t)));
}
// Primitive editor kinds do not have a model manifest. Base terminology comes
// from the UI locale; synonyms describe a shape, never a particular scene item.
const shapeTerms:Readonly<Record<string,readonly string[]>>={
  Sphere:["ball","шар"]
};
function basename(name:unknown) {
  return typeof name==="string" ? (name.split(/[\\/]/).pop()||"").replace(/\.(?:gltf|glb)$/i,"").slice(0,255) : "";
}
export function findHistoryObjects(rows:HistoryRow[],want:Intent,assets:Record<string,any>) {
  const matches=(row:HistoryRow,terms:string[],ids:number[])=>{
    if(ids.length && (new Set(ids).size!==1 || row.id!==ids[0]))return false;
    const asset=row.asset && assets[row.asset];
    const def=keyForAsset(row.asset) as {name:string;key:string;tags?:readonly string[];aliases?:readonly string[]}|undefined;
    const userTags=asset?.metadata?.tags;
    const fields=[row.kind,russian[row.kind],...(shapeTerms[row.kind]??[]),row.name,def?.name,def?.key,basename(asset?.name),row.role,
      ...(def?.tags??[]),...(def?.aliases??[]),...(Array.isArray(userTags)?userTags.slice(0,32):[])].filter((x):x is string=>typeof x==="string");
    return matchTerms(terms,fields);
  };
  const exact=rows.filter(row=>matches(row,want.terms,want.ids));
  if(exact.length || want.ids.length)return exact;
  // A real name like "Lamp 2" takes precedence over interpreting 2 as an ID.
  const tail=want.terms.at(-1);
  return tail && /^\d{1,9}$/.test(tail) ? rows.filter(row=>matches(row,want.terms.slice(0,-1),[Number(tail)])) : [];
}
