import test from 'node:test';
import assert from 'node:assert/strict';
import {cardContractSetup} from './fixtures/card-contract-setup.mjs';
import {endTurn,startPlayerTurn} from '../src/core/combat.js';
import {applyIncomingDamage,tickDamageStatus} from '../src/core/effects.js';
import {playerCombatant} from '../src/core/player-combatant.js';
import {addStatus,statusStacks} from '../src/core/status.js';
import {statusPresentation,combatStatusItems,describeStatus} from '../src/ui/statusPresentation.js';
import {statusInfo} from '../src/core/data.js';

function fixture(){
 const {state}=cardContractSetup('guard',false,false),run=state.run;
 run.floor=2;run.metaSnapshot={talents:{},mythMastery:{}};run.combat.flags={};
 run.combat.enemies=run.combat.enemies.slice(0,1);
 const enemy=run.combat.enemies[0];enemy.intent={type:'block',value:0,text:'蓄势'};
 return {state,run,enemy};
}

test('all 18 active status types have separate readable strength, timing and explanation',()=>{
 assert.equal(Object.keys(statusInfo).length,18);
 for(const id of Object.keys(statusInfo))for(const owner of ['player','enemy']){
  const p=statusPresentation({id,stacks:2},null,owner);
  assert.equal(p.amount,'2 层');assert.ok(p.timing.length>3&&p.explanation.length>20);assert.notEqual(p.summary,'特殊状态');
 }
 const unknown=statusPresentation({id:'older-save-special',stacks:123});
 assert.equal(unknown.label,'older-save-special');assert.equal(unknown.amount,'123 层');
});

test('break recovery is visible without inventing a persistent status or changing the state',()=>{
 const {run,enemy}=fixture();enemy.controlBreak={active:true,remainingActions:2};const before=structuredClone(run);
 const items=combatStatusItems(enemy.statuses,run,enemy.uid);assert.equal(items[0].id,'controlRecovery');
 const p=statusPresentation(items[0],run);assert.equal(p.amount,'2 次行动');assert.match(p.timing,/正常行动 2 次/);assert.deepEqual(run,before);
 delete enemy.controlBreak.remainingActions;const old=statusPresentation(combatStatusItems(enemy.statuses,run,enemy.uid)[0],run);assert.equal(old.amount,'本场战斗');
 enemy.controlBreak.active=false;assert.ok(!combatStatusItems(enemy.statuses,run,enemy.uid).some(s=>s.id==='controlRecovery'));
 assert.match(describeStatus({id:'poison',stacks:2},run).lines.at(-1),/灵气、战意、荆棘/);
});

test('C2 shows the remaining control actions before a boss breaks free',()=>{
 const {run,enemy}=fixture();run.trueMartial=true;run.difficulty='trueMartial';run.rulesVersion='four-difficulty-c2';run.floor=5;
 enemy.controlSkipStreak=1;enemy.statuses=[{id:'bind',stacks:2}];const before=structuredClone(run);
 const items=combatStatusItems(enemy.statuses,run,enemy.uid),p=statusPresentation(items[0],run);
 assert.equal(items[0].id,'controlTolerance');assert.equal(p.amount,'1 次行动');assert.match(p.summary,/上限 2 次/);assert.deepEqual(run,before);
});

test('ward prevents an enemy attack but not the preceding poison tick',()=>{
 const {state,run}=fixture();run.statuses=[{id:'ward',stacks:5},{id:'poison',stacks:4}];
 tickDamageStatus(state,playerCombatant(run),'poison');assert.equal(run.hp,46);assert.equal(statusStacks(run,'ward'),5);
 applyIncomingDamage(state,10);assert.equal(run.hp,41);assert.equal(statusStacks(run,'ward'),0);
 assert.match(statusPresentation({id:'ward',stacks:5},run,'player').explanation,/不抵消.*毒瘴/);
});

test('block lock retains block against attacks while poison and turn decay still spend it',()=>{
 const {state,run}=fixture();run.combat.block=10;run.statuses=[{id:'blockShield',stacks:2},{id:'poison',stacks:3}];
 applyIncomingDamage(state,8);assert.equal(run.combat.block,10);assert.equal(run.hp,50);
 tickDamageStatus(state,playerCombatant(run),'poison');assert.equal(run.combat.block,7);
 run.statuses=run.statuses.filter(s=>s.id!=='poison');startPlayerTurn(state);assert.equal(run.combat.block,6);
 assert.match(statusPresentation({id:'blockShield',stacks:2},run,'player').explanation,/持续伤害.*格挡衰减/);
});

