const {test,after}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tersivo-evidence-'));
require('esbuild').buildSync({stdin:{resolveDir:path.resolve(__dirname,'../src'),contents:'export * from "./requirement-evidence";export * from "./pre-review-correction";'},bundle:true,format:'cjs',platform:'node',outfile:dir+'/bundle.cjs'});
const {observableRequirements:read,requiresExactArrival,proposeEvidenceCorrection:correct,contactTestCorrection:contact}=require(dir+'/bundle.cjs');
after(()=>fs.rmSync(dir,{recursive:true,force:true}));
const en='Put one collectible to the LEFT and one hazard to the RIGHT, both reachable by walking straight from spawn within one second. Idle should be safe. Collecting the item wins; walking into the hazard loses. Keep the floor, camera and sun unchanged. No scripts.';
const ru='Слева от игрока должна быть одна ловушка: за секунду ходьбы влево проигрываешь. Справа один кристалл: за секунду ходьбы вправо собираешь его и выигрываешь. Если стоять на месте секунду, ничего не происходит. Не меняй пол.';
const rows=[{id:1,role:'Player',p:[0,.5,0],s:[1,1,1]},{id:2,role:'Pickup',p:[-2,.5,0],s:[1,1,1]},{id:3,role:'Hazard',p:[2,.5,0],s:[1,1,1]}];
const hp={actions:[{op:'set',id:1,role:'Player'}],tests:[{label:'Idle',steps:[{keys:[],frames:60,expect:{hp:{min:1},result:'running'}}],expect:{result:'running'}},{label:'L',steps:[{keys:['KeyA'],frames:60,expect:{result:'win'}}]},{label:'R',steps:[{keys:['KeyD'],frames:60,expect:{result:'lose'}}]}]};
const flag={actions:hp.actions,test:{steps:[{keys:[],frames:15,expect:{result:'running'}},{keys:['KeyA'],frames:30,expect:{flag:'custom_mode'}},{keys:[],frames:10,expect:{result:'win'}}]}};
const never=()=>assert.fail('Must not run a preview');
function probe(r,t){const all=t.steps.map(s=>s.expect??{});const hp=all.some(e=>e.hp),flag=all.some(e=>e.flag);const keys=t.steps.flatMap(s=>s.keys);const role=keys.includes('KeyA')?'Pickup':keys.includes('KeyD')?'Hazard':'Player';const result=role==='Pickup'?'win':role==='Hazard'?'lose':'running'; return {complete:true,result,passed:!hp&&!flag,score:result==='win'?1:0,flagsTotal:0,player:{id:1,p:r.find(o=>o.role===role).p},checks:hp?{'step1.hp':false,'step1.result':true}:flag?{'step2.flag':false,'step3.executed':false}:{result:true},trace:flag?[{step:3,skipped:true}]:[]};}
test('requirements derive from request not scene: translations, permutation, negation, explicit duration',()=>{
  const pairs=s=>read(s).map(p=>[p.result,p.key,p.frames]);
  assert.deepEqual(pairs(en),[['running',undefined,60],['win','KeyA',60],['lose','KeyD',60]]);
  assert.deepEqual(pairs(ru),[['running',undefined,60],['win','KeyD',60],['lose','KeyA',60]]);
  assert.equal(read(en.replace('one second','0.5 seconds'))[0].frames,30);
  for(const s of [en.replace('one second','500ms'),en.replace('one second','six seconds'),en.replace('the item wins','the item must not win'),en.replace('the RIGHT','the LEFT'),ru.replace('стоять на месте','не стоять на месте'),'unstructured project'])assert.deepEqual(pairs(s),[]);
});
test('only contact; preserve strict or ambiguous arrival requirements in both languages',()=>{
 const spec={steps:[{moveTo:{p:rows[1].p,tolerance:.1},frames:45,expect:{result:'win'}}]};
 const native={complete:true,result:'win',score:1,checks:{'step1.reached':false},testIssue:{code:'terminal_before_waypoint',step:1},trace:[{step:1,player:[-1.3,.5,0],route:{status:'game_ended'}}]};
 for(const req of ['Дойди до центра маяка (погрешность 0,1 м), а потом собери его','Pick up the gem at the centre','Touch it within 0.1 m','Reach the beacon and collect it','Подбери кристалл в пределах радиуса','Собери с допуском 5 см','Collect it, then wait']){assert.equal(requiresExactArrival(req),true);assert.equal(contact(spec,rows,native,req),undefined);}
 assert.ok(contact(spec,rows,native,'Collect the gem'));assert.ok(contact(spec,rows,native,'Собери предмет'));
});
test('no simulator or extra call for ordinary plans, required HP/flags, ambiguous descriptions or scenes with producers',()=>{
 const ordinary=structuredClone(hp);delete ordinary.tests[0].steps[0].expect.hp;
 assert.equal(correct(ordinary,[],rows,en,never),undefined);
 for(const more of ['Keep HP above 0.','Должно оставаться здоровье.','The last heart must remain.','Никакого урона.'])assert.equal(correct(hp,[],rows,en+' '+more,never),undefined);
 for(const more of ['Set flag foo.','Check custom_mode.','Требуется установленная метка.','Track a checkpoint.'])assert.equal(correct(flag,[],rows,en+' '+more,never),undefined);
 for(const component of [{script:'old'},{rpg:{type:'player'}},{trigger:{when:'enter'}}]){assert.equal(correct(hp,[component],rows,en,never),undefined);assert.equal(correct(hp,[],[...rows,component],en,never),undefined);}
 assert.equal(correct(flag,[],rows,'Do something interesting',never),undefined);
});
test('fresh draft only; show original and preserve inputs/action IDs; fix both original failure shapes',()=>{
 for(const draft of [hp,flag]){const snapshot=structuredClone(draft);const calls=[];const out=correct(draft,[],rows,en,(r,t)=>(calls.push(t),probe(r,t)));assert.ok(out);
 assert.deepEqual(out.original,draft.tests??draft.test);assert.deepEqual(out.plan.actions,draft.actions);assert.deepEqual(draft,snapshot);assert.equal(out.plan.tests.length,3);assert.equal(calls.length,4);assert.ok(out.details.length);
 if(draft===hp){assert.deepEqual(out.plan.tests[0].steps[0],{frames:60,keys:[],expect:{result:'running'}});assert.deepEqual(out.plan.tests.slice(1),hp.tests.slice(1));}
 else {assert.deepEqual(out.plan.tests[0].expect,{result:'win'});assert.deepEqual(out.plan.tests[0].steps.map(s=>[s.frames,s.keys]),flag.test.steps.map(s=>[s.frames,s.keys]));}
 }});
