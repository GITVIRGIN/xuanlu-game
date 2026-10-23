import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startRun,makeCard} from '../src/core/state.js';
import {startCombat,endTurn,bossBlockCadenceApplies} from '../src/core/combat.js';
import {applyEffect} from '../src/core/effects.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {addStatus,statusStacks} from '../src/core/status.js';
import {cardDefinitionForRun} from '../src/core/card-definition.js';
import {cards} from '../src/core/data.js';
import {projectVisibleState} from './visible-ui-simulation.mjs';
import {createSurvivalPolicy} from './survival-policy.mjs';
import {statusPresentation} from '../src/ui/statusPresentation.js';
import {relicTextForRun} from '../src/ui/relicText.js';
import {usesC6CardCycle,usesC7Rhythm,usesC8P4Rules,tuningForRun,SUPPORTED_RULES_VERSIONS} from '../src/core/difficulties.js';
const initial=JSON.parse(await readFile(new URL('./fixtures/user-20261010-true-martial.json',import.meta.url),'utf8')).initialState;
function fight(mode='regular',floor=1,seed=91377){
 const s=startRun(initial,{seed,rulesVersion:'four-difficulty-c8p5',...(mode==='trueMartial'?{trueMartialStyle:'poison'}:{difficulty:mode})});s.run.floor=floor;startCombat(s);
 s.run.hp=s.run.maxHp=1000;s.run.mythMastery={};s.run.relics=[];s.run.statuses=[];s.run.energy=10;s.run.combat.block=0;s.run.combat.flags.travelSpellCharge=0;s.run.combat.enemies=s.run.combat.enemies.slice(0,1);
 const e=s.run.combat.enemies[0];e.hp=e.maxHp=10000;e.statuses=[];e.block=0;e.intent={type:'attack',value:40};return s;
}
function play(s,id){const c=makeCard(s.run,id);s.run.deck.push(c);s.run.combat.hand=[c];const r=executeGameCommand(s,{type:'playCard',cardUid:c.uid,targetUid:s.run.combat.enemies[0].uid});assert(r.accepted);return r.state;}
test('fresh smoke lays poison without earning its own prerequisite block',()=>{
 for(const mode of ['regular','hard']){const s=play(fight(mode),'softBoneSmoke');assert.equal(s.run.combat.block,0);assert.equal(statusStacks(s.run.combat.enemies[0],'poison'),7);}
});
test('living poisoned enemies enable the guard; dead poisoned enemies do not',()=>{
 for(const hp of [0,1]){let s=fight();const other={...structuredClone(s.run.combat.enemies[0]),uid:'other',hp};addStatus(other,'poison',1);s.run.combat.enemies.push(other);s=play(s,'softBoneSmoke');assert.equal(s.run.combat.block,hp?9:0);}
});
test('an unmet smoke prerequisite does not spend inverse-scale first-block bonus',()=>{
 let s=fight();s.run.relics=['inverseScaleArmor'];s=play(s,'softBoneSmoke');assert.equal(s.run.combat.block,0);s=play(s,'guard');assert.equal(s.run.combat.block,9);
});
test('other difficulties keep their existing card definitions',()=>{
 for(const mode of ['beginner','trueMartial']){const s=fight(mode),d=cardDefinitionForRun(s.run,cards.softBoneSmoke);assert(!d.effects.some(e=>e.requiresPoisonedEnemy));const siphon=cardDefinitionForRun(s.run,cards.bloodRecycle);assert(!siphon.effects.some(e=>e.siphonConsumeRatio));}
});
test('quarter siphon rounds each supplier up and pays even at full health or through stasis',()=>{
 for(const hp of [100,1000]){const s=fight();s.run.hp=hp;const first=s.run.combat.enemies[0],second={...structuredClone(first),uid:'other'};s.run.combat.enemies.push(second);addStatus(first,'bleed',9);addStatus(second,'bleed',3);addStatus(first,'stasis',2);applyEffect(s,{type:'bleedSiphon',target:'allEnemies',ratio:2,siphonConsumeRatio:.25},first.uid);assert.equal(statusStacks(first,'bleed'),6);assert.equal(statusStacks(second,'bleed'),2);assert.equal(statusStacks(first,'stasis'),2);assert.equal(s.run.hp,Math.min(1000,hp+6));}
});
test('public projection matches actual guard sequencing before and after setup',()=>{
 for(const poison of [0,1]){const s=fight();if(poison)addStatus(s.run.combat.enemies[0],'poison',poison);const c=makeCard(s.run,'softBoneSmoke');s.run.deck.push(c);s.run.combat.hand=[c];const target=s.run.combat.enemies[0].uid,v=projectVisibleState(s,target),p=createSurvivalPolicy({difficulty:'regular',profile:'poison',mature:false,rulesVersion:'four-difficulty-c8p5'});p.beginView(v);const predicted=p.projectSurvivalPlay(v,v.hand[0],v.enemies[0]);const actual=projectVisibleState(executeGameCommand(s,{type:'playCard',cardUid:c.uid,targetUid:target}).state,target);assert(predicted);assert.equal(predicted.block,actual.block);assert.equal(predicted.enemies[0].statusMap.poison,actual.enemies[0].statusMap.poison);assert.deepEqual(predicted.energy,actual.energy);}
});

