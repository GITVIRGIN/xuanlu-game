import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startRun,makeCard} from '../src/core/state.js';
import {startCombat} from '../src/core/combat.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {cards} from '../src/core/data.js';
import {cardDefinitionForRun} from '../src/core/card-definition.js';
import {effectiveCardCost} from '../src/core/myth.js';
import {projectVisibleState} from './visible-ui-simulation.mjs';
import {createSurvivalPolicy} from './survival-policy.mjs';
import {SUPPORTED_RULES_VERSIONS,usesC6CardCycle,usesC7Rhythm,usesC8P6Rules} from '../src/core/difficulties.js';
const initial=JSON.parse(await readFile(new URL('./fixtures/user-20261010-true-martial.json',import.meta.url),'utf8')).initialState;
function fight(mode='hard',version='four-difficulty-c8p7'){
 const s=startRun(initial,{seed:1933,difficulty:mode,rulesVersion:version,...(mode==='trueMartial'?{trueMartialStyle:'spell'}:{})});startCombat(s);
 s.run.hp=s.run.maxHp=1000;s.run.mythMastery={};s.run.relics=[];s.run.statuses=[];s.run.energy=s.run.maxEnergy=10;s.run.combat.block=0;s.run.combat.flags.travelSpellCharge=0;s.run.combat.enemies=s.run.combat.enemies.slice(0,1);
 const e=s.run.combat.enemies[0];e.hp=e.maxHp=10000;e.block=0;e.statuses=[];e.controlBreak=null;return s;
}
function play(s,id){
 const e=s.run.combat.enemies[0],c=makeCard(s.run,id);s.run.deck.push(c);s.run.combat.hand=[c];
 const p=createSurvivalPolicy({c8:true,difficulty:s.run.difficulty,profile:'control',mature:false,rulesVersion:s.run.rulesVersion});p.memory.relicIds=[...s.run.relics];p.memory.relicNames=[];
 const v=projectVisibleState(s,e.uid);p.beginView(v);const predicted=p.projectSurvivalPlay(v,v.hand[0],v.enemies[0]),estimate=p.estimate(v.hand[0],v,v.enemies[0]),r=executeGameCommand(s,{type:'playCard',cardUid:c.uid,targetUid:e.uid});assert(r.accepted);
 const actual=projectVisibleState(r.state,e.uid);assert.equal(actual.energy[0],10-cardDefinitionForRun(s.run,cards[id]).cost);assert.deepEqual(predicted.enemies.map(x=>x.hp),actual.enemies.map(x=>x.hp));assert.equal(predicted.block,actual.block);
 for(let i=0;i<actual.enemies.length;i++)for(const k of ['bind','chaos','stun','poison','stasis','brittle','controlRecovery','thunderMark'])assert.equal(predicted.enemies[i].statusMap[k]??0,actual.enemies[i].statusMap[k]??0,k);
 return {actual,predicted,estimate,state:r.state};
}
test('control follow-up works during recovery without bypassing immunity or stacking bonuses',()=>{
 for(const mode of ['regular','hard'])for(const [recovery,brittle,damage]of [[0,0,4],[4,0,12],[0,2,18],[4,2,18]]){
  const s=fight(mode),e=s.run.combat.enemies[0];if(recovery)e.controlBreak={active:true,remainingActions:recovery,blockedStatuses:['bind','chaos','stun']};if(brittle)e.statuses.push({id:'brittle',stacks:brittle});
  const r=play(s,'bindingRope');assert.equal(r.actual.enemies[0].hp[0],10000-damage);assert.equal(r.estimate.hpDamage,damage);if(recovery)assert.equal(r.actual.enemies[0].statusMap.bind??0,0);
  if(recovery||brittle)assert(r.state.run.combat.log.some(x=>x.startsWith('控势缚妖，')));
 }
});
test('poison-to-guard cost is paid separately by every living poisoned supplier, without stasis waiver',()=>{
 for(const mode of ['regular','hard'])for(const pools of [[0],[1],[4],[25],[25,4,1,0]])for(const stasis of [0,3]){
  const s=fight(mode),base=s.run.combat.enemies[0];s.run.combat.enemies=pools.map((poison,i)=>({...structuredClone(base),uid:'enemy'+i,statuses:[...(poison?[{id:'poison',stacks:poison}]:[]),...(stasis?[{id:'stasis',stacks:stasis}]:[])]}));
  const r=play(s,'softBoneSmoke');assert.equal(r.actual.block,pools.some(x=>x>0)?9:0);assert.equal(r.estimate.damage,0,'resource cost is not negative damage');assert.equal(r.estimate.hpDamage,0);
  r.actual.enemies.forEach((e,i)=>{assert.equal(e.statusMap.poison,pools[i]-Math.ceil(pools[i]*.25)+7);assert.equal(e.statusMap.stasis??0,stasis);});
 }
});
test('TM thunder cards have separate roles and public projection matches each burst boundary',()=>{
 for(const id of ['attractThunder','thunderCharm','thunderCall'])for(const marks of [0,7,11]){
  const s=fight('trueMartial');s.run.relics=['nineSkyTribulation'];s.run.combat.enemies[0].statuses=marks?[{id:'thunderMark',stacks:marks}]:[];
  const r=play(s,id);assert.deepEqual(r.predicted.statusMap,r.actual.statusMap);if(id==='attractThunder')assert.equal(r.actual.statusMap.spirit??0,0);if(id==='thunderCharm')assert.equal(r.actual.statusMap.spirit,1);
 }
 const hint={trueMartial:true,rulesVersion:'four-difficulty-c8p7'},a=cardDefinitionForRun(hint,cards.attractThunder);assert.equal(a.cost,0);assert.equal(a.effects.length,1);assert.equal(a.effects[0].stacks,2);
});
test('cost resolution follows the same definition as the card text across every supported version',()=>{
 for(const rulesVersion of SUPPORTED_RULES_VERSIONS)for(const mode of ['beginner','regular','hard','trueMartial'])for(const card of Object.values(cards)){
  const run={rulesVersion,trueMartial:mode==='trueMartial',difficulty:mode,mythMastery:{}};assert.equal(effectiveCardCost(run,card).baseCost,cardDefinitionForRun(run,card)?.cost??0,`${rulesVersion}/${mode}/${card.id}`);
 }
});
test('old C8P6 saves retain their original card roles and all inherited rules',()=>{
 const old={trueMartial:true,rulesVersion:'four-difficulty-c8p6',difficulty:'trueMartial'},now={...old,rulesVersion:'four-difficulty-c8p7'};
 assert(SUPPORTED_RULES_VERSIONS.includes(old.rulesVersion));assert(usesC6CardCycle(old));assert(usesC7Rhythm(old));assert(usesC8P6Rules(old));assert(usesC8P6Rules(now));
 assert(cardDefinitionForRun(old,cards.attractThunder).effects.some(e=>e.status==='spirit'));
 const ordinary={...old,trueMartial:false,difficulty:'hard'};assert(!cardDefinitionForRun(ordinary,cards.softBoneSmoke).effects.some(e=>e.poisonGuardConsumeRatio));assert(!cardDefinitionForRun(ordinary,cards.bindingRope).effects.some(e=>e.breakRecoveryBonus));
 for(const id of ['softBoneSmoke','bindingRope'])for(const difficulty of ['beginner','trueMartial'])assert.deepEqual(cardDefinitionForRun({...old,difficulty,trueMartial:difficulty==='trueMartial'},cards[id]),cardDefinitionForRun({...now,difficulty,trueMartial:difficulty==='trueMartial'},cards[id]));
});