test('unrelated failures, skipped inputs, conflicting outcome, wrong role, simulations without proof prevent any suggestion',()=>{
 for(const tamper of [r=>({...r,complete:false}),r=>({...r,rpg:{hp:15}}),r=>({...r,flagsTotal:1}),r=>({...r,checks:{...r.checks,minScore:false}}),r=>({...r,player:{id:1,p:[10,0,10]}}),r=>({...r,score:0})])assert.equal(correct(hp,[],rows,en,(s,t)=>tamper(probe(s,t))),undefined);
 for(const edit of [s=>s.keys=['KeyE'],s=>s.expect.minScore=1,s=>s.expect.result='lose']){const f=structuredClone(flag);edit(f.test.steps[2]);assert.equal(correct(f,[],rows,en,probe),undefined);}
});

test("ordered path evidence accumulates explicit vectors and rejects ambiguous timing or intent",()=>{
  const output=path.join(dir,'route.cjs');
  require('esbuild').buildSync({entryPoints:[path.resolve(__dirname,'../src/route-evidence.ts')],bundle:true,platform:'node',outfile:output});
  const {routeEvidence}=require(output);
  const task="Speed 6. Walk backward 30 frames to set flag quartz. Then walk right for 1 second to win at a zone requiring quartz. Right alone cannot win.";
  const result=routeEvidence(task);
  assert.deepEqual(result.walk,{speed:6,turnXZ:[0,3],finishXZ:[6,3]});
  assert.deepEqual(result.tests[0].steps,[
    {keys:['KeyS'],frames:30,expect:{flag:'quartz',result:'running'}},
    {keys:['KeyD'],frames:60},
  ]);
  assert.deepEqual(result.tests[1].steps,[{keys:['KeyD'],frames:60}]);
  assert.equal(result.tests[1].expect.result,'running');
  const ru="Со скоростью 2 иди влево 1 секунду, установи флаг lock. Затем иди назад 30 кадров до победы с условием lock. Если сначала назад, победы нет.";
  assert.deepEqual(routeEvidence(ru).walk.finishXZ,[-2,1]);
  for(const [from,to] of [
    ['30 frames','30 milliseconds'],['30 frames','60 or 30 frames'],
    ['backward','backward or forward'],['right for','left for'],['quartz. Right','other. Right'],
    ['1 second','3 seconds'],['Speed 6','Speed 6, speed 3'],['Right alone cannot win','Right alone wins'],
    ['zone','static wall'],['30 frames','30 frames to [2,0,6]'],['1 second','0.01 second'],
    ['Then','Instead'],['backward','not backward'],['set flag','avoid setting flag'],
  ])assert.equal(routeEvidence(task.replace(from,to)),undefined,from+" => "+to);
});

test("step-local position observations keep exact assertions and refuse ambiguous inputs",()=>{
  const {positionTestCorrection:fix}=require(dir+'/bundle.cjs');
  const scene=[{id:15,kind:'Cube',name:'Slate',p:[0,0,0]}];
  const p=[2,.5,1], step={frames:3,expect:{objectAt:{id:15,space:'world',p,tolerance:.01}}};
  const raw={message:'Move',actions:[{op:'set',id:15,p}],test:{steps:[step]}};
  const suggested=fix(raw,scene);
  assert.deepEqual(suggested.original,raw.test);
  assert.deepEqual(suggested.test,{steps:[{...step,keys:[]}]});
  for(const item of [{...step,keys:['KeyD']},{...step,moveTo:{p}}, {...step,frames:0},
    {...step,expect:{...step.expect,flag:'proof'}},
    {...step,expect:{objectAt:{...step.expect.objectAt,id:2}}}]){
    assert.equal(fix({...raw,test:{steps:[item]}},scene),undefined);
  }
  assert.equal(fix(raw,[{...scene[0],body:'Dynamic'}]),undefined);
  assert.equal(fix({...raw,test:{steps:[step,step]}},scene),undefined);
});
