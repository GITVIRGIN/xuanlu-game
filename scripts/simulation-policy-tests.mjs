import test from 'node:test';
import assert from 'node:assert/strict';
import { cards } from '../src/core/data.js';
import { cardDefinitionForRun } from '../src/core/card-definition.js';
import { announcedIncomingDamage,simulationCard,previewCardImpact,findLethalAction,completeCombatTarget,ACTION_CONTROL_STATUSES } from '../src/core/combat-analysis.js';
import { executeGameCommand } from '../src/core/reducer.js';
import { cardContractSetup } from './fixtures/card-contract-setup.mjs';
import { runOne, decideNextAction } from './sim-ai.mjs';
import {simulatePlayerPath} from './player-paths.mjs';
import {readFile} from 'node:fs/promises';

test('announced damage reads actual intent, poison reduction and player curse; ignores dead and non-attack enemies',()=>{
  const {state:s}=cardContractSetup('strike',false,false),r=s.run;
  r.floor=1;r.statuses=[{id:'curse',stacks:3}];
  r.combat.enemies[0].intent={type:'attack',value:10};r.combat.enemies[0].statuses=[{id:'poison',stacks:8}];
  r.combat.enemies[1].intent={type:'block',value:100};
  assert.equal(announcedIncomingDamage(r),9);
  r.combat.enemies[0].hp=0;assert.equal(announcedIncomingDamage(r),0);
});
test('lethal search returns the actual second target and cannot invent a 15-damage strike',()=>{
  const {state:s}=cardContractSetup('strike',false,false),[first,second]=s.run.combat.enemies;
  first.hp=100;second.hp=7;
  const before=structuredClone(s),action=findLethalAction(s);
  assert.equal(action.targetUid,second.uid);assert.deepEqual(s,before);
  assert.equal(executeGameCommand(s,action).state.run.combat.enemies[1].hp,0);
  second.hp=12;assert.equal(findLethalAction(s),null);
});
test('true-martial lethal preview uses real 10 true damage through block and never consumes RNG',()=>{
  const {state:s}=cardContractSetup('strike',true,false);s.run.relics=['poJunLing'];
  const target=s.run.combat.enemies[1];target.hp=10;target.block=100;
  const before=structuredClone(s),a=findLethalAction(s),p=previewCardImpact(s,a.cardUid,a.targetUid);
  assert.equal(a.targetUid,target.uid);assert.equal(p.kills,1);assert.deepEqual(s,before);
});
test('normal and true-martial simulations use the same 132 mode definitions and mastery cost as execution/UI',()=>{
  const {state:s}=cardContractSetup('guard',true,false);
  for(const trueMartial of [false,true])for(const card of Object.values(cards)){
    s.run.trueMartial=trueMartial;
    assert.deepEqual(simulationCard(s.run,card).effects,cardDefinitionForRun(s.run,card).effects);
  }
  s.run.trueMartial=false;s.run.mythMastery={'洪荒':5};s.run.combat.flags.honghuangFirstFreeUsed=false;
  assert.equal(simulationCard(s.run,cards.immovableVajra).cost,0);
});
test('stasis preserves consumable debuffs and is not classified as skipping an enemy action',()=>{
  assert.deepEqual(ACTION_CONTROL_STATUSES,['chaos','bind','stun']);
});

test('control policy does not treat stasis stacks as protection from an enemy action',()=>{
  const {state:s}=cardContractSetup('stasisCharm',true,false);
  const r=s.run;
  r.combat.enemies.forEach(e=>{e.statuses=[{id:'stasis',stacks:6}];});
  r.combat.hand.push({uid:'plain-attack',cardId:'strike'});
  const action=decideNextAction(s,'control','styleAware',1);
  assert.equal(action.cardUid,'contract-card');
  const result=executeGameCommand(s,action);
  assert.equal(result.accepted,true);
  assert.ok(result.state.run.combat.enemies.some(e=>e.statuses.some(st=>st.id==='bind'&&st.stacks>0)));
});

test('control policy distinguishes a stasis-only amplifier from an action-stopping card',()=>{
  const {state:s}=cardContractSetup('bloodMonument',true,false);
  s.run.combat.hand.push({uid:'real-control',cardId:'stasisCharm'});
  const action=decideNextAction(s,'control','styleAware',1);
  assert.equal(action.cardUid,'real-control');
});
test('calibrated policies produce legal explicit single-enemy targets through real run paths',()=>{
  let checked=0;
  for(const mode of ['regular','trueMartial'])for(const strategy of ['basic','styleAware']){
    const outcome=runOne(2026052700,'spell',mode==='trueMartial',strategy,mode,{onStep({before,action,card}){
      if(action.type!=='playCard')return;
      assert.equal(executeGameCommand(before,action).accepted,true);
      if(cardDefinitionForRun(before.run,card).effects.some(e=>e.target==='enemy')){
        assert.ok(before.run.combat.enemies.some(e=>e.uid===action.targetUid&&e.hp>0));checked++;
      }
    }});
    assert.equal(outcome.timedOut,false);
  }
  assert.ok(checked>30);
});