test('enhanced tribulation spends twelve marks, retains surplus and describes the same threshold',()=>{
 const s=fight('trueMartial'),e=s.run.combat.enemies[0];s.run.relics=['nineSkyTribulation'];
 applyEffect(s,{type:'thunderMark',target:'enemy',stacks:11},e.uid);assert.equal(e.hp,10000);
 applyEffect(s,{type:'thunderMark',target:'enemy',stacks:14},e.uid);assert.equal(e.hp,9760);assert.equal(statusStacks(e,'thunderMark'),1);
 assert.match(statusPresentation({id:'thunderMark',stacks:1},s.run,e.uid).explanation,/每满 12 层/);
 assert.match(relicTextForRun(s.run,'nineSkyTribulation'),/每12层/);
 assert.match(cardDefinitionForRun(s.run,cards.thunderBurst).text,/叠至 12 层/);
});

test('C8P4 keeps its rule routing, card contracts and eight-mark enhanced tribulation',()=>{
 for(const mode of ['beginner','regular','hard','trueMartial']){
  const s=fight(mode);s.run.rulesVersion='four-difficulty-c8p4';const old=s.run,next={...old,rulesVersion:'four-difficulty-c8p5'};
  assert(SUPPORTED_RULES_VERSIONS.includes(old.rulesVersion));assert(usesC6CardCycle(old));assert(usesC8P4Rules(old));assert.equal(usesC7Rhythm(old),mode==='trueMartial');assert.deepEqual(tuningForRun(next),tuningForRun(old));
  assert(!cardDefinitionForRun(old,cards.softBoneSmoke).effects.some(e=>e.requiresPoisonedEnemy));
  assert(!cardDefinitionForRun(old,cards.bloodRecycle).effects.some(e=>e.siphonConsumeRatio));
  if(mode==='trueMartial'){
   const e=old.combat.enemies[0];old.relics=['nineSkyTribulation'];applyEffect(s,{type:'thunderMark',target:'enemy',stacks:8},e.uid);assert.equal(e.hp,9880);assert.equal(statusStacks(e,'thunderMark'),0);
   assert(!cardDefinitionForRun(old,cards.guForbiddenDetonation).effects.some(e=>e.consumeRatio===.5));
   assert.doesNotMatch(relicTextForRun(old,'nineSkyTribulation'),/每12层/);
  }
 }
});

test('unenhanced tribulation keeps its eight-mark sixty-damage exchange',()=>{
 const s=fight('trueMartial'),e=s.run.combat.enemies[0];applyEffect(s,{type:'thunderMark',target:'enemy',stacks:8},e.uid);assert.equal(e.hp,9940);assert.equal(statusStacks(e,'thunderMark'),0);
});

