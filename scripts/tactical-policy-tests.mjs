import test from 'node:test';
import assert from 'node:assert/strict';
import {cardContractSetup} from './fixtures/card-contract-setup.mjs';
import {decideTacticalAction} from './tactical-policy.mjs';
import {executeGameCommand} from '../src/core/reducer.js';
import {validateAction} from '../src/core/game-commands.js';
import {simulatePlayerPath} from './player-paths.mjs';
import {createInitialState} from '../src/core/state.js';
import {readFile} from 'node:fs/promises';
const fixtures=['bloodOath','bloodDemonLoop','thunderPool','attractThunder','boneMeltMiasma','reflectArt','doomSutra'];
test('visible tactical decisions do not depend on unknown draw order or RNG seed',()=>{
 for(const id of fixtures){
  const {state}=cardContractSetup(id,false,true);state.run.hp=15;state.run.maxHp=72;state.run.energy=3;
  state.run.combat.hand.push({uid:'known-guard',cardId:'guard'},{uid:'known-setup',cardId:'flameTalisman'});
  state.run.deck.push(...state.run.combat.hand.slice(1));state.run.combat.drawPile=[{uid:'hidden1',cardId:'strike'},{uid:'hidden2',cardId:'guKing'},{uid:'hidden3',cardId:'bloodRecycle'}];
  const untouched=structuredClone(state),expected=decideTacticalAction(state,'bleed',{});assert.deepEqual(state,untouched);assert.equal(validateAction(state,expected).ok,true);
  for(const seed of [1,234567,4294967295]){
   const other=structuredClone(state);other.run.seed=seed;other.run.combat.drawPile.reverse();
   assert.deepEqual(decideTacticalAction(other,'bleed',{}),expected,id);
  }
 }
});
test('blood healing is valued at low HP, while lethal self-cost remains rejected by the policy',()=>{
 const {state:s}=cardContractSetup('bloodOath',false,false);s.run.hp=8;s.run.combat.enemies[0].statuses=[{id:'bleed',stacks:14}];
 const a=decideTacticalAction(s,'bleed',{});assert.equal(a.type,'playCard');assert.ok(executeGameCommand(s,a).state.run.hp>s.run.hp);
 s.run.hp=3;const b=decideTacticalAction(s,'bleed',{});assert.notEqual(b.type,'playCard');
});
test('removing enemy block is progress even when the attack deals no immediate HP damage',()=>{
 const {state:s}=cardContractSetup('strike',false,false);s.run.combat.enemies=s.run.combat.enemies.slice(0,1);s.run.combat.enemies[0].block=40;
 s.run.combat.block=100;s.run.energy=3;s.run.maxEnergy=3;s.run.statuses=[];
 const action=decideTacticalAction(s,'physical',{});assert.equal(action.type,'playCard');
 const next=executeGameCommand(s,action).state;assert.equal(next.run.combat.enemies[0].hp,s.run.combat.enemies[0].hp);assert.ok(next.run.combat.enemies[0].block<40);
});
test('the exact floor-two block-stall seed terminates instead of exhausting5000 actions',()=>{
 const r=simulatePlayerPath({initialState:createInitialState(),seed:480948070,mode:'beginner',profile:'physical',strategy:'visibleTactical',route:'main',compactLogs:true,rulesVersion:'legacy-r91'});
 assert.equal(r.timedOut,false);assert.deepEqual(r.stats.rejected,[]);assert.ok(r.floor>2);
});
test('new strategy completes legal fresh and earned paths with round-trippable replay',async()=>{
 const earned=JSON.parse(await readFile(new URL('./fixtures/earned-first-unlock.json',import.meta.url),'utf8'));
 const {replayCommands}=await import('../src/core/replay.js');
 for(const [mode,profile,initialState] of [['beginner','bleed',createInitialState()],['regular','spell',createInitialState()],['trueMartial','shell',earned]]){
  const r=simulatePlayerPath({initialState,mode,profile,strategy:'visibleTactical',seed:32017,record:true});
  assert.equal(r.invalidStart,false);assert.equal(r.timedOut,false);assert.deepEqual(r.stats.rejected,[]);assert.deepEqual(replayCommands(r.journal),r.state);
 }
});

test('the natural self-redraw regression advances past floor two without spending the turn budget',async()=>{
 const initialState=JSON.parse(await readFile(new URL('./fixtures/earned-mature.json',import.meta.url),'utf8'));
 let budgetEnds=0;
 const r=simulatePlayerPath({initialState,seed:205334022,mode:'beginner',profile:'physical',strategy:'visibleTactical',route:'main',rulesVersion:'four-difficulty-c3',compactLogs:true,onStep:({action})=>{if(action.simReason==='boundedTurnBudget')budgetEnds++;}});
 assert.equal(r.timedOut,false);assert.deepEqual(r.stats.rejected,[]);assert.ok(r.floor>2);assert.equal(budgetEnds,0);
});

test('duplicate draw cards cannot crowd out attacks and productive card recycling remains usable',()=>{
 const {state:s}=cardContractSetup('shanHaiCall',false,false),run=s.run,c=run.combat;
 run.rulesVersion='four-difficulty-c3';run.difficulty='beginner';run.energy=4;run.maxEnergy=4;run.hp=100;run.maxHp=100;run.handLimit=10;
 c.enemies=c.enemies.slice(0,1);c.enemies[0].hp=20;c.enemies[0].maxHp=20;c.enemies[0].block=0;c.block=100;
 c.hand=Array.from({length:5},(_,i)=>({uid:`call-${i}`,cardId:'shanHaiCall'}));c.hand.push({uid:'strike-1',cardId:'strike'});run.deck=[...c.hand];c.drawPile=[];c.discardPile=[];
 const memory={};let state=s,strikes=0,ends=0;
 for(let i=0;i<12&&state.phase==='combat';i++){
  const action=decideTacticalAction(state,'physical',memory);
  if(action.type==='endTurn')ends++;
  if(action.type==='playCard'&&action.cardUid==='strike-1')strikes++;
  const r=executeGameCommand(state,action);assert.equal(r.accepted,true);state=r.state;
 }
 assert.notEqual(state.phase,'combat');assert.ok(state.run.hp>0);assert.ok(strikes>=2,'the same strike may be recycled after real progress');assert.equal(ends,0);
});

test('cycling an observed unchanged state falls back to a different legal action',()=>{
 const {state:s}=cardContractSetup('shanHaiCall',false,false),run=s.run,c=run.combat;
 run.energy=4;run.maxEnergy=4;run.handLimit=10;run.statuses=[];run.deck=[...c.hand];c.drawPile=[];c.discardPile=[];c.block=100;
 const memory={},first=decideTacticalAction(s,'physical',memory);
 assert.equal(first.type,'playCard');const r=executeGameCommand(s,first);assert.equal(r.accepted,true);
 assert.deepEqual(r.state.run.combat.hand,c.hand);assert.equal(r.state.run.energy,run.energy);
 const second=decideTacticalAction(r.state,'physical',memory);assert.notEqual(second.type,'playCard');assert.equal(validateAction(r.state,second).ok,true);
});