test('historical policies stop recycling unchanged draw states without knowing hidden draws',()=>{
 for(const strategy of ['basic','styleAware']){
  const {state:s}=cardContractSetup('shanHaiCall',false,false),r=s.run,c=r.combat;
  r.hp=100;r.maxHp=100;r.energy=4;r.maxEnergy=4;r.handLimit=10;r.statuses=[];
  c.enemies=c.enemies.slice(0,1);c.enemies[0].hp=20;c.enemies[0].maxHp=20;c.enemies[0].block=0;c.block=100;
  c.hand.push({uid:'attack',cardId:'strike'});r.deck=[...c.hand];c.drawPile=[];c.discardPile=[];
  const first=decideNextAction(s,'physical',strategy,1);assert.equal(first.cardUid,'contract-card');
  const next=executeGameCommand(s,first).state,expected=decideNextAction(structuredClone(next),'physical',strategy,2);
  assert.equal(expected.cardUid,'attack');
  for(const seed of [1,321,4294967295]){const other=structuredClone(next);other.run.seed=seed;other.run.combat.drawPile.reverse();assert.deepEqual(decideNextAction(other,'physical',strategy,2),expected);}
 }
});

test('natural draw and discard-recovery regressions advance with both historical policies',async()=>{
 const initialState=JSON.parse(await readFile(new URL('./fixtures/earned-mature.json',import.meta.url),'utf8'));
 for(const strategy of ['basic','styleAware'])for(const [seed,profile,floor] of [[1381372804,'physical',2],[205334022,'physical',2],[2027997651,'spell',9]]){
  let permanentStepCap=0;
  const r=simulatePlayerPath({initialState,seed,mode:'beginner',profile,strategy,route:'main',rulesVersion:'four-difficulty-c3',compactLogs:true,onStep:({action})=>{if(action.simReason==='singleTurnCombatLoop')permanentStepCap++;}});
  assert.equal(r.timedOut,false);assert.deepEqual(r.stats.rejected,[]);assert.ok(r.floor>floor,`${strategy}/${seed} remains stuck at floor${r.floor}`);assert.equal(permanentStepCap,0);
 }
});

test('multi-turn stall fallback uses visible damaging cards and natural stalled paths terminate',async()=>{
 const earned=JSON.parse(await readFile(new URL('./fixtures/earned-mature.json',import.meta.url),'utf8'));
 const {createInitialState}=await import('../src/core/state.js');
 for(const [initialState,seed,profile,strategy,route] of [[createInitialState(),191242525,'control','basic','balanced'],[createInitialState(),2091669996,'control','basic','main'],[createInitialState(),2675953892,'control','styleAware','balanced'],[earned,1381372804,'bleed','basic','balanced']]){
  let fallback=0;
  const r=simulatePlayerPath({initialState,seed,mode:'beginner',profile,strategy,route,rulesVersion:'four-difficulty-c3',compactLogs:true,onStep:({action})=>{if(action.simReason==='visibleStallProgress')fallback++;}});
  assert.equal(r.timedOut,false,`${strategy}/${seed} still stalls`);assert.deepEqual(r.stats.rejected,[]);assert.ok(fallback>0);
 }
});

test('stalled full-hand replacement is legal, once-per-turn, and independent of hidden draw identities',()=>{
 for(const strategy of ['basic','styleAware']){
  const {state:s}=cardContractSetup('guard',false,false),r=s.run,c=r.combat;
  r.energy=0;r.handLimit=3;c.hand=[{uid:'g1',cardId:'guard'},{uid:'g2',cardId:'guard'},{uid:'s1',cardId:'stasisCharm'}];
  c.drawPile=[{uid:'hidden1',cardId:'strike'},{uid:'hidden2',cardId:'heavySlash'}];c.discardPile=[];
  c.flags.discardedThisTurn=false;c._rcs={turn:c.turn,noDmgTurns:5,cardsPlayed:0,sigs:[],ctrlCards:0};
  const a=decideNextAction(structuredClone(s),'control',strategy,1);
  assert.equal(a.type,'discardHandCard');assert.equal(a.simReason,'visibleStallReplacement');
  const hidden=structuredClone(s);hidden.run.seed=4321;hidden.run.combat.drawPile.reverse();
  assert.deepEqual(decideNextAction(hidden,'control',strategy,1),a);
  const result=executeGameCommand(s,a);assert.ok(result.accepted);assert.equal(result.state.run.combat.flags.discardedThisTurn,true);
  const used=structuredClone(s);used.run.combat.flags.discardedThisTurn=true;
  assert.notEqual(decideNextAction(used,'control',strategy,1).type,'discardHandCard');
 }
});

test('two retained-hand acceptance failures terminate through legal replacement without rule changes',async()=>{
 const first=JSON.parse(await readFile(new URL('./fixtures/earned-first-unlock.json',import.meta.url),'utf8'));
 const {createInitialState}=await import('../src/core/state.js');
 for(const [initialState,seed,strategy,route] of [[first,751279605,'basic','balanced'],[createInitialState(),3358345144,'styleAware','main']]){
  let replacements=0;
  const r=simulatePlayerPath({initialState,seed,mode:'beginner',profile:'control',strategy,route,rulesVersion:'four-difficulty-c4',compactLogs:true,onStep:({action})=>{if(action.simReason==='visibleStallReplacement')replacements++;}});
  assert.equal(r.timedOut,false,`${seed} remains stalled`);assert.deepEqual(r.stats.rejected,[]);assert.ok(replacements>0);assert.equal(r.state.phase,'gameOver');
 }
});
