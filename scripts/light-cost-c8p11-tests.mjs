import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startRun} from '../src/core/state.js';
import {startCombat,endTurn} from '../src/core/combat.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {cards} from '../src/core/data.js';
import {effectiveCardCost} from '../src/core/myth.js';
import {cardDefinitionForRun} from '../src/core/card-definition.js';
import {C8P10_RULES_VERSION,C8P11_RULES_VERSION,tuningForRun,usesC8P10Rules} from '../src/core/difficulties.js';
import {encodeSave,decodeSave} from '../src/core/save-codec.js';
import {projectVisibleState} from './visible-ui-simulation.mjs';
import {projectPublicHand} from './public-hand-projection.mjs';
import {createSurvivalPolicy} from './survival-policy.mjs';
const initial=JSON.parse(await readFile(new URL('./fixtures/user-20261010-true-martial.json',import.meta.url),'utf8')).initialState;
function fight(version=C8P11_RULES_VERSION,mode='trueMartial'){
 const s=startRun(initial,{seed:771031,rulesVersion:version,...(mode==='trueMartial'?{trueMartialStyle:'physical'}:{difficulty:mode})});
 s.run.hp=s.run.maxHp=100000;s.run.relics=[];s.run.mythMastery={};s.run.statuses=[];
 s.run.currentNode={id:'main_1',type:'main',tier:1,rewardKind:'normal'};startCombat(s);
 s.run.statuses=[];s.run.energy=3;s.run.combat.block=0;
 for(const e of s.run.combat.enemies){e.hp=e.maxHp=100000;e.statuses=[];e.intent={type:'attack',value:1};}
 s.run.combat.hand=[1,2,3].map(n=>({uid:'war_'+n,cardId:'warGodStrike'}));s.run.combat.flags.handDisplayOrder=s.run.combat.hand.map(c=>c.uid);return s;
}
function play(s,uid){return executeGameCommand(s,{type:'playCard',cardUid:uid,targetUid:s.run.combat.enemies[0].uid});}
test('first light-cost use is shared by copies and pays 1 then 2 actual energy',()=>{
 let s=fight();assert.equal(effectiveCardCost(s.run,cards.warGodStrike).cost,1);
 let r=play(s,'war_1');assert(r.accepted);s=r.state;assert.equal(s.run.energy,2);assert.equal(effectiveCardCost(s.run,cards.warGodStrike).cost,2);
 r=play(s,'war_2');assert(r.accepted);s=r.state;assert.equal(s.run.energy,0);assert.equal(s.run.combat.flags.intrinsicDiscountsUsed.byCard.warGodStrike,1);
 assert.equal(cardDefinitionForRun(s.run,cards.warGodStrike).cost,2);assert.match(cardDefinitionForRun(s.run,cards.warGodStrike).text,/每回合首张.*其余.*2点/);
});
test('failed play cannot spend light-cost use; remaining copies stay unaffordable',()=>{
 let s=fight();s.run.energy=0;let r=play(s,'war_1');assert.equal(r.accepted,false);assert.equal(r.state.run.combat.flags.intrinsicDiscountsUsed,undefined);
 s.run.energy=2;r=play(s,'war_1');assert(r.accepted);s=r.state;assert.equal(s.run.energy,1);
  const before=structuredClone(s);r=play(s,'war_2');assert.equal(r.accepted,false);assert.equal(r.state.run.combat.log.at(-1),'能量不足。');r.state.run.combat.log=before.run.combat.log;assert.deepEqual(r.state,before);
});
test('save reload preserves spent discount; next turn and next battle restore one use',()=>{
 let s=play(fight(),'war_1').state;s=decodeSave(encodeSave(s));assert.equal(effectiveCardCost(s.run,cards.warGodStrike).cost,2);
 endTurn(s);assert.equal(effectiveCardCost(s.run,cards.warGodStrike).cost,1);
 s.run.combat.hand.push({uid:'war_next',cardId:'warGodStrike'});s.run.energy=3;s=play(s,'war_next').state;assert.equal(effectiveCardCost(s.run,cards.warGodStrike).cost,2);
 startCombat(s);assert.equal(effectiveCardCost(s.run,cards.warGodStrike).cost,1);
});
test('public planner and visible cost agree after first and second copy',()=>{
 let s=fight(),options={difficulty:'trueMartial',profile:'physical',mature:false,c8:true,c8p1:true,rulesVersion:C8P11_RULES_VERSION},p=createSurvivalPolicy(options);
 for(const uid of ['war_1','war_2']){
  const v=projectVisibleState(s),card=v.hand.find(c=>c.uid===uid),post=projectPublicHand(p,options,v,card,v.enemies[0]);
  assert(post);const r=play(s,uid);assert(r.accepted);s=r.state;const actual=projectVisibleState(s);
  assert.equal(post.energy[0],actual.energy[0]);assert.deepEqual(post.hand.map(c=>[c.uid,c.cost,c.disabled]),actual.hand.map(c=>[c.uid,c.cost,c.disabled]));
 }
});
test('old saves keep repeat discount and current ordinary modes are unchanged',()=>{
 for(const [version,mode] of [[C8P10_RULES_VERSION,'trueMartial'],...['beginner','regular','hard'].map(mode=>[C8P11_RULES_VERSION,mode])]){
  let s=fight(version,mode);for(const uid of ['war_1','war_2','war_3']){const r=play(s,uid);assert(r.accepted);s=r.state;}
  assert.equal(s.run.energy,0);assert.equal(s.run.combat.flags.intrinsicDiscountsUsed,undefined);
 }
 for(const mode of ['beginner','regular','hard','trueMartial'])assert.deepEqual(tuningForRun({rulesVersion:C8P10_RULES_VERSION,difficulty:mode,trueMartial:mode==='trueMartial'}),tuningForRun({rulesVersion:C8P11_RULES_VERSION,difficulty:mode,trueMartial:mode==='trueMartial'}));
 assert(usesC8P10Rules({rulesVersion:C8P11_RULES_VERSION}));
});
