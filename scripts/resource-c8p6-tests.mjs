import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startRun,makeCard} from '../src/core/state.js';
import {startCombat,endTurn} from '../src/core/combat.js';
import {applyEffect} from '../src/core/effects.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {addStatus,statusStacks} from '../src/core/status.js';
import {cards} from '../src/core/data.js';
import {cardDefinitionForRun} from '../src/core/card-definition.js';
import {projectVisibleState} from './visible-ui-simulation.mjs';
import {createSurvivalPolicy} from './survival-policy.mjs';
import {statusPresentation} from '../src/ui/statusPresentation.js';
import {relicTextForRun} from '../src/ui/relicText.js';
import {usesC6CardCycle,usesC7Rhythm,usesC8P5Rules,tuningForRun,SUPPORTED_RULES_VERSIONS} from '../src/core/difficulties.js';
const initial=JSON.parse(await readFile(new URL('./fixtures/user-20261010-true-martial.json',import.meta.url),'utf8')).initialState;
function fight(version='four-difficulty-c8p6'){
 const s=startRun(initial,{seed:1933,rulesVersion:version,trueMartialStyle:'control'});startCombat(s);s.run.hp=500;s.run.maxHp=1000;s.run.mythMastery={};s.run.relics=[];s.run.statuses=[];s.run.energy=10;s.run.combat.block=0;s.run.combat.flags.travelSpellCharge=0;s.run.combat.enemies=s.run.combat.enemies.slice(0,1);
 const e=s.run.combat.enemies[0];e.hp=e.maxHp=10000;e.statuses=[];e.block=0;e.intent={type:'attack',value:20};return s;
}
function publicPlay(s,id){
 const e=s.run.combat.enemies[0],c=makeCard(s.run,id);s.run.deck.push(c);s.run.combat.hand=[c];
 const p=createSurvivalPolicy({c8:true,c8p1:true,difficulty:'trueMartial',profile:'control',mature:false,rulesVersion:s.run.rulesVersion});p.memory.relicIds=[...s.run.relics];p.memory.relicNames=[];
 const v=projectVisibleState(s,e.uid);p.beginView(v);const prediction=p.projectSurvivalPlay(v,v.hand[0],v.enemies[0]),estimate=p.estimate(v.hand[0],v,v.enemies[0]),result=executeGameCommand(s,{type:'playCard',cardUid:c.uid,targetUid:e.uid});assert(result.accepted);return {actual:projectVisibleState(result.state,e.uid),state:result.state,prediction,estimate};
}
test('TM siphons pay once per supplier, including full HP and stasis, with optional Asura double heal',()=>{
 for(const asura of [false,true])for(const full of [false,true]){
  const s=fight(),a=s.run.combat.enemies[0],b={...structuredClone(a),uid:'second'};s.run.combat.enemies.push(b);if(asura)s.run.relics=['asuraHeart'];if(full)s.run.hp=1000;addStatus(a,'bleed',9);addStatus(b,'bleed',3);addStatus(a,'stasis',2);
  const effect=cardDefinitionForRun(s.run,cards.bloodRecycle).effects.find(e=>e.type==='bleedSiphon');applyEffect(s,{...effect,target:'allEnemies'},a.uid);
  assert.equal(statusStacks(a,'bleed'),4);assert.equal(statusStacks(b,'bleed'),1);assert.equal(statusStacks(a,'stasis'),2);assert.equal(s.run.hp,full?1000:500+(asura?12:6));
 }
});
test('each card hit pays a quarter of current bleed without spending protective stasis',()=>{
 for(const pool of [1,9,80])for(const stasis of [0,2]){
  const s=fight(),e=s.run.combat.enemies[0];addStatus(e,'bleed',pool);if(stasis)addStatus(e,'stasis',stasis);
  const {actual,prediction}=publicPlay(s,'strike');assert.equal(actual.enemies[0].statusMap.bleed??0,Math.max(0,pool-Math.max(2,Math.ceil(pool*.25))));assert.equal(actual.enemies[0].statusMap.stasis??0,stasis);
  assert.deepEqual(prediction.enemies[0].hp,actual.enemies[0].hp);assert.equal(prediction.enemies[0].statusMap.bleed??0,actual.enemies[0].statusMap.bleed??0);
 }
 const s=fight(),e=s.run.combat.enemies[0];addStatus(e,'bleed',80);addStatus(e,'stasis',3);const {actual,prediction}=publicPlay(s,'chainBlade');assert.equal(actual.enemies[0].statusMap.bleed,45);assert.equal(actual.enemies[0].statusMap.stasis,3);assert.deepEqual(prediction.enemies[0].hp,actual.enemies[0].hp);
});
test('control recovery and brittle are attack windows, with no duplicate conditional bonus',()=>{
 for(const statuses of [[],[['bind',1]],[['brittle',2]],[['bind',1],['brittle',2]],[['controlRecovery',4]],[['controlRecovery',4],['brittle',2]]]){
  const s=fight(),e=s.run.combat.enemies[0];for(const [id,n]of statuses)if(id==='controlRecovery')e.controlBreak={active:true,remainingActions:n};else addStatus(e,id,n);
  const {actual,prediction,estimate,state}=publicPlay(s,'curseKill'),expected=Math.ceil((statuses.length?25:8)*(statuses.some(([id])=>id==='brittle')?1.5:1));
  assert.equal(10000-actual.enemies[0].hp[0],expected);assert.deepEqual(prediction.enemies[0].hp,actual.enemies[0].hp);assert.equal(estimate.hpDamage,expected);
  if(statuses.some(([id])=>id==='controlRecovery'))assert(state.run.combat.log.some(x=>x.includes('追击破控恢复')));
 }
});
test('turtle guard requires alive paid reactive damage, is 4 only, once per turn',()=>{
 for(const [block,spikes,locked,attack,ward,alive]of [[60,10,false,20,0,true],[60,0,false,20,0,true],[60,10,true,20,0,true],[60,10,false,8,0,true],[60,10,false,20,60,true],[12,10,false,1000,0,false]]){
  const s=fight(),e=s.run.combat.enemies[0];s.run.relics=['turtleShell'];s.run.combat.block=block;if(spikes)addStatus(s.run,'spikes',spikes);if(locked)addStatus(s.run,'blockShield',1);if(ward)addStatus(s.run,'ward',ward);e.intent={type:'attack',value:attack};s.run.combat.enemies.push({...structuredClone(e),uid:'second'});const combat=s.run.combat;endTurn(s);
  const logs=combat.log.filter(x=>x.startsWith('荆棘护身：')),eligible=spikes>0&&!locked&&attack>=12&&!ward&&alive;assert.equal(logs.length,eligible?1:0);if(eligible)assert.match(logs[0],/获得 4 点格挡/);
 }
 const p=createSurvivalPolicy({c8:true,difficulty:'trueMartial',profile:'shell',mature:false,rulesVersion:'four-difficulty-c8p6'});p.memory.relicIds=['turtleShell'];p.memory.relicNames=['玄龟甲'];const enemy={uid:'a',hp:[1000,1000],block:0,statusMap:{},attack:18,intentType:'attack'};assert.equal(p.reactiveReturn({hp:[100,100],block:20,statusMap:{spikes:10},enemies:[enemy,{...enemy,uid:'b'}]}),17);
});
test('C8P5 saves keep flat bleed costs, protected hits and older conditional spell',()=>{
 const s=fight('four-difficulty-c8p5'),e=s.run.combat.enemies[0];assert(SUPPORTED_RULES_VERSIONS.includes(s.run.rulesVersion));assert(usesC6CardCycle(s.run));assert(usesC7Rhythm(s.run));assert(usesC8P5Rules(s.run));assert.deepEqual(tuningForRun(s.run),tuningForRun({...s.run,rulesVersion:'four-difficulty-c8p6'}));
 addStatus(e,'bleed',80);addStatus(e,'stasis',2);const {actual}=publicPlay(s,'strike');assert.equal(actual.enemies[0].statusMap.bleed,80);assert.equal(actual.enemies[0].statusMap.stasis,1);
 const definition=cardDefinitionForRun(s.run,cards.bloodRecycle);assert(!definition.effects.some(x=>x.siphonConsumeRatio));assert.equal(definition.effects[0].asuraConsumeRatio,.5);assert(!cardDefinitionForRun(s.run,cards.curseKill).effects.some(x=>x.breakRecoveryBonus));
});
test('player-facing costs agree with current layers and retain the old explanations',()=>{
 const s=fight();s.run.relics=['turtleShell'];assert.match(statusPresentation({id:'bleed',stacks:80},s.run,'enemy').explanation,/当前80层会消耗20层/);assert.match(statusPresentation({id:'stasis',stacks:3},s.run,'enemy').explanation,/追伤也需要支付25%/);assert.match(relicTextForRun(s.run,'turtleShell'),/回补4点/);assert.match(relicTextForRun(s.run,'asuraHeart'),/只支付一次/);
 const old={...s.run,rulesVersion:'four-difficulty-c8p5'};assert.match(statusPresentation({id:'bleed',stacks:80},old,'enemy').explanation,/随后消耗2层/);assert.doesNotMatch(relicTextForRun(old,'turtleShell'),/回补4点/);
});
