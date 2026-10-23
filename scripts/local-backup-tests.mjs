import test from 'node:test';
import assert from 'node:assert/strict';
import {createInitialState} from '../src/core/state.js';
import {encodeSave} from '../src/core/save-codec.js';
import {readLocalBackup,readLocalBackupFile,MAX_LOCAL_BACKUP_BYTES} from '../src/app/localBackup.js';
import {createGameStore} from '../src/app/gameStore.js';
import {canonicalState,replayCommands} from '../src/core/replay.js';
const file=raw=>({size:Buffer.byteLength(raw),text:async()=>raw});
test('valid local backup preserves independently earned progress',async()=>{
  const state=createInitialState();
  state.meta.totalRuns=12;state.meta.wins=3;state.meta.soul=24;
  const result=await readLocalBackup(file(encodeSave(state)));
  assert.equal(result.meta.totalRuns,12);assert.equal(result.meta.wins,3);assert.equal(result.meta.soul,24);
  assert.notEqual(result,state);
});
test('invalid JSON and future schema are rejected before restoration',async()=>{
  await assert.rejects(()=>readLocalBackup(file('{broken')));
  await assert.rejects(()=>readLocalBackup(file(JSON.stringify({...createInitialState(),saveSchema:9999}))));
});
test('oversized files are rejected before reading',async()=>{
  let read=false;
  await assert.rejects(()=>readLocalBackup({size:MAX_LOCAL_BACKUP_BYTES+1,text:async()=>{read=true;return '{}';}}));
  assert.equal(read,false);
});
test('empty and structurally invalid backups are rejected',async()=>{
  await assert.rejects(()=>readLocalBackup(file('')));
  await assert.rejects(()=>readLocalBackup(file('{"phase":"combat","run":null,"meta":{}}')));
});

function playedGame(){
  const game=createGameStore(createInitialState());
  assert(game.dispatch({type:'startHard',seed:73831}).accepted);
  assert(game.dispatch({type:'chooseNode',nodeId:game.getState().run.nodeChoices.find(n=>n.type==='main').id}).accepted);
  assert(game.dispatch({type:'endTurn'}).accepted);
  return game;
}

test('restoring a downloaded replay preserves all history and continues the same run',async()=>{
  const before=playedGame(),expected=before.getReplay();
  const parsed=await readLocalBackupFile(file(JSON.stringify(expected)));
  let saved=null;
  const restored=createGameStore(createInitialState(),{persist:(state,replay)=>{saved={state,replay};}});
  restored.replaceState(parsed.state,{source:'localBackup',resumeReplay:parsed.replay});
  assert.equal(canonicalState(restored.getState()),canonicalState(before.getState()));
  assert.deepEqual(restored.getReplay(),expected);
  const reloaded=createGameStore(saved.state,{resumeReplay:saved.replay});
  assert.deepEqual(reloaded.getReplay(),expected);
  assert(reloaded.dispatch({type:'endTurn'}).accepted);
  assert.equal(reloaded.getReplay().source,'newRun');
  assert.deepEqual(reloaded.getReplay().entries.slice(0,-1),expected.entries);
  assert.equal(canonicalState(replayCommands(reloaded.getReplay())),canonicalState(reloaded.getState()));
});

test('tampered, truncated, and unsupported replay files are rejected before restoration',async()=>{
  const journal=playedGame().getReplay();
  const tampered=structuredClone(journal);tampered.entries[0].action.seed++;
  const truncated=structuredClone(journal);truncated.entries.shift();
  const unsupported={...journal,commandVersion:999};
  for(const invalid of [tampered,truncated,unsupported])await assert.rejects(()=>readLocalBackupFile(file(JSON.stringify(invalid))));
});

test('a replay that does not match the proposed restore state cannot alter current state or journal',()=>{
  const source=playedGame(),journal=source.getReplay(),mismatch=structuredClone(source.getState());
  mismatch.run.hp--;
  let writes=0;
  const target=createGameStore(createInitialState(),{persist:()=>{writes++;}});
  const beforeState=canonicalState(target.getState()),beforeReplay=target.getReplay();
  assert.throws(()=>target.replaceState(mismatch,{resumeReplay:journal}),/不一致/);
  assert.equal(writes,0);
  assert.equal(canonicalState(target.getState()),beforeState);
  assert.deepEqual(target.getReplay(),beforeReplay);
});

test('legacy state-only backup still imports without inventing earlier replay history',async()=>{
  const source=playedGame(),parsed=await readLocalBackupFile(file(encodeSave(source.getState())));
  assert.equal(parsed.replay,null);
  const target=createGameStore(createInitialState());
  target.replaceState(parsed.state,{source:'localBackup',resumeReplay:parsed.replay});
  assert.equal(target.getReplay().source,'localBackup');
  assert.equal(target.getReplay().entries.length,0);
  assert.equal(canonicalState(target.getState()),canonicalState(source.getState()));
});
