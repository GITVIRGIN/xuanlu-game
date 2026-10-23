import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url),m={};
for(const file of ['src/core/state.js','src/core/combat.js','src/core/reducer.js','src/core/card-definition.js','src/core/data.js','src/core/rules.js','scripts/visible-ui-simulation.mjs','scripts/survival-policy.mjs'])Object.assign(m,await import(new URL(file,root)));
const initial=JSON.parse(await fs.readFile(new URL('./fixtures/user-20261010-true-martial.json',import.meta.url),'utf8')).initialState;
let checks=0;
function fight({boost=0,spirit=0,marks=0,blood=0,relics=['nineSkyTribulation','asuraHeart'],version='four-difficulty-c8p8',mode='trueMartial',full=false,count=1}={}){
 const s=m.startRun(initial,{seed:1933,difficulty:mode,rulesVersion:version,...(mode==='trueMartial'?{trueMartialStyle:'spell'}:{})});m.startCombat(s);
 s.run.hp=full?1000:500;s.run.maxHp=1000;s.run.mythMastery=Object.fromEntries(['幽冥','妖','山海','天庭','洪荒','人间','昆仑','龙宫'].map(k=>[k,boost]));s.run.relics=relics;s.run.statuses=spirit?[{id:'spirit',stacks:spirit}]:[];s.run.energy=s.run.maxEnergy=10;s.run.combat.block=0;s.run.combat.flags.travelSpellCharge=0;
 const base=s.run.combat.enemies[0];s.run.combat.enemies=Array.from({length:count},(_,i)=>({...structuredClone(base),uid:'e'+i,hp:10000,maxHp:10000,block:0,statuses:[...(marks?[{id:'thunderMark',stacks:marks}]:[]),...(blood?[{id:'bleed',stacks:blood}]:[])],controlBreak:null}));return s;
}
function play(s,id){
 const c=m.makeCard(s.run,id);s.run.deck.push(c);s.run.combat.hand=[c];
 const p=m.createSurvivalPolicy({c8:true,difficulty:s.run.difficulty,profile:'spell',mature:s.run.mythMastery.幽冥===5,rulesVersion:s.run.rulesVersion});p.memory.relicIds=[...s.run.relics];p.memory.relicNames=s.run.relics.map(x=>x==='asuraHeart'?'修罗心':'九天雷劫');
 const v=m.projectVisibleState(s,'e0');p.beginView(v);const predicted=p.projectSurvivalPlay(v,v.hand[0],v.enemies[0]),estimate=p.estimate(v.hand[0],v,v.enemies[0]);
 const r=m.executeGameCommand(s,{type:'playCard',cardUid:c.uid,targetUid:'e0'});assert(r.accepted);const actual=m.projectVisibleState(r.state,'e0');
 assert(predicted,id+' projected');assert.deepEqual(predicted.hp,actual.hp,id+'/hp');assert.deepEqual(predicted.energy,actual.energy,id+'/energy');assert.equal(predicted.block,actual.block,id+'/block');assert.equal(predicted.statusMap.spirit??0,actual.statusMap.spirit??0,id+'/spirit');assert.deepEqual(predicted.enemies.map(x=>x.hp),actual.enemies.map(x=>x.hp),id+'/damage');
 for(let i=0;i<actual.enemies.length;i++)for(const k of ['bleed','thunderMark'])assert.equal(predicted.enemies[i].statusMap[k]??0,actual.enemies[i].statusMap[k]??0,id+'/'+k);
 checks++;return{actual,predicted,estimate,state:r.state};
}
// Each burst pays independently. Below three spirit still produces the ordinary burst.
for(const spirit of [0,2,3,5,6,9,12])for(const marks of [0,10,22,34]){
 const r=play(fight({spirit,marks}),'attractThunder'),bursts=Math.floor((marks+2)/12),enhanced=Math.min(bursts,Math.floor(spirit/3));
 assert.equal(10000-r.actual.enemies[0].hp[0],bursts*60+enhanced*60);assert.equal(r.actual.statusMap.spirit??0,spirit-enhanced*3);assert.equal(r.predicted.projectedThunderSpiritSpent??0,enhanced*3);assert.equal(r.estimate.hpDamage,bursts*60+enhanced*60);assert.equal(r.actual.block,bursts?8:0);
}
// Area attacks, mastery and later effects share the same finite spirit pool.
for(const id of ['thunderArmy','thunderBloodSovereign','thunderCharm','thunderCall'])for(const boost of [0,5])for(const spirit of [0,3,6])play(fight({boost,spirit,marks:10,blood:8,count:3}),id);
// Siphon amplifies blood-derived healing only, including small pools and full-health payment.
for(const boost of [0,5])for(const blood of [0,1,2,7,20])for(const asura of [false,true])for(const full of [false,true]){
 const r=play(fight({boost,blood,full,relics:asura?['asuraHeart']:[]}),'bloodRecycle'),healing=blood?Math.floor(blood/2)*(asura?2:1)+boost:0;
 assert.equal(r.actual.hp[0],full?1000:500+healing);assert.equal(r.actual.enemies[0].statusMap.bleed??0,blood-(healing?Math.ceil(blood/2):0));
}
for(const id of ['bloodOath','bloodDemonLoop'])for(const boost of [0,5])for(const blood of [0,1,20])play(fight({boost,blood}),id);
// Prior rules retain the prior damage/healing amounts, and missing relics do not charge spirit.
const old=play(fight({spirit:0,marks:10,version:'four-difficulty-c8p6'}),'attractThunder');assert.equal(10000-old.actual.enemies[0].hp[0],120);
const oldHeal=play(fight({boost:5,blood:2,version:'four-difficulty-c8p6',relics:['asuraHeart']}),'bloodRecycle');assert.equal(oldHeal.actual.hp[0],512);
const ordinary=play(fight({spirit:3,marks:6,relics:[]}),'attractThunder');assert.equal(ordinary.actual.statusMap.spirit,3);assert.equal(10000-ordinary.actual.enemies[0].hp[0],60);
for(const mode of ['regular','hard'])for(const boost of [0,5])for(const blood of [0,1,6,25]){
 const r=play(fight({mode,boost,blood,relics:[]}),'bloodOath'),healing=blood?Math.floor(blood/2)+boost:0;
 assert.equal(r.actual.hp[0],497+healing);assert.equal(r.estimate.heal,healing);
}
for(const version of ['four-difficulty-c8p6','four-difficulty-c8p7']){
 const r=play(fight({version,marks:10,spirit:0}),'attractThunder');assert.equal(10000-r.actual.enemies[0].hp[0],120);
 const r2=play(fight({version,blood:2,boost:5}),'bloodRecycle');assert.equal(r2.actual.hp[0],512);
 assert.equal(m.cardDefinitionForRun({difficulty:'regular',rulesVersion:version},m.cards.bloodOath).effects[1].type,'status');
}
assert.equal(m.cardDefinitionForRun({difficulty:'beginner',rulesVersion:'four-difficulty-c8p8'},m.cards.bloodOath).effects[1].type,'status');
const {relicTextForRun}=await import('../src/ui/relicText.js'),{describeStatus}=await import('../src/ui/statusPresentation.js');
const hint={trueMartial:true,rulesVersion:'four-difficulty-c8p8',relics:['nineSkyTribulation','asuraHeart'],statuses:[{id:'spirit',stacks:3}]};
assert.match(relicTextForRun(hint,'nineSkyTribulation'),/不足时仍触发60点/);assert.match(relicTextForRun(hint,'asuraHeart'),/固定回复只加一次/);
assert.match(JSON.stringify(describeStatus({id:'spirit',stacks:3},hint,'player')),/消耗3层/);assert.match(JSON.stringify(describeStatus({id:'thunderMark',stacks:11},hint,'enemy')),/后续不足3层/);
// The card and opening log must not promise a funded burst when no spirit is available.
for(const trueMartial of [false,true])for(const hasRelic of [false,true]){
 const r={...hint,trueMartial,relics:hasRelic?['nineSkyTribulation']:[],statuses:[]};
 const card=m.cardDefinitionForRun(r,m.cards.nineHeavenTribulation);
 assert.match(card.text,new RegExp('雷痕满 '+(trueMartial&&hasRelic?12:8)+' 层'));
 assert.deepEqual(card.effects,m.cardDefinitionForRun({...r,rulesVersion:'four-difficulty-c8p7'},m.cards.nineHeavenTribulation).effects);
}
for(const version of ['four-difficulty-c8p7','four-difficulty-c8p8']){
 const s=m.startRun(initial,{seed:1933,difficulty:'trueMartial',trueMartialStyle:'spell',rulesVersion:version});s.run.relics=['nineSkyTribulation'];m.startCombat(s);
 const entry=s.run.combat.log.find(x=>x.startsWith('九天雷劫引动雷云'));
 assert.equal(entry,version==='four-difficulty-c8p7'?'九天雷劫引动雷云，敌方获得 3 层雷印。天劫总伤 120。':'九天雷劫引动雷云，敌方获得 3 层雷痕。每12层雷痕触发60点天劫；每次若有至少3层灵气，消耗3层提高至120点。');
}
console.log({pass:true,checks,scope:'SOURCE contract checks only: per-burst spirit payment, insufficient funding, multiple targets, mastery, partial/full healing, public projection, prior numeric behavior.'});
