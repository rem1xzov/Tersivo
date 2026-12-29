// Narrow, auditable language adapter. Only a *complete* candidate phrase and
// an unambiguous exact authored reference qualify. Unrecognized grammar,
// qualifiers, coordinates and compound references are left to explicit queries.
import {labelWords, normalizeLabel, wordKey} from "./context-terms";
import {rankOrigins, type DistanceOrder} from "./context-distance";
import {arr,round} from "./spatial-index";

const relation=/^(?:nearest|closest|farthest|furthest|ближайш[а-я]*|ближе|дальн[а-я]*|дальш[а-я]*|далек[а-я]*)$/u;
const prep=new Set(["to","from","of","к","от","до","ко"]);
const fillers=new Set(["a","an","the","only","existing","single","just","только","лишь","существующий","существующую","существующее"]);
const verbs=new Set(["move","find","pick","select","locate","identify","place","rotate","scale","rename","paint","edit","color","colour","highlight","inspect","choose","which","перемести","перенеси","сдвинь","передвинь","найди","выбери","поверни","покрась","измени","переименуй"]);
// Only a clearly numerical/coordinate destination may follow a reference.
// "the beacon in the hangar" / "the pin at the door" can qualify the anchor.
const destination=/^(?:(?:to|into|at|на|в) )?(?:(?:world |local )?(?:position|coordinates?) |(?:мировые |локальные )?координаты )?\d+\b/u;
const ambiguousOrder=/^(?:not|except|excluding|non|second|third|fourth|fifth|next|least|[0-9]+(?:st|nd|rd|th)?|не|кроме|исключая|втор[а-я]*|трет[а-я]*|следующ[а-я]*)$/u;
function withoutPrefix(words:string[]) {
  let n=0;while(n<words.length && fillers.has(words[n]))n++;
  return words.slice(n);
}
const key=(ws:string[])=>ws.map(wordKey).join(" ");
function matchesLabel(r:any, phrase:string) {
  return [r.name,r.kind,r.role,...r.tags??[]].some(s=>typeof s==="string" &&
    (" "+key(labelWords(s))+" ").includes(" "+phrase+" "));
}
function relationInClause(rows:any[], ws:string[], i:number) {
  if(ws.slice(Math.max(0,i-5),i).some(w=>ambiguousOrder.test(w)))return;
  const order:DistanceOrder=/^(farthest|furthest|даль|далек)/u.test(ws[i])?"farthest":"nearest";
  const j=ws.findIndex((w,n)=>n>i && prep.has(w));
  if(j<0)return;
  let candidates=ws.slice(i+1,j);
  if(!candidates.length) {
    // "... move only the existing crate closest to ...", not an inferred
    // last noun that would silently drop a modifier like "red" or "unlocked".
    let start=i;
    while(start>0 && !verbs.has(ws[start-1]))start--;
    candidates=ws.slice(start,i);
  }
  candidates=withoutPrefix(candidates);
  if(!candidates.length || candidates.length>8 || candidates.some(w=>relation.test(w)))return;
  const refTokens=withoutPrefix(ws.slice(j+1));
  if(!refTokens.length || refTokens.some(w=>["and","or","или","и"].includes(w)))return;
  const refs=rows.filter(r=>{
    const name=labelWords(r.name??"");
    return name.length>0 && name.length<=refTokens.length &&
      key(name)===key(refTokens.slice(0,name.length)) &&
      (name.length===refTokens.length || destination.test(refTokens.slice(name.length).join(" ")));
  });
  if(refs.length!==1)return;
  const phrase=key(candidates), ref=refs[0];
  const result=rankOrigins(rows,ref.id,r=>matchesLabel(r,phrase),order);
  if(!result.reference || !result.ranked.length)return;
  return {order,metric:"world-origin" as const,candidateLabel:candidates.join(" ").slice(0,64),
    reference:{id:ref.id,world:arr(result.reference)},candidateCount:result.ranked.length,tieCount:result.tieCount,
    ranked:result.ranked.slice(0,3).map(({r,world,d})=>({id:r.id,world:arr(world),distance:round(d)}))};
}
export function relationEvidence(rows:any[], request:string) {
  let found:ReturnType<typeof relationInClause>;
  let inspected=0;
  for(const clause of normalizeLabel(request).slice(0,2400).split(/[.!?;\n]/u).slice(0,16)){
    const ws=labelWords(clause);
    for(let i=0;i<ws.length;i++){
      if(!relation.test(ws[i]))continue;
      if(++inspected>4)return;
      const hint=relationInClause(rows,ws,i);
      if(!hint)continue;
      if(found && (hint.reference.id!==found.reference.id || hint.order!==found.order || hint.candidateLabel!==found.candidateLabel))return;
      found=hint;
    }
  }
  return found;
}
