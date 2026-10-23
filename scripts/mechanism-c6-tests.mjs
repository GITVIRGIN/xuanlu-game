import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {createInitialState,startRun,makeCard} from '../src/core/state.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {endTurn,previewEnemyIntent,startCombat} from '../src/core/combat.js';
import {drawCards} from '../src/core/card-piles.js';
import {addStatus,statusStacks} from '../src/core/status.js';
import {decodeSave,encodeSave} from '../src/core/save-codec.js';
import {CURRENT_RULES_VERSION,C5_RULES_VERSION,C7P1_RULES_VERSION,currentDifficultyTuning,c5DifficultyTuning} from '../src/core/difficulties.js';
import {createOrdinaryVisiblePolicy} from './ordinary-visible-policy.mjs';
const mature=JSON.parse(await readFile(new URL('./fixtures/earned-mature.json',import.meta.url),'utf8'));
function fixture(ids=['stoneShell'],version=CURRENT_RULES_VERSION,mode='regular'){
 let s=startRun(mature,{seed:617,difficulty:mode,rulesVersion:version});
 s=executeGameCommand(s,{type:'chooseNode',nodeId:s.run.nodeChoices.find(n=>n.type==='main').id}).state;
 const r=s.run,c=r.combat;r.deck=ids.map(id=>makeCard(r,id));r.handLimit=12;r.maxHp=r.hp=1000;r.relics=[];r.statuses=[];r.energy=3;r.maxEnergy=3;
 c.hand=[...r.deck];c.drawPile=[];c.discardPile=[];c.block=9;c.flags={};c.enemies=c.enemies.slice(0,1);
 const e=c.enemies[0];e.hp=e.maxHp=10000;e.statuses=[];e.block=0;e.intent={type:'attack',value:10};return s;
}
function play(s,uid){return executeGameCommand(s,{type:'playCard',cardUid:uid,targetUid:s.run.combat.enemies[0].uid});}
test('C6 moves the resolving free cantrip after draw, preserving the exact C5 exploit only for old replays',()=>{
 for(const id of ['readyStance','stoneShell']){
  let old=fixture([id],C5_RULES_VERSION);const uid=old.run.deck[0].uid;
  for(let i=0;i<20;i++){const r=play(old,uid);assert.ok(r.accepted);old=r.state;assert.ok(old.run.combat.hand.some(c=>c.uid===uid));}
  assert.equal(old.run.energy,3);assert.equal(old.run.combat.turn,1);
  if(id==='stoneShell')assert.equal(old.run.combat.block,229);else assert.equal(statusStacks(old.run,'battleIntent'),36);
  const start=fixture([id]);const result=play(start,start.run.deck[0].uid);assert.ok(result.accepted);
  assert.equal(result.state.run.combat.hand.length,0);assert.equal(result.state.run.combat.discardPile.length,1);
  assert.equal(play(result.state,start.run.deck[0].uid).accepted,false);
 }
});
test('two zero-cost cantrips cannot mutually reshuffle forever; reload cannot refill the wash allowance',()=>{
 let s=fixture(['stoneShell','readyStance']);let plays=0;
 while(s.run.combat.hand.length&&plays<20){const r=play(s,s.run.combat.hand[0].uid);assert.ok(r.accepted);s=decodeSave(encodeSave(r.state));plays++;}
 assert.equal(plays,3);assert.equal(s.run.energy,3);assert.equal(s.run.combat.flags.reshufflesThisTurn,1);assert.equal(drawCards(s,10),0);
 assert.equal(new Set([...s.run.combat.hand,...s.run.combat.drawPile,...s.run.combat.discardPile].map(c=>c.uid)).size,2);
 endTurn(s);assert.ok(s.run.combat.hand.length>0);assert.equal(s.run.combat.turn,2);
});
test('C6 ordinary turn draws five and preserves every instance, while hand capacity still permits extra draw',()=>{
 const ids=['guard','guard','guard','guard','strike','strike','strike','strike','strike','meditate'];let s=fixture(ids);
 startCombat(s);assert.equal(s.run.combat.hand.length,5);assert.equal(s.run.handLimit,12);
 assert.equal(drawCards(s,3),3);assert.equal(s.run.combat.hand.length,8);
 s.run.combat.enemies.forEach(e=>{e.intent={type:'block',value:0};e.hp=e.maxHp=10000;});endTurn(s);
 assert.equal(s.run.combat.hand.length,5);
 const piles=[...s.run.combat.hand,...s.run.combat.drawPile,...s.run.combat.discardPile];assert.equal(piles.length,10);assert.equal(new Set(piles.map(c=>c.uid)).size,10);
 const old=fixture(ids,C5_RULES_VERSION);startCombat(old);assert.equal(old.run.combat.hand.length,10);
});
test('pending recovery survives save/restore and cannot recover its own resolving source',()=>{
 let s=fixture(['gatherAsh','stoneShell']);const [source,shield]=s.run.deck;s.run.combat.hand=[source];s.run.combat.discardPile=[shield];
 s=play(s,source.uid).state;assert.equal(s.run.pendingChoice.type,'discardPick');assert.equal(s.run.combat.discardPile.length,2);
 s=decodeSave(encodeSave(s));assert.equal(executeGameCommand(s,{type:'pickDiscardCard',cardUid:source.uid}).accepted,false);
 const result=executeGameCommand(s,{type:'pickDiscardCard',cardUid:shield.uid});assert.ok(result.accepted);assert.equal(result.state.run.pendingChoice,null);assert.equal(result.state.run.combat.hand[0].uid,shield.uid);
});
test('ordinary combo preview includes ordered curse amplification and settlement matches both attacks',()=>{
 const s=fixture();const r=s.run,c=r.combat,e=c.enemies[0];r.mythMastery={};c.block=0;e.intent={type:'attack',value:10,followup:{type:'status',status:'curse',stacks:3}};
 const second={...structuredClone(e),uid:'enemy_second',intent:{type:'attack',value:10,followup:{type:'block',value:6}}};c.enemies.push(second);
 const a=previewEnemyIntent(r,e),b=previewEnemyIntent(r,second);assert.equal(b.precedingCurse,3);assert.equal(b.expectedDamage,a.expectedDamage+3);
 const hp=r.hp;endTurn(s);assert.equal(hp-r.hp,a.expectedDamage+b.expectedDamage);assert.ok(second.block>0);
});
test('stun, bind and chaos stop combo followups; killing the curse caster with DOT removes projected curse',()=>{
 for(const status of ['stun','bind','chaos']){
  const s=fixture();const r=s.run,e=r.combat.enemies[0];r.combat.block=0;e.intent={type:'attack',value:10,followup:{type:'status',status:'burn',stacks:3}};addStatus(e,status,1);const hp=r.hp;endTurn(s);assert.equal(r.hp,hp);assert.equal(statusStacks(r,'burn'),0);
 }
 const s=fixture(),e=s.run.combat.enemies[0];e.intent={type:'attack',value:10,followup:{type:'status',status:'curse',stacks:4}};e.hp=10;addStatus(e,'burn',7);addStatus(e,'brittle',2);
 const second={...structuredClone(e),uid:'enemy_second',hp:1000,statuses:[],intent:{type:'attack',value:10}};s.run.combat.enemies.push(second);assert.equal(previewEnemyIntent(s.run,second).precedingCurse,0);
});
test('C6 keeps all four HP/attack parameter tables and other modes encounter/hand rules',()=>{
 assert.deepEqual(currentDifficultyTuning,c5DifficultyTuning);
 for(const mode of ['beginner','hard']){
  const s=fixture(['guard','guard','strike','strike','meditate','strike'],C7P1_RULES_VERSION,mode);s.run.floor=18;startCombat(s);assert.equal(s.run.combat.enemies.length,1);assert.equal(s.run.combat.hand.length,6);assert.equal(s.run.combat.enemies[0].intent.followup,undefined);
 }
 const s=fixture();s.run.floor=18;startCombat(s);assert.equal(s.run.combat.enemies.length,5);assert.equal(s.run.combat.enemies[0].maxHp,551);
 assert.deepEqual(s.run.combat.enemies.slice(1).map(e=>e.maxHp),[162,141,138,146]);
});
test('the ordinary policy accounts for announced burn followups instead of ignoring them to manufacture losses',()=>{
 const p=createOrdinaryVisiblePolicy({profile:'physical',mature:true});const view={hp:[20,100],statusMap:{},block:0,enemies:[{hp:[100,100],block:0,statusMap:{},attack:10,intentType:'attack',followup:{type:'status',status:'burn',stacks:3}}]};
 assert.equal(p.threat(view).incoming,10);assert.equal(p.threat(view).dot,3);view.enemies[0].statusMap={stun:1};assert.equal(p.threat(view).incoming,0);assert.equal(p.threat(view).dot,0);
});

