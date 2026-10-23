import test from 'node:test';
import assert from 'node:assert/strict';
import {cardContractSetup} from './fixtures/card-contract-setup.mjs';
import {createVisiblePolicy} from './visible-ui-policy.mjs';
import {projectVisibleState} from './visible-ui-simulation.mjs';
import {executeGameCommand} from '../src/core/reducer.js';
import {CURRENT_RULES_VERSION} from '../src/core/difficulties.js';

function fixture(){
 const {state}=cardContractSetup('strike',true,false),r=state.run;
 r.rulesVersion=CURRENT_RULES_VERSION;r.mythMastery={};r.floor=2;r.energy=2;r.maxEnergy=2;r.hp=30;r.maxHp=100;r.relics=[];r.statuses=[];
 r.combat.enemies=r.combat.enemies.slice(0,1);const enemy=r.combat.enemies[0];enemy.hp=13;enemy.maxHp=13;enemy.block=0;enemy.statuses=[];enemy.intent={type:'attack',value:20,text:'攻击 20'};
 const hand=[{uid:'known-strike-a',cardId:'strike'},{uid:'known-strike-b',cardId:'strike'},{uid:'known-guard',cardId:'guard'}];r.deck.push(...hand);r.combat.hand=hand;r.combat.block=0;r.combat.flags={};
 return {state,enemy};
}
test('policy uses a known two-card lethal instead of conceding the enemy attack',()=>{
 let {state,enemy}=fixture();const policy=createVisiblePolicy({profile:'physical',mature:false});
 for(let i=0;i<2;i++){
  const view=projectVisibleState(state,enemy.uid),d=policy.decide(view);
  assert.equal(d.kind,'play');assert.equal(d.card.id,'strike');
  const result=executeGameCommand(state,{type:'playCard',cardUid:view.hand[d.index].uid,targetUid:enemy.uid});assert.equal(result.accepted,true);
  policy.commit(d,view,projectVisibleState(result.state,enemy.uid));state=result.state;
 }
 assert.equal(state.phase,'reward');assert.equal(state.run.hp,30);
});
test('changing hidden RNG and draw order cannot alter the visible decision',()=>{
 const {state,enemy}=fixture(),changed=structuredClone(state);changed.run.seed=123456789;changed.run.combat.drawPile.reverse();
 const a=projectVisibleState(state,enemy.uid),b=projectVisibleState(changed,enemy.uid);
 assert.deepEqual(a,b);
 assert.deepEqual(createVisiblePolicy({profile:'physical',mature:false}).decide(a),createVisiblePolicy({profile:'physical',mature:false}).decide(b));
});
test('win counters and quota flags do not influence gameplay decisions',()=>{
 const {state,enemy}=fixture(),view=projectVisibleState(state,enemy.uid);
 const a=createVisiblePolicy({profile:'physical',mature:false,memory:{wins:0,maxWins:2,completed:0}}).decide(view);
 const b=createVisiblePolicy({profile:'physical',mature:false,memory:{wins:100,maxWins:0,completed:999}}).decide(view);
 assert.deepEqual(a,b);
});
test('curse-kill bonus is not assumed against an uncontrolled target',()=>{
 const {state,enemy}=fixture(),view=projectVisibleState(state,enemy.uid),policy=createVisiblePolicy({profile:'control',mature:false});
 const card={id:'curseKill',body:'造成 8 伤；目标被离间、禁锢或眩晕时额外造成 17 伤。真武专属。',text:'咒杀 控制',cost:1,printedCost:1,boost:0};
 assert.equal(policy.estimate(card,view,view.enemies[0]).damage,8);
 view.enemies[0].statusMap.bind=1;
 assert.equal(policy.estimate(card,view,view.enemies[0]).damage,25);
});


test('a wounded player takes visible healing instead of skipping useful rewards',()=>{
 const {state,enemy}=fixture();state.phase='reward';state.run.hp=12;state.run.maxHp=109;
 state.run.rewards=[{id:'gold',type:'gold',value:84},{id:'heal',type:'heal',value:28},{id:'card',type:'card',value:'strike'}];
 const view=projectVisibleState(state,enemy.uid),d=createVisiblePolicy({mature:false}).decide(view);
 assert.equal(d.kind,'otherReward');assert.equal(d.other.rewardId,'heal');
 const result=executeGameCommand(state,{type:'chooseReward',rewardId:d.other.rewardId});
 assert.equal(result.accepted,true);assert.equal(result.state.run.hp,40);
});
test('full health still takes free gold instead of skipping all rewards',()=>{
 const {state,enemy}=fixture();state.phase='reward';state.run.hp=100;
 state.run.rewards=[{id:'gold',type:'gold',value:84},{id:'heal',type:'heal',value:28}];
 const view=projectVisibleState(state,enemy.uid),d=createVisiblePolicy({mature:false}).decide(view);
 assert.equal(d.kind,'otherReward');assert.equal(d.other.rewardId,'gold');
 const before=state.run.gold,result=executeGameCommand(state,{type:'chooseReward',rewardId:d.other.rewardId});
 assert.equal(result.accepted,true);assert.equal(result.state.run.gold,before+84);
});
test('reward text parsing accepts the UI spacing variants and ignores irrelevant numbers',()=>{
 const p=createVisiblePolicy({mature:false}),v={hp:[5,100],deck:[12,30]};
 for(const text of ['回复 16 点生命','回复16点生命','恢复 28 生命','回复\n28\n点生命'])assert(p.otherScore({text},v)>0,text);
 for(const text of ['获得 48 金','获得48金','获得\n84\n金'])assert(p.otherScore({text},v)>0,text);
 assert.equal(p.otherScore({text:'牌组上限 30'},v),0);
 assert.equal(p.otherScore({text:'回复 28 点生命',disabled:true},v),-1000);
});
