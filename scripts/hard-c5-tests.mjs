import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createInitialState,startRun} from '../src/core/state.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {prepareRouteChoice} from '../src/core/nodes.js';
import {previewEnemyIntent,endTurn} from '../src/core/combat.js';
import {C4_RULES_VERSION,C5_RULES_VERSION} from '../src/core/difficulties.js';
import {encodeSave,decodeSave} from '../src/core/save-codec.js';
import {canonicalState,replayCommands} from '../src/core/replay.js';
import {simulatePlayerPath} from './player-paths.mjs';
const mature=JSON.parse(await readFile(new URL('./fixtures/earned-mature.json',import.meta.url),'utf8'));
const baseline=JSON.parse(await readFile(new URL('./fixtures/c4-compatibility-baseline.json',import.meta.url),'utf8'));
const historical=JSON.parse(await readFile(new URL('./fixtures/c4-historical-commands.json',import.meta.url),'utf8'));
const hash=s=>createHash('sha256').update(canonicalState(s)).digest('hex');

test('C4 historical command paths keep their exact pre-C5 outcomes and state fingerprints',()=>{
 assert.equal(baseline.cases.length,24);assert.equal(historical.cases.length,24);
 for(const c of baseline.cases){
  const recorded=historical.cases.find(x=>x.mode===c.mode&&x.profile===c.profile&&x.seed===c.seed);
  assert(recorded);assert.equal(recorded.rulesVersion,c.rulesVersion);assert.equal(recorded.commands.length,c.actions);
  let state=structuredClone(mature);
  for(const [i,command] of recorded.commands.entries()){
   const result=executeGameCommand(state,command,{startRulesVersion:c.rulesVersion});
   assert.equal(result.accepted,true,`${c.mode}/${c.profile} command ${i}: ${result.rejection}`);
   state=result.state;
   // Match the original fixture's log compaction, without changing RNG or resources.
   if(state.run?.combat)state.run.combat.log=[];
  }
  assert.equal(state.phase,'gameOver');assert.equal(state.run.floor,c.floor);
  assert.equal(!!state.run.goal?.completedBy,c.won);
  assert.equal(hash(state),c.sha256,`${c.mode}/${c.profile}: historical state drift`);
 }
});

test('explicit C5 hard starts retain C5 while restoring C4 combat preserves its recorded rules',()=>{
 const current=startRun(createInitialState(),{seed:817,difficulty:'hard',rulesVersion:C5_RULES_VERSION});
 assert.equal(current.run.rulesVersion,C5_RULES_VERSION);assert.equal(C5_RULES_VERSION,'four-difficulty-c5');
 let old=startRun(createInitialState(),{seed:817,difficulty:'hard',rulesVersion:C4_RULES_VERSION});
 old=executeGameCommand(old,{type:'chooseNode',nodeId:old.run.nodeChoices.find(n=>n.type==='main').id}).state;
 const saved=decodeSave(encodeSave(old));assert.equal(saved.run.rulesVersion,C4_RULES_VERSION);assert.equal(canonicalState(saved),canonicalState(old));
 assert.equal(canonicalState(executeGameCommand(saved,{type:'endTurn'}).state),canonicalState(executeGameCommand(old,{type:'endTurn'}).state));
});

test('C5 hard displayed stage attacks equal the actual health loss',()=>{
 // Configured combat boundary checks, not additional claimed playthroughs.
 for(const [floor,damage] of [[1,12],[5,12],[6,18],[10,20],[11,30],[15,35],[16,42],[18,45]]){
  let s=startRun(createInitialState(),{seed:817,difficulty:'hard',rulesVersion:C5_RULES_VERSION});
  s=executeGameCommand(s,{type:'chooseNode',nodeId:s.run.nodeChoices.find(n=>n.type==='main').id}).state;
  const r=s.run;r.floor=floor;r.hp=r.maxHp=1000;r.statuses=[];r.relics=[];r.combat.block=0;r.combat.enemies=r.combat.enemies.slice(0,1);
  const e=r.combat.enemies[0];e.hp=e.maxHp=10000;e.statuses=[];e.intent={type:'attack',value:10};
  assert.equal(previewEnemyIntent(r,e).expectedDamage,damage);
  endTurn(s);assert.equal(1000-r.hp,damage,`floor ${floor}`);
 }
});

test('C5 final hard boss has a fixed published health budget, independent of earned power',()=>{
 const spawn=(initial,version)=>{let s=startRun(initial,{seed:817,difficulty:'hard',rulesVersion:version});s.run.floor=18;s=prepareRouteChoice(s);return executeGameCommand(s,{type:'chooseNode',nodeId:s.run.nodeChoices.find(n=>n.type==='main').id}).state;};
 for(const initial of [createInitialState(),mature]){
  assert.equal(spawn(initial,C4_RULES_VERSION).run.combat.enemies[0].maxHp,860);
  assert.equal(spawn(initial,C5_RULES_VERSION).run.combat.enemies[0].maxHp,1616);
 }
});

test('beginner, regular and True Martial complete paths are unchanged apart from the rule version',()=>{
 for(const mode of ['beginner','regular','trueMartial'])for(const profile of ['physical','poison']){
  const run=rulesVersion=>simulatePlayerPath({initialState:mature,seed:817,mode,profile,strategy:'visibleTactical',compactLogs:true,rulesVersion});
  const old=run(C4_RULES_VERSION),current=run(C5_RULES_VERSION);
  assert.equal(current.timedOut,false);assert.deepEqual(current.stats.rejected,[]);
  delete old.state.run.rulesVersion;delete current.state.run.rulesVersion;
  assert.equal(canonicalState(current.state),canonicalState(old.state),`${mode}/${profile}`);
 }
});

for(const [file,won,floor] of [['ui-c5-loss-013.json',false,11],['ui-c5-win-021.json',true,18]])test('real browser C5 replay retains its exact recorded states: '+file,async()=>{
 const journal=JSON.parse(await readFile(new URL('./fixtures/'+file,import.meta.url),'utf8'));
 assert.equal(journal.startRulesVersion,'four-difficulty-c5');
 const state=replayCommands(journal);
 assert.equal(state.phase,'gameOver');assert.equal(!!state.run.goal.completedBy,won);assert.equal(state.run.floor,floor);
});
