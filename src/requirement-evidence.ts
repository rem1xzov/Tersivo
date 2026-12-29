// A deliberately small vocabulary of observable requirements. No model-supplied
// label is a source of intent; unrecognised/ambiguous requests remain unchanged.
type Outcome = 'win' | 'lose' | 'running';
export type OutcomeProbe = {result:Outcome; key?:string; role?:'Pickup'|'Hazard'; frames:number};
const text = (s:string) => s.normalize('NFKC').toLowerCase().replace(/ё/g,'е');

// Contact is not arrival. Temporal/ordered, spatial and quantitative wording
// is ambiguous, including in fragments that follow a contact verb.
export function requiresExactArrival(raw:string) {
  return /waypoint|arriv|\breach\b|reaches|reached|reaching|coordinates?|position|exact|precis|centre|center|middle|toleran|radius|distance|\bwithin\s+(?:[\d.,]+|a|one)\s*(?:m\b|met[er])|\bthen\b|\bbefore\b|±|точк|координат|позици|центр|середин|погрешност|допуск|радиус|расстоян|точн|дой(?:ди|ти)|дойд|добер|достиг|подойд|приди|затем|потом|прежде/.test(text(raw));
}
const hpLanguage = /\bhp\b|health|hit\s*points?|life|lives|hearts?|damage|injur|hurt|wound|heal|hitpoints?|stamina|vital|rpg|role.play|damageable|respawn|mortality|wounded|здоров|\bхп\b|хп|очк.{0,8}жизн|жизн|серд[ец]|урон|ранен|лечение|вынослив|рпг/;
const flagLanguage = /flag|state|checkpoint|signal|boolean|mark|variable|condition|activat|unlock|quest|progress|switch|sequen|after|before|then\b|флаг|метк|состояни|перемен|услови|чекпоинт|сигнал|активир|разблокир|квест|прогресс|переключ|сначала|затем|потом|после|перед/;
export const mentionsHealth = (s:string) => hpLanguage.test(text(s));
export const mentionsFlag = (s:string, flag:string) => flagLanguage.test(text(s)) || text(s).includes(text(flag));
const directions = [
  [/\bleft\b|слева|влево/, 'KeyA'], [/\bright\b|справа|вправо/, 'KeyD'],
  [/\bforward\b|спереди|вперед/, 'KeyW'], [/\bbackward[s]?\b|сзади|назад/, 'KeyS'],
] as const;
const rules = [
  {result:'win',role:'Pickup',object:/collect|pick.?up|соб(е|и)р|подб(е|и)р|предмет|кристалл/,ending:/\bwin(?:s|ning)?\b|victory|побед|выигр/},
  {result:'lose',role:'Hazard',object:/hazard|trap|danger|ловуш|опасност/,ending:/\blos(?:e[s]?|ing|s)\b|defeat|проигр|поражени/},
] as const;
const negative = /\b(not|never|unless|except|instead|without|avoid|no)\b|(?:^|\s)(?:не|нельзя|кроме|без|никогда|избегай)(?:\s|$)/;

// Read straight cardinal controls and requested outcomes independently. Retain
// only identifiable relations; don't infer left/right from the proposed level.
export function observableRequirements(raw:string): OutcomeProbe[] {
  const s=text(raw);
  if (!s || /(?:\bafter\b|\bbefore\b|\bonly if\b|сначала|затем|потом|прежде|только если)/.test(s)) return [];
  const clauses=s.split(/[.;:!?\n]|\band\b|\bbut\b/u).map(x=>x.trim()).filter(Boolean);
  const seconds=[...s.matchAll(/(\d+(?:[.,]\d+)?|\bone\b|\bhalf\b|одн[уаой]*)\s*(?:seconds?\b|секунд[уыае]?)/g)]
    .map(m=> /\d/.test(m[1]) ? +m[1].replace(',','.') : m[1]==='half' ? .5 : 1);
  // Don't invent a one-second deadline in other units or when an explicit
  // duration couldn't be parsed. The default below is a bounded sample only.
  const timeSpans=s.match(/seconds?\b|секунд[а-я]*/g)??[];
  const bareRussian=s.match(/(?:за|на|месте)\s+секунду/g)??[];
  if(/millisecond|frames?\b|milliseconds?\b|\d+\s*(?:ms|s)\b|кадр|миллисекунд/.test(s)||seconds.length+bareRussian.length!==timeSpans.length)return [];
  if (new Set(seconds).size>1 || seconds.some(n=>n<=0||n>4)) return [];
  const frames=Math.floor((seconds[0]??1)*60);
  const probes:OutcomeProbe[]=[];
  // Refuse conflicting/negative role-outcome clauses, not unrelated instructions
  // such as "No scripts" / "Do not edit the floor".
  for(const clause of clauses){
    if((rules.some(r=>r.ending.test(clause)||r.object.test(clause))||/idle|стоять|бездейств/.test(clause))&&negative.test(clause.replace(/ничего не происходит/g,'nothing happens'))) return [];
  }
  if(clauses.some(c=>/idle|still|стоять|стоишь|бездейств/.test(c)&&/safe|running|nothing|безопас|ничего не происходит|неподвиж/.test(c)))probes.push({result:'running',frames});
  for(const r of rules){
    const attributed=clauses.some(c=>r.ending.test(c)&&r.object.test(c));
    const withName=clauses.filter(c=>r.object.test(c));
    const namedSides=directions.filter(([re])=>withName.some(c=>re.test(c)));
    const endSides=directions.filter(([re])=>clauses.some(c=>r.ending.test(c)&&re.test(c)));
    const keys=new Set([...namedSides,...endSides].map(([,k])=>k));
    if(keys.size>1 || (rules.some(other=>other!==r&&withName.some(c=>other.ending.test(c))))) return [];
    if(keys.size===1 && (attributed||endSides.length)) probes.push({result:r.result,role:r.role,key:[...keys][0],frames});
    // If a terminal outcome is requested but not tied unambiguously to a
    // control, another outcome's probe cannot stand in for it.
    else if(clauses.some(c=>r.ending.test(c)))return [];
  }
  return probes.some(p=>p.role) && new Set(probes.map(p=>p.key)).size===probes.length ? probes : [];
}