test('fusion bursts pay half of each target poison pool through stasis',()=>{
 const s=fight('trueMartial');s.run.relics=['venomScripture'];
 for(const id of ['poisonBurst','guForbiddenArray','guForbiddenDetonation','guForbiddenSovereign','rottenBloodGuPrison'])assert(cardDefinitionForRun(s.run,cards[id]).effects.filter(e=>e.type==='poisonBurst').every(e=>e.consumeRatio===.5),id);
 const a=s.run.combat.enemies[0],b={...structuredClone(a),uid:'other'};s.run.combat.enemies.push(b);addStatus(a,'poison',9);addStatus(b,'poison',4);addStatus(a,'stasis',2);
 applyEffect(s,{type:'poisonBurst',target:'allEnemies',consumeRatio:.5},a.uid);assert.equal(a.hp,9982);assert.equal(b.hp,9992);assert.equal(statusStacks(a,'poison'),4);assert.equal(statusStacks(b,'poison'),2);assert.equal(statusStacks(a,'stasis'),2);
});

test('public twelve-mark and fusion-cost projections agree with actual HP, guard and remaining layers',()=>{
 for(const [id,mark,poison]of [['thunderBurst',7,0],['thunderBurst',5,0],['guForbiddenDetonation',0,19]]){
  const s=fight('trueMartial'),e=s.run.combat.enemies[0];s.run.relics=poison?['venomScripture']:['nineSkyTribulation'];if(mark)addStatus(e,'thunderMark',mark);if(poison)addStatus(e,'poison',poison);
  const c=makeCard(s.run,id);s.run.deck.push(c);s.run.combat.hand=[c];const p=createSurvivalPolicy({c8:true,difficulty:'trueMartial',profile:poison?'poison':'spell',mature:false,rulesVersion:'four-difficulty-c8p5'});p.memory.relicIds=[...s.run.relics];p.memory.relicNames=poison?['万毒真经']:['九天雷劫'];
  const v=projectVisibleState(s,e.uid);p.beginView(v);const predicted=p.projectSurvivalPlay(v,v.hand[0],v.enemies[0]),out=executeGameCommand(s,{type:'playCard',cardUid:c.uid,targetUid:e.uid}),actual=projectVisibleState(out.state,e.uid);assert(out.accepted);assert(predicted);assert.deepEqual(predicted.enemies[0].hp,actual.enemies[0].hp,id);assert.equal(predicted.block,actual.block,id);for(const k of ['poison','thunderMark'])assert.equal(predicted.enemies[0].statusMap[k]??0,actual.enemies[0].statusMap[k]??0,id);
 }
});

test('boss cadence changes only a repeated next block; current guard and offensive statuses resolve normally',()=>{
 let changed=0,preservedStatus=0;
 for(let seed=1;seed<=48;seed++){
  const s=fight('trueMartial',25,seed),e=s.run.combat.enemies[0];e.intent={type:'block',value:7};const old=structuredClone(s);old.run.rulesVersion='four-difficulty-c8p4';
  assert(bossBlockCadenceApplies(s.run,e));endTurn(old);endTurn(s);assert.equal(s.run.hp,1000);assert.equal(s.run.combat.turn,2);assert(e.block>0);assert.equal(e.block,old.run.combat.enemies[0].block);assert.notEqual(e.intent.type,'block');
  const original=old.run.combat.enemies[0].intent;if(original.type==='block'){changed++;assert.equal(e.intent.type,'attack');addStatus(e,'bind',1);endTurn(s);assert.equal(s.run.hp,1000);assert.equal(e.controlSkipStreak,1);}
  else{assert.deepEqual(e.intent,original);if(original.type==='status')preservedStatus++;}
 }
 assert(changed>0);assert(preservedStatus>0);
 const ordinary=fight('regular',18);assert(!bossBlockCadenceApplies(ordinary.run,ordinary.run.combat.enemies[0]));
});