test('spikes reflect once at next turn start using block remaining after incoming damage and decay',()=>{
 const {state,run,enemy}=fixture();run.combat.block=8;run.statuses=[{id:'spikes',stacks:2}];
 applyIncomingDamage(state,2);assert.equal(enemy.hp,1000);assert.equal(run.combat.block,6);
 startPlayerTurn(state);assert.equal(run.combat.block,5);assert.equal(enemy.hp,995);
 assert.match(statusPresentation({id:'spikes',stacks:2},run,'player').timing,/回合开始/);
});

test('new temporary layers survive their first natural decay and older layers decay on the next round',()=>{
 const {state,run,enemy}=fixture();addStatus(run,'spirit',2);
 endTurn(state);assert.equal(statusStacks(run,'spirit'),2);
 enemy.intent={type:'block',value:0,text:'蓄势'};endTurn(state);assert.equal(statusStacks(run,'spirit'),1);
 assert.match(statusPresentation({id:'spirit',stacks:2},run,'player').explanation,/首次不自然衰减/);
});

test('three old chaos layers consume both an action charge and a natural decay layer in one round',()=>{
 const {state,run,enemy}=fixture();enemy.statuses=[{id:'chaos',stacks:3}];endTurn(state);
 assert.equal(statusStacks(enemy,'chaos'),1);
 assert.match(statusPresentation({id:'chaos',stacks:3},run).explanation,/不等于 3 个完整回合/);
});

test('bind allows the block intent and consumes one charge',()=>{
 const {state,run,enemy}=fixture();enemy.statuses=[{id:'bind',stacks:2}];enemy.intent={type:'block',value:7,text:'护身'};
 endTurn(state);assert.equal(enemy.block,7);assert.equal(statusStacks(enemy,'bind'),1);
 assert.match(statusPresentation({id:'bind',stacks:2},run).explanation,/格挡意图仍会执行/);
});

test('stasis alone does not prevent an enemy attack',()=>{
 const {state,run,enemy}=fixture();enemy.statuses=[{id:'stasis',stacks:2}];enemy.intent={type:'attack',value:10,text:'攻击'};
 endTurn(state);assert.equal(run.hp,40);
 assert.match(statusPresentation({id:'stasis',stacks:2},run).explanation,/不会让敌人跳过行动/);
});

test('lethal bleed resolves before an enemy action, while lethal poison resolves after it',()=>{
 // Thirty poison layers also reduce the attack from 10 to 5 before the tick.
 for(const [id,hp] of [['bleed',50],['poison',45]]){
  const {state,run,enemy}=fixture();enemy.hp=20;enemy.statuses=[{id,stacks:30}];enemy.intent={type:'attack',value:10,text:'攻击'};
  endTurn(state);assert.equal(run.hp,hp,id);
  assert.match(statusPresentation({id,stacks:30},run).timing,id==='bleed'?/敌方行动前/:/敌方行动结束后/);
 }
});

test('clear-mind marker does not grant automatic immunity to existing chaos',()=>{
 const {state,run,enemy}=fixture();enemy.statuses=[{id:'clearMind',stacks:1},{id:'chaos',stacks:1}];enemy.intent={type:'attack',value:10,text:'攻击'};
 endTurn(state);assert.equal(run.hp,50);
 assert.match(statusPresentation({id:'clearMind',stacks:1},run).timing,/不自动提供免控/);
});

test('poison details describe only the inspected owner',()=>{
  const own=statusPresentation({id:'poison',stacks:7},null,'player');
  const foe=statusPresentation({id:'poison',stacks:7},null,'enemy');
  assert.match(own.explanation,/你的回合开始时/);
  assert.doesNotMatch(own.explanation,/敌人当前攻击虚弱/);
  assert.match(foe.explanation,/敌人当前攻击虚弱 3 点/);
});

test('player bleed copy matches incoming attack and own-turn settlement',()=>{
  const {state,run}=fixture();run.combat.block=0;run.statuses=[{id:'bleed',stacks:4}];
  applyIncomingDamage(state,10);
  assert.equal(run.hp,40);assert.equal(statusStacks(run,'bleed'),4);
  tickDamageStatus(state,playerCombatant(run),'bleed');
  assert.equal(run.hp,36);assert.equal(statusStacks(run,'bleed'),3);
  const own=statusPresentation({id:'bleed',stacks:4},run,'player');
  assert.equal(own.summary,'持续伤害');assert.equal(own.timing,'你的回合开始时结算');
  assert.match(own.explanation,/敌方攻击不会额外引爆/);
  const enemy=statusPresentation({id:'bleed',stacks:4},run,'enemy');
  assert.match(enemy.summary,/受击追伤/);assert.match(enemy.timing,/受击时/);
});
