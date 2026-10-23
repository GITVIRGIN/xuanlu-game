import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createInitialState,startRun } from '../src/core/state.js';
import { reduceGame,executeGameCommand } from '../src/core/reducer.js';
import { ACTION_PHASES,validateAction } from '../src/core/game-commands.js';
import { createGameStore } from '../src/app/gameStore.js';
import { canonicalState,replayCommands } from '../src/core/replay.js';
import { decodeSave,encodeSave } from '../src/core/save-codec.js';
import { seededRun } from './sim-ai.mjs';
import { talentLevel } from '../src/core/progression.js';
const legacy=JSON.parse(await readFile(new URL('./fixtures/published-combat-legacy.json',import.meta.url),'utf8'));

test('rendering talent levels never migrates or changes the authoritative meta snapshot',()=>{
  const meta=Object.freeze({talents:Object.freeze({body:2})});
  assert.equal(talentLevel(meta,'body'),2);assert.equal(talentLevel(meta,'hand'),0);
  assert.deepEqual(Object.keys(meta),['talents']);
});

test('explicit initialization and simulation do not read or replace the global clock',()=>{
  const original=Date.now;const blocked=()=>{throw new Error('Unexpected clock access');};Date.now=blocked;
  try{
    const a=startRun(createInitialState(),{seed:12345,difficulty:'regular'});
    assert.deepEqual(a,startRun(createInitialState(),{seed:12345,difficulty:'regular'}));
    assert.equal(seededRun(12345,null,'regular').phase,'route');assert.equal(Date.now,blocked);
  }finally{Date.now=original;}
});
test('all 23 public commands including retain and batch exchange have phase boundaries; malformed names are safe rejections',()=>{
  assert.equal(Object.keys(ACTION_PHASES).length,23);
  for(const [type,phases] of Object.entries(ACTION_PHASES))for(const phase of ['home','route','combat','reward','shop','gameOver','martialSelect']){
    if(phases.includes(phase))continue;
    const state={...structuredClone(legacy),phase};
    assert.equal(validateAction(state,{type,seed:1}).ok,false,`${phase}/${type}`);
  }
  for(const action of [null,{},[],{type:'__proto__'},{type:'notAnAction'}])assert.equal(executeGameCommand(legacy,action).accepted,false);
});
test('resource and pending-choice rejections do not consume cards, HP, RNG or energy',()=>{
  const state=structuredClone(legacy);state.run.energy=0;
  const before=structuredClone(state),card=state.run.combat.hand[0];
  const result=executeGameCommand(state,{type:'playCard',cardUid:card.uid});
  assert.equal(result.rejection,'insufficientEnergy');assert.deepEqual(state,before);
  assert.equal(result.state.run.seed,before.run.seed);assert.deepEqual(result.state.run.combat.hand,before.run.combat.hand);
  state.run.pendingChoice={type:'discardPick',count:1,excludeStyles:[]};
  assert.equal(executeGameCommand(state,{type:'endTurn'}).rejection,'pendingChoice');
});
test('exceptions after a draft mutation cannot escape a partial transaction',()=>{
  const state=structuredClone(legacy),card=state.run.combat.hand.find(i=>i.cardId==='strike');
  state.run.combat.enemies[0].statuses=null; // Deliberate fault injection in a low-level engine fixture.
  const before=structuredClone(state);
  assert.throws(()=>executeGameCommand(state,{type:'playCard',cardUid:card.uid,targetUid:state.run.combat.enemies[0].uid}));
  assert.deepEqual(state,before);
});
test('the application exposes frozen snapshots and only committed states reach persistence',()=>{
  const persisted=[];const store=createGameStore(createInitialState(),{clock:()=>12345,persist:s=>persisted.push(s)});
  store.dispatch({type:'startRegular'});
  const snapshot=store.getState();assert.ok(Object.isFrozen(snapshot.run));
  assert.throws(()=>{snapshot.run.hp=1;});assert.equal(persisted.length,1);assert.equal(persisted[0],snapshot);
  const before=canonicalState(snapshot),journal=store.getReplay();
  assert.throws(()=>store.replaceState({...snapshot,run:{...snapshot.run,hp:NaN}}));
  assert.equal(canonicalState(store.getState()),before);assert.deepEqual(store.getReplay(),journal);
});
test('a JSON-exported session replays every accepted and rejected action from its initial meta',()=>{
  const initial=createInitialState();initial.meta.soul=999;
  const store=createGameStore(initial,{clock:()=>12345});
  store.dispatch({type:'buyTalent',talentId:'body'});store.dispatch({type:'startRun'});
  store.dispatch({type:'chooseNode',nodeId:store.getState().run.nodeChoices.find(n=>n.type==='main').id});
  const card=store.getState().run.combat.hand[0];store.dispatch({type:'playCard',cardUid:card.uid});
  store.dispatch({type:'chooseNode',nodeId:'stale'});store.dispatch({type:'endTurn'});
  const journal=JSON.parse(JSON.stringify(store.getReplay()));
  assert.ok(journal.entries[0].action.seed!==undefined);
  assert.equal(journal.initialState.meta.talents.body,1);
  assert.equal(canonicalState(replayCommands(journal)),canonicalState(store.getState()));
});
test('replay detects an edited action at its first divergent step',()=>{
  const store=createGameStore(createInitialState(),{clock:()=>12345});store.dispatch({type:'startRun'});
  const replay=store.getReplay();replay.entries[0].action.seed=67890;
  assert.throws(()=>replayCommands(replay),/action 1/);
});
test('restoring a legacy save establishes a replay baseline and preserves reload compatibility',()=>{
  const state=decodeSave(JSON.stringify(legacy));const store=createGameStore(createInitialState());
  store.replaceState(state);store.dispatch({type:'endTurn'});
  const restored=decodeSave(encodeSave(store.getState()));
  assert.equal(restored.run.combat.turn,2);
  assert.equal(canonicalState(replayCommands(store.getReplay())),canonicalState(store.getState()));
});
test('persistence failure keeps the committed in-memory game and exposes the failure',()=>{
  const store=createGameStore(createInitialState(),{clock:()=>12345,persist:()=>{throw new Error('quota');}});
  store.dispatch({type:'startRun'});assert.equal(store.getState().phase,'route');
  assert.match(store.getPersistenceError().message,/quota/);
  assert.equal(canonicalState(replayCommands(store.getReplay())),canonicalState(store.getState()));
});
test('duplicate terminal commands cannot repeat abandonment rewards or mastery awards',()=>{
  const once=reduceGame(legacy,{type:'abandonRun'}),twice=reduceGame(once,{type:'abandonRun'});
  assert.deepEqual(twice,once);
});
import { playerCombatant } from '../src/core/player-combatant.js';
import { applyIncomingDamage, tickDamageStatus } from '../src/core/effects.js';
import { clearStatus } from '../src/core/status.js';

test('player combatants share one HP/block/status authority across replacement and nested effects',()=>{
  const s=structuredClone(legacy),run=s.run;
  run.hp=50;run.relics=[];run.statuses=[{id:'ward',stacks:2}];run.combat.block=3;
  const first=playerCombatant(run),second=playerCombatant(run);
  applyIncomingDamage(s,8);
  assert.equal(first.hp,47);assert.equal(second.block,0);assert.deepEqual(run.statuses,[]);
  run.statuses=[{id:'poison',stacks:4},{id:'spirit',stacks:2}];
  clearStatus(first,'spirit');assert.equal(second.statuses,run.statuses);
  // An obsolete caller-provided copy cannot overwrite the authoritative player.
  tickDamageStatus(s,{uid:'player',hp:1,block:99,statuses:[]},'poison');
  assert.equal(run.hp,43);assert.equal(first.hp,43);assert.equal(second.statuses[0].stacks,3);
  assert.ok(!Object.hasOwn(run,'playerCombatant'));
});
