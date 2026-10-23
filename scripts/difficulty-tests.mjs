import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createInitialState} from '../src/core/state.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {createGameStore} from '../src/app/gameStore.js';
import {decodeSave,encodeSave} from '../src/core/save-codec.js';
import {createReplay,appendReplay,replayCommands,stateFingerprint} from '../src/core/replay.js';
import {DIFFICULTIES,CURRENT_RULES_VERSION,LEGACY_RULES_VERSION,difficultyLabel,tuningForRun,currentDifficultyTuning,c8p2DifficultyTuning,legacyDifficultyTuning} from '../src/core/difficulties.js';
const earned=JSON.parse(await readFile(new URL('./fixtures/earned-first-unlock.json',import.meta.url),'utf8'));
const legacy=JSON.parse(await readFile(new URL('./fixtures/published-combat-legacy.json',import.meta.url),'utf8'));

test('four modes have unique persisted IDs, public entry commands and ordered labels',()=>{
 assert.deepEqual(DIFFICULTIES.map(d=>d.id),['beginner','regular','hard','trueMartial']);
 assert.deepEqual(DIFFICULTIES.map(d=>d.shortLabel),['入门','正常','困难','真武']);
 for(const d of DIFFICULTIES){
  const store=createGameStore(d.requiresUnlock?earned:createInitialState(),{clock:()=>90817});
  assert.equal(store.dispatch({type:d.startAction}).accepted,true);
  if(d.requiresUnlock)assert.equal(store.dispatch({type:'startTrueMartial',style:'spell'}).accepted,true);
  const s=store.getState();assert.equal(s.run.difficulty,d.id);assert.equal(s.run.rulesVersion,CURRENT_RULES_VERSION);
  assert.equal(s.run.rollsMax,d.rolls);assert.equal(s.phase,'route');
  assert.deepEqual(replayCommands(store.getReplay()),s);
  const restored=decodeSave(encodeSave(s));assert.equal(restored.run.difficulty,d.id);assert.equal(restored.run.rulesVersion,CURRENT_RULES_VERSION);
 }
});
test('hard start is phase-gated and fresh True Martial remains locked',()=>{
 const s=executeGameCommand(createInitialState(),{type:'startHard',seed:31}).state;
 const again=executeGameCommand(s,{type:'startHard',seed:32});assert.equal(again.accepted,false);assert.deepEqual(again.state,s);
 assert.equal(executeGameCommand(createInitialState(),{type:'martialSelect'}).rejection,'martialLocked');
});
test('legacy active saves retain absent rule version and exact old tuning on continuation',()=>{
 const s=decodeSave(JSON.stringify(legacy));assert.equal(s.run.rulesVersion,undefined);
 assert.equal(tuningForRun(s.run),legacyDifficultyTuning[s.run.difficulty]);assert.match(difficultyLabel(s.run),/旧规则/);
 const r=executeGameCommand(s,{type:'endTurn'});assert.equal(r.accepted,true);assert.equal(r.state.run.rulesVersion,undefined);
 const current=executeGameCommand(createInitialState(),{type:'startRegular',seed:31}).state;
 assert.equal(tuningForRun(current.run),c8p2DifficultyTuning.regular);assert.equal(difficultyLabel(current.run),'正常难度');
});
test('v1 command replay routes legacy starts without adding fingerprint-changing fields',()=>{
 let s=createInitialState();const j={format:'xuanlu-command-replay',commandVersion:1,initialState:structuredClone(s),initialFingerprint:stateFingerprint(s),entries:[]};
 for(const a of [{type:'startRegular',seed:90210},{type:'chooseNode',nodeId:'main_1'},{type:'endTurn'}]){
  const r=executeGameCommand(s,a,{startRulesVersion:LEGACY_RULES_VERSION});appendReplay(j,r);s=r.state;
 }
 assert.equal(s.run.rulesVersion,undefined);assert.deepEqual(replayCommands(j),s);
});
test('future rules and unknown modes are rejected before save normalization',()=>{
 const s=executeGameCommand(createInitialState(),{type:'startHard',seed:31}).state;
 assert.equal(JSON.parse(encodeSave(s)).saveSchema,2);
 assert.throws(()=>decodeSave(JSON.stringify({...s,run:{...s.run,rulesVersion:'future-v9'}})),/规则版本/);
 assert.throws(()=>decodeSave(JSON.stringify({...s,run:{...s.run,difficulty:'nightmare'}})),/难度/);
 assert.throws(()=>decodeSave(JSON.stringify({...s,run:{...s.run,rulesVersion:undefined}})),/规则版本/);
 assert.throws(()=>decodeSave(JSON.stringify({...s,saveSchema:3})),/不支持/);
 const j=createReplay(createInitialState());j.startRulesVersion='future-v9';assert.throws(()=>replayCommands(j),/rules version/);
});

