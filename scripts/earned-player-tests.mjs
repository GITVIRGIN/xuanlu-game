import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {simulatePlayerPath} from './player-paths.mjs';
import {createInitialState} from '../src/core/state.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {replayCommands,canonicalState,createReplay,appendReplay} from '../src/core/replay.js';
import {cardRewardOutcome} from '../src/core/reward-outcome.js';
import {cards} from '../src/core/data.js';
import {LEGACY_RULES_VERSION} from '../src/core/difficulties.js';
const earned=JSON.parse(await readFile(new URL('./fixtures/earned-first-unlock.json',import.meta.url),'utf8'));
const mature=JSON.parse(await readFile(new URL('./fixtures/earned-mature.json',import.meta.url),'utf8'));

test('the earned-state runner cannot bypass True Martial unlock',()=>{
 const initial=createInitialState(),before=structuredClone(initial);
 const result=simulatePlayerPath({initialState:initial,seed:1});
 assert.equal(result.invalidStart,true);assert.deepEqual(initial,before);
 assert.equal(result.state.run,null);
});
test('the historical shell adaptive policy remains legal and replayable, with its negative outcome retained',()=>{
 const before=canonicalState(earned);
 const result=simulatePlayerPath({initialState:earned,mode:'trueMartial',profile:'shell',strategy:'basic',route:'main',seed:2030100067,record:true,rulesVersion:LEGACY_RULES_VERSION,policyOptions:{relicMode:"legacy"}});
 assert.equal(result.invalidStart,false);assert.equal(result.timedOut,false);
 // R4 won at floor 25. The R5 energy change creates an additional play at floor 4;
 // this fixed policy now loses at 18. Keep the seed and the negative outcome.
 assert.deepEqual(result.stats.rejected,[]);assert.equal(result.bossWon,false);assert.equal(result.floor,18);
 assert.deepEqual(replayCommands(JSON.parse(JSON.stringify(result.journal))),result.state);
 assert.equal(canonicalState(earned),before);
 assert.deepEqual(result.journal.entries.slice(0,2).map(e=>e.action.type),['martialSelect','startTrueMartial']);
 assert.ok(result.stats.acquired.includes('thornMail'));
});

test('the R5 physical seed stays in regression coverage with its actual R6 policy outcome',()=>{
 const before=canonicalState(mature);
 const result=simulatePlayerPath({initialState:mature,mode:'trueMartial',profile:'physical',strategy:'basic',route:'main',seed:2035659854,record:true,rulesVersion:LEGACY_RULES_VERSION,policyOptions:{relicMode:"legacy"}});
 assert.equal(result.invalidStart,false);assert.equal(result.timedOut,false);assert.deepEqual(result.stats.rejected,[]);
 // R5 won with altered reward weights. R6 restores the original weights. Do not
 // replace this seed with a new winning one or present it as a preserved victory.
 assert.equal(result.bossWon,false);assert.equal(result.floor,21);assert.equal(result.state.run.hp,0);
 assert.deepEqual(replayCommands(JSON.parse(JSON.stringify(result.journal))),result.state);
 assert.equal(canonicalState(mature),before);
});

const costRegressionCases=JSON.parse(await readFile(new URL('./fixtures/cost-dependency-regressions.json',import.meta.url),'utf8'));
for(const fixture of costRegressionCases)test(`original winning commands survive intrinsic discount: ${fixture.case}`,()=>{
 let state=structuredClone(fixture.initialState);const journal=createReplay(state,'R6CostDependencyRegression');journal.startRulesVersion=LEGACY_RULES_VERSION;
 for(const [index,action] of fixture.actions.entries()){
  const result=executeGameCommand(state,action,{startRulesVersion:LEGACY_RULES_VERSION});
  assert.equal(result.accepted,true,`Original action ${index+1}: ${action.type}`);
  appendReplay(journal,result);state=result.state;
 }
 assert.equal(state.run.goal.completedBy,'boss');assert.equal(state.run.floor,25);
 assert.deepEqual(replayCommands(JSON.parse(JSON.stringify(journal))),state);
});

test('all 534 historical shell victory commands remain legal and still win under current cost rules',async()=>{
 const fixture=JSON.parse(await readFile(new URL('./fixtures/earned-shell-win-actions.json',import.meta.url),'utf8'));
 let state=structuredClone(earned);const journal=createReplay(state,'preservedR4ShellCommands');journal.startRulesVersion=LEGACY_RULES_VERSION;
 assert.equal(fixture.actions.length,534);
 for(const action of fixture.actions){
  const result=executeGameCommand(state,action,{startRulesVersion:LEGACY_RULES_VERSION});assert.equal(result.accepted,true);
  appendReplay(journal,result);state=result.state;
 }
 assert.equal(state.run.goal.completedBy,'boss');assert.equal(state.run.floor,25);assert.equal(state.run.hp,41);
 assert.deepEqual(replayCommands(JSON.parse(JSON.stringify(journal))),state);
});
for(const index of [1,2])test(`naturally reached full-deck heavenly reward ${index} pays compensation once`,async()=>{
 const fixture=JSON.parse(await readFile(new URL(`./fixtures/earned-full-trigger-${index}.json`,import.meta.url),'utf8'));
 const before=structuredClone(fixture.initialState);
 const reward=before.run.rewards.find(r=>r.id===fixture.action.rewardId);
 const outcome=cardRewardOutcome(before.run,cards[reward.value]);
 assert.equal(outcome.full,true);assert.equal(outcome.gold,15);
 const result=executeGameCommand(before,fixture.action);
 assert.equal(result.accepted,true);assert.equal(result.state.run.gold-before.run.gold,15);
 assert.deepEqual(result.state.run.deck,before.run.deck);
 assert.equal(result.state.run.floor,before.run.floor+1);
 assert.deepEqual(before,fixture.initialState);
 const duplicate=executeGameCommand(result.state,fixture.action);
 assert.equal(duplicate.accepted,false);assert.equal(duplicate.state.run.gold,result.state.run.gold);
});
test('with capacity, the same eligible heavenly reward still grants and guarantees the playable triple card',async()=>{
 const fixture=JSON.parse(await readFile(new URL('./fixtures/earned-full-trigger-1.json',import.meta.url),'utf8'));
 // Configured boundary test: keep the earned route intact and open one slot.
 const before=structuredClone(fixture.initialState);before.run.deckLimit++;
 const reward=before.run.rewards.find(r=>r.id===fixture.action.rewardId);
 const result=executeGameCommand(before,fixture.action);
 const added=result.state.run.deck.at(-1);
 assert.equal(added.cardId,cards[reward.value].triggerTripleCardId);
 assert.equal(result.state.run.deck.length,before.run.deck.length+1);
 assert.equal(result.state.run.gold,before.run.gold);
 assert.ok(result.state.run.guaranteedNextHand.includes(added.uid));
});

test('cost-aware rewards improve the same historical shell seed without changing rules',()=>{
 const result=simulatePlayerPath({initialState:earned,mode:'trueMartial',profile:'shell',strategy:'basic',route:'main',seed:2030100067,record:true,rulesVersion:LEGACY_RULES_VERSION,policyOptions:{relicMode:'costAware'}});
 assert.equal(result.timedOut,false);assert.deepEqual(result.stats.rejected,[]);
 assert.equal(result.bossWon,true);assert.equal(result.floor,25);
 assert.deepEqual(replayCommands(result.journal),result.state);
});
