import test from 'node:test';
import assert from 'node:assert/strict';
import {cardContractSetup} from './fixtures/card-contract-setup.mjs';
import {projectVisibleState} from './visible-ui-simulation.mjs';
import {createVisiblePolicy} from './visible-ui-policy.mjs';
import {createOrdinaryVisiblePolicy} from './ordinary-visible-policy.mjs';
import {createInitialState} from '../src/core/state.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {CURRENT_RULES_VERSION} from '../src/core/difficulties.js';

test('ordinary relic utility uses 18 floors rather than the 25-floor true martial horizon',()=>{
 const view={hp:[100,100],floor:15},reward={relicId:'bloodContract',bloodSacrifice:false};
 const a=createOrdinaryVisiblePolicy().otherScore(reward,view),b=createVisiblePolicy().otherScore(reward,view);
 assert.equal(b-a,28);assert(a<0);assert(b>0);
});
test('ordinary policy retains repaired healing and free-gold decisions',()=>{
 const {state}=cardContractSetup('strike',false,false);state.phase='reward';state.run.rulesVersion=CURRENT_RULES_VERSION;
 state.run.hp=10;state.run.maxHp=100;state.run.rewards=[{id:'g',type:'gold',value:66},{id:'h',type:'heal',value:22}];
 const policy=createOrdinaryVisiblePolicy(),view=projectVisibleState(state,null),choice=policy.decide(view);
 assert.equal(choice.other.rewardId,'h');const result=executeGameCommand(state,{type:'chooseReward',rewardId:'h'});assert.equal(result.state.run.hp,32);
 state.run.hp=100;assert.equal(createOrdinaryVisiblePolicy().decide(projectVisibleState(state,null)).other.rewardId,'g');
});
test('ordinary public decisions do not depend on target win rates or hidden seed',()=>{
 for(const mode of ['beginner','regular']){
  const result=executeGameCommand(createInitialState(),{type:mode==='beginner'?'startRun':'startRegular',seed:912341});assert(result.accepted);
  const state=result.state,view=projectVisibleState(state,null),changed=structuredClone(state);changed.run.seed=999;
  assert.deepEqual(projectVisibleState(changed,null),view);
  const a=createOrdinaryVisiblePolicy({memory:{wins:0,target:.3}}).decide(view),b=createOrdinaryVisiblePolicy({memory:{wins:100,target:0}}).decide(view);
  assert.deepEqual(a,b);assert.equal(Boolean(state.run.trueMartial),false);assert.equal(state.run.difficulty,mode);
 }
});
