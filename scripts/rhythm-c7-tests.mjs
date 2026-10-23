import test from 'node:test';import assert from 'node:assert/strict';import{readFile}from'node:fs/promises';
import {createInitialState,startRun,makeCard}from'../src/core/state.js';
import {executeGameCommand}from'../src/core/reducer.js';
import {replayCommands,stateFingerprint}from'../src/core/replay.js';
import {CURRENT_RULES_VERSION,C6P1_RULES_VERSION,C7P1_RULES_VERSION}from'../src/core/difficulties.js';
import {drawCards}from'../src/core/card-piles.js';
import {startCombat,endTurn,effectiveMaxEnergy}from'../src/core/combat.js';
import {finishCombatIfWon}from'../src/core/combat-settlement.js';
import {addStatus,statusStacks}from'../src/core/status.js';
import {previewRelicVitals}from'../src/core/relic-cost.js';
import {generateRewards}from'../src/core/rewards.js';
import {encodeSave,decodeSave}from'../src/core/save-codec.js';
import {nextHandOrder}from'../src/ui/handMotion.js';
import {previewCombatEntry}from'../src/ui/entryPreview.js';
import {cards}from'../src/core/data.js';
const journal=JSON.parse(await readFile(new URL('./fixtures/user-20261010-true-martial.json',import.meta.url),'utf8'));
function fixture(version=CURRENT_RULES_VERSION){
 let s=startRun(journal.initialState,{seed:3317,trueMartialStyle:'bleed',rulesVersion:version});
 s=executeGameCommand(s,{type:'chooseNode',nodeId:s.run.nodeChoices.find(n=>n.type==='main').id}).state;
 const r=s.run,c=r.combat;r.relics=[];r.statuses=[];r.hp=r.maxHp=1000;c.block=0;c.flags.trueMartialFormation=null;
 c.enemies.forEach(e=>{e.hp=e.maxHp=10000;e.block=0;e.statuses=[];e.intent={type:'block',value:0};});return s;
}
function command(s,a){const result=executeGameCommand(s,a,{captureImpacts:true});assert.ok(result.accepted,result.rejection);return result;}
test('the player journal still reproduces all 207 commands and the original death exactly',()=>{
 const s=replayCommands(journal);assert.equal(stateFingerprint(s),journal.entries.at(-1).after);assert.equal(s.run.hp,0);assert.equal(s.run.floor,12);
});
test('new true martial draws six despite mature 10-card capacity; other difficulty rhythm is preserved',()=>{
 const old=fixture(C6P1_RULES_VERSION),now=fixture();assert.equal(old.run.combat.hand.length,10);assert.equal(now.run.combat.hand.length,6);assert.equal(now.run.handLimit,10);
 for(const difficulty of ['beginner','regular','hard']){const a=startRun(journal.initialState,{seed:337,difficulty,rulesVersion:C6P1_RULES_VERSION}),b=startRun(journal.initialState,{seed:337,difficulty,rulesVersion:C7P1_RULES_VERSION});startCombat(a);startCombat(b);const x=structuredClone(a),y=structuredClone(b);delete x.run.rulesVersion;delete y.run.rulesVersion;assert.deepEqual(x,y);}
});
test('different physical copies can be exchanged in one turn, and redrawn exchanged UID remains locked after reload',()=>{
 let s=fixture();const r=s.run,c=r.combat;const a=makeCard(r,'guard'),b=makeCard(r,'guard'),x=makeCard(r,'strike'),y=makeCard(r,'strike'),z=makeCard(r,'strike');r.deck=[a,b,x,y,z];c.hand=[a,b];c.drawPile=[x,y,z];c.discardPile=[];
 s=command(s,{type:'discardHandCard',cardUid:a.uid}).state;s=command(s,{type:'discardHandCard',cardUid:b.uid}).state;
 assert.deepEqual(s.run.combat.flags.exchangedCardUids,[a.uid,b.uid]);
 const sc=s.run.combat;sc.hand=sc.hand.filter(i=>i.uid!==z.uid);sc.discardPile=sc.discardPile.filter(i=>i.uid!==a.uid);sc.drawPile.push(a);drawCards(s,1);
 s=decodeSave(encodeSave(s));const denied=executeGameCommand(s,{type:'discardHandCard',cardUid:a.uid});assert.equal(denied.accepted,false);assert.equal(denied.rejection,'cardAlreadyExchanged');
 endTurn(s);assert.deepEqual(s.run.combat.flags.exchangedCardUids,[]);
});
test('active exchange cannot wash a just-discarded card back when the draw pile is empty',()=>{
 const s=fixture(),c=s.run.combat;c.discardPile.push(...c.drawPile);c.drawPile=[];const uid=c.hand[0].uid,result=executeGameCommand(s,{type:'discardHandCard',cardUid:uid});
 assert.equal(result.accepted,false);assert.equal(result.rejection,'exchangeDrawPileEmpty');assert.deepEqual(result.state.run.combat.hand,c.hand);
});
test('batch exchange equals legal single exchanges, leaves retained cards and records every arrived UID',()=>{
 let s=fixture();const c=s.run.combat,keep=c.hand[0].uid; s=command(s,{type:'toggleRetainCard',cardUid:keep}).state;
 const result=command(s,{type:'exchangeUnretained'});assert.equal(result.state.run.combat.hand.length,6);assert.ok(result.state.run.combat.hand.some(i=>i.uid===keep));
 assert.equal(result.events.filter(e=>e.type==='handCardAdded').length,5);assert.equal(result.state.run.combat.flags.exchangedCardUids.length,5);
 assert.equal(result.state.run.combat.drawPile.length,0);assert.equal(executeGameCommand(result.state,{type:'exchangeUnretained'}).accepted,false);
});
test('at most two selected cards survive a turn; unspent energy banks only one and never stacks',()=>{
 let s=fixture();const [a,b,d]=s.run.combat.hand;
 s=command(s,{type:'toggleRetainCard',cardUid:a.uid}).state;s=command(s,{type:'toggleRetainCard',cardUid:b.uid}).state;
 assert.equal(executeGameCommand(s,{type:'toggleRetainCard',cardUid:d.uid}).accepted,false);
 s=command(s,{type:'endTurn'}).state;assert.equal(s.run.combat.hand.length,6);assert.ok(s.run.combat.hand.some(i=>i.uid===a.uid));assert.ok(s.run.combat.hand.some(i=>i.uid===b.uid));assert.equal(s.run.energy,4);assert.equal(effectiveMaxEnergy(s.run),4);
 s=command(s,{type:'endTurn'}).state;assert.equal(s.run.energy,4);s.run.energy=0;s=command(s,{type:'endTurn'}).state;assert.equal(s.run.energy,3);
});
test('true martial preserves persistent wounds between battles; only hand carry-over changes',()=>{
 for(const version of [C6P1_RULES_VERSION,CURRENT_RULES_VERSION]){const s=fixture(version);for(const id of ['bleed','burn','poison','curse'])addStatus(s.run,id,13);s.run.combat.enemies.forEach(e=>e.hp=0);finishCombatIfWon(s);assert.equal(s.phase,'reward');for(const id of ['bleed','burn','poison','curse'])assert.equal(statusStacks(s.run,id),13);assert.equal(s.run.retainedHand.length,version===CURRENT_RULES_VERSION?0:10);}
});
test('blood rite at the player boundary changes 79/109 to 79/87, preserves old 37/73, and never double-charges blood contract',()=>{
 for(const version of [C6P1_RULES_VERSION,CURRENT_RULES_VERSION])for(const id of ['bloodPrisonOath','bloodContract'])for(const hp of [1,37,79,109]){
  const s=fixture(version);s.phase='reward';s.run.combat=null;s.run.maxHp=109;s.run.hp=hp;s.run.relics=[];const reward={id:'rite',type:'relic',value:id,bloodSacrifice:true};s.run.rewards=[reward];const preview=previewRelicVitals(s.run,reward),after=command(s,{type:'chooseReward',rewardId:'rite'}).state;
  assert.equal(after.run.hp,preview.hp);assert.equal(after.run.maxHp,preview.maxHp);if(version===CURRENT_RULES_VERSION){assert.equal(after.run.maxHp,87);assert.equal(after.run.hp,Math.min(hp,87));}else if(hp===79&&id==='bloodPrisonOath'){assert.equal(after.run.hp,37);assert.equal(after.run.maxHp,73);}
 }
});
test('new blood rite is an extra option and does not remove the recovery choice',()=>{
 let found=0;for(let seed=1;seed<=80;seed++){const s=fixture();s.run.seed=seed;s.run.currentNode={type:'side',tier:2,rewardKind:'side'};s.run.floor=12;s.run.relics=[];const rewards=generateRewards(s);if(rewards.some(r=>r.bloodSacrifice)){found++;assert.ok(rewards.some(r=>r.type==='heal'));}}
 assert.ok(found>0);
});
test('blood fang requires prior stacks, pays six stacks, and cannot multiply healing by duplicate copies',()=>{
 let s=fixture(),r=s.run,c=r.combat,e=c.enemies[0];r.hp=500;r.energy=10;const a=makeCard(r,'bloodFang'),b=makeCard(r,'bloodFang'),d=makeCard(r,'bloodFang');r.deck.push(a,b,d);c.hand=[a,b,d];
 s=command(s,{type:'playCard',cardUid:a.uid,targetUid:e.uid}).state;assert.equal(s.run.hp,500);assert.equal(statusStacks(s.run.combat.enemies[0],'bleed'),7);
 s=command(s,{type:'playCard',cardUid:b.uid,targetUid:e.uid}).state;assert.equal(s.run.hp,506);assert.equal(statusStacks(s.run.combat.enemies[0],'bleed'),8);
 s=command(s,{type:'playCard',cardUid:d.uid,targetUid:e.uid}).state;assert.equal(s.run.hp,506);assert.equal(statusStacks(s.run.combat.enemies[0],'bleed'),15);
});
test('card arrivals are explicit even when the same UID is drawn again after a turn',()=>{
 const s=fixture(),c=s.run.combat;c.drawPile=[];c.discardPile=[];s.run.deck=[...c.hand];const result=command(s,{type:'endTurn'});assert.equal(result.events.filter(e=>e.type==='handCardAdded').length,6);assert.equal(new Set(result.state.run.combat.hand.map(i=>i.uid)).size,6);
});
test('ABCD plus EF becomes EFABCD; played slots close; redraws go to front without duplicate UIDs',()=>{
 assert.deepEqual(nextHandOrder(['A','B','C','D'],['A','B','C','D','E','F'],['E','F']),['E','F','A','B','C','D']);
 assert.deepEqual(nextHandOrder(['E','F','A','B','C','D'],['E','F','B','C','D']),['E','F','B','C','D']);
 assert.deepEqual(nextHandOrder(['A','B'],['A','B','C'],['B','C']),['B','C','A']);
});
test('next battle forecast matches real automatic entry and never changes the active run or exposes draws/enemies',()=>{
 for(const hp of [5,79,109]){
  const s=fixture();s.phase='reward';s.run.combat=null;s.run.currentNode={type:'side',tier:2};s.run.floor=12;s.run.hp=hp;s.run.maxHp=109;s.run.relics=['asuraHeart','jadeRuyi'];s.run.statuses=[];addStatus(s.run,'bleed',13);addStatus(s.run,'burn',3);
  const frozen=structuredClone(s),forecast=previewCombatEntry(s),actual=structuredClone(s);startCombat(actual);assert.deepEqual(s,frozen);assert.equal(forecast.hp,actual.run.hp);assert.equal(forecast.fatal,actual.phase==='gameOver');
  assert.equal(forecast.statusChanges.find(x=>x.id==='bleed').after,statusStacks(actual.run,'bleed'));assert.equal(Object.hasOwn(forecast,'enemies'),false);assert.equal(Object.hasOwn(forecast,'hand'),false);
 }
 const s=fixture();s.phase='reward';s.run.combat=null;s.run.hp=79;s.run.maxHp=109;s.run.statuses=[];addStatus(s.run,'bleed',13);const p=previewCombatEntry(s,{hp:79,maxHp:87,relic:'bloodPrisonOath'});assert.equal(p.hp,66);assert.equal(p.hpLoss,13);
});

