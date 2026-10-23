import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startRun,makeCard} from '../src/core/state.js';
import {startCombat,startPlayerTurn} from '../src/core/combat.js';
import {drawCards} from '../src/core/card-piles.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {exchangeableUnretained,canExchangeCard} from '../src/core/hand-rhythm.js';
import {C8_RULES_VERSION,C8P1_RULES_VERSION} from '../src/core/difficulties.js';
import {applySpikeBurst,forceControlBreak} from '../src/core/effects.js';
import {addStatus,statusStacks} from '../src/core/status.js';
import {endTurn} from '../src/core/combat.js';
import {encodeSave,decodeSave} from '../src/core/save-codec.js';
const initial=JSON.parse(await readFile(new URL('./fixtures/user-20261010-true-martial.json',import.meta.url),'utf8')).initialState;
function state(version=C8P1_RULES_VERSION){const s=startRun(initial,{seed:91,trueMartialStyle:'physical',rulesVersion:version});s.run.deck=Array.from({length:30},()=>makeCard(s.run,'strike'));startCombat(s);return s;}
test('batch exchange cannot chain through an entire deck in the current rules',()=>{for(const version of [C8_RULES_VERSION,C8P1_RULES_VERSION]){let s=state(version);const seen=new Set(s.run.combat.hand.map(c=>c.uid)),opening=seen.size;while(exchangeableUnretained(s.run).length){s=executeGameCommand(s,{type:'exchangeUnretained'}).state;for(const c of s.run.combat.hand)seen.add(c.uid);}assert.equal(seen.size,version===C8_RULES_VERSION?30:opening*2);assert.equal(s.run.energy,3);assert.equal(s.run.combat.turn,1);}});
test('replacement lock persists through save/load and still permits play',()=>{let s=state();const before=new Set(s.run.combat.hand.map(c=>c.uid));s=executeGameCommand(s,{type:'discardHandCard',cardUid:s.run.combat.hand[0].uid}).state;const fresh=s.run.combat.hand.find(c=>!before.has(c.uid)).uid;s=decodeSave(encodeSave(s));assert.equal(canExchangeCard(s.run,fresh).code,'exchangeReplacementLocked');const rejected=executeGameCommand(s,{type:'discardHandCard',cardUid:fresh});assert.equal(rejected.accepted,false);const played=executeGameCommand(s,{type:'playCard',cardUid:fresh,targetUid:s.run.combat.enemies[0].uid});assert.equal(played.accepted,true);});
test('ordinary draws stay exchangeable and the next turn restores replacement eligibility',()=>{let s=state();s=executeGameCommand(s,{type:'exchangeUnretained'}).state;const locked=s.run.combat.hand[0].uid,before=new Set(s.run.combat.hand.map(c=>c.uid));drawCards(s,1);const ordinary=s.run.combat.hand.find(c=>!before.has(c.uid));assert.equal(canExchangeCard(s.run,ordinary.uid).ok,true);s.run.combat.turn++;startPlayerTurn(s);assert.equal(canExchangeCard(s.run,locked).ok,true);assert.deepEqual(s.run.combat.flags.exchangeReplacementUids,[]);});
test('new arrivals stay in front after reload and animation capture cannot alter gameplay or order',()=>{
 const s=state(),before=s.run.combat.hand.map(c=>c.uid),action={type:'discardHandCard',cardUid:before[2]};
 const silent=executeGameCommand(s,action),animated=executeGameCommand(s,action,{captureImpacts:true});assert.deepEqual(silent.state,animated.state);
 const c=silent.state.run.combat,newUid=c.hand.find(x=>!before.includes(x.uid)).uid;
 assert.deepEqual(c.flags.handDisplayOrder,[newUid,...before.filter(x=>x!==before[2])]);
 assert.deepEqual(decodeSave(encodeSave(silent.state)).run.combat.flags.handDisplayOrder,c.flags.handDisplayOrder);
});
test('spike costs distinguish passive reflection from a paid group burst and preserve C8',()=>{
 for(const version of [C8_RULES_VERSION,C8P1_RULES_VERSION]){const s=state(version);s.run.combat.block=100;s.run.statuses=[];s.run.relics=[];for(const e of s.run.combat.enemies)e.hp=e.maxHp=10000;addStatus(s.run,'spikes',8);
  applySpikeBurst(s,s.run.combat.enemies);assert.equal(statusStacks(s.run,'spikes'),version===C8P1_RULES_VERSION?6:8);
  const before=statusStacks(s.run,'spikes');startPlayerTurn(s);assert.equal(statusStacks(s.run,'spikes'),before-(version===C8P1_RULES_VERSION?1:0));
 }
});
test('poison guard requires actual layer expenditure and is shared across targets and reloads',()=>{
 for(const poison of [10,11]){let s=state();s.run.relics=['venomScripture'];s.run.mythMastery={};s.run.statuses=[];s.run.energy=30;s.run.combat.block=0;for(const e of s.run.combat.enemies){e.hp=e.maxHp=10000;e.statuses=[];addStatus(e,'poison',poison);addStatus(e,'stasis',5);}
  const cards=[makeCard(s.run,'poisonBurst'),makeCard(s.run,'poisonBurst')];s.run.deck.push(...cards);s.run.combat.hand=cards;const e=s.run.combat.enemies[0];
  s=executeGameCommand(s,{type:'playCard',cardUid:cards[0].uid,targetUid:e.uid}).state;assert.equal(s.run.combat.block,poison===11?6:0);assert.equal(statusStacks(s.run.combat.enemies[0],'poison'),Math.floor(poison/2));
  s=decodeSave(encodeSave(s));addStatus(s.run.combat.enemies[0],'poison',11);s=executeGameCommand(s,{type:'playCard',cardUid:cards[1].uid,targetUid:e.uid}).state;assert.equal(s.run.combat.block,6);
 }
});
test('control immunity is a finite four-action recovery in C8P1 ordinary modes',()=>{
 for(const difficulty of ['regular','hard']){const s=startRun(initial,{seed:91,difficulty,rulesVersion:C8P1_RULES_VERSION});startCombat(s);s.run.hp=s.run.maxHp=10000;s.run.statuses=[];s.run.combat.enemies=s.run.combat.enemies.slice(0,1);const e=s.run.combat.enemies[0];e.hp=e.maxHp=100000;e.statuses=[];forceControlBreak(s,e);assert.equal(e.controlBreak.remainingActions,4);
  for(let i=3;i>=0;i--){e.intent={type:'block',value:0};endTurn(s);assert.equal(e.controlBreak.remainingActions,i);assert.equal(e.controlBreak.active,i>0);}
 }
});
