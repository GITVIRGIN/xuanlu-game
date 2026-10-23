import { completeAction, START_ACTIONS } from '../core/game-commands.js';
import { executeGameCommand } from '../core/reducer.js';
import { createReplay, appendReplay, replayCommands, canonicalState } from '../core/replay.js';
import { assertSaveState } from '../core/save-validation.js';

const freeze=value=>{
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.freeze(value);for(const child of Object.values(value))freeze(child);
  }
  return value;
};

// An untouched true-martial run omits the empty myth-play counter. The save
// codec supplies that default when loading. Accept only this exact migration;
// any actual state difference must still break replay resumption.
export function replayMatchesLoadedState(replayed,loaded){
  if(canonicalState(replayed)===canonicalState(loaded))return true;
  const stats=replayed.run?.mythStats,plays=loaded.run?.mythStats?.plays;
  if(replayed.run?.trueMartial!==true||!stats||Object.hasOwn(stats,'plays')||
    !plays||typeof plays!=='object'||Array.isArray(plays)||Object.keys(plays).length)return false;
  const normalized=structuredClone(replayed);normalized.run.mythStats.plays={};
  return canonicalState(normalized)===canonicalState(loaded);
}

export function createGameStore(initialState,{persist=()=>{},clock=Date.now,resumeReplay=null}={}){
  let current=freeze(structuredClone(assertSaveState(initialState)));
  let journal=createReplay(current,'loadedState');
  let replayRecoveryError=null;
  if(resumeReplay){
    try{
      const replayed=replayCommands(resumeReplay);
      if(!replayMatchesLoadedState(replayed,current))throw new Error('回放与当前存档不一致');
      current=freeze(structuredClone(replayed));
      journal=structuredClone(resumeReplay);
    }catch(error){replayRecoveryError=error;}
  }
  let committing=false,persistenceError=null;
  const listeners=new Set();
  function publish(next,{save=true}={}){
    assertSaveState(next);
    current=freeze(next);
    persistenceError=null;
    if(save){try{persist(current,journal);}catch(error){persistenceError=error;}}
    for(const listener of listeners)listener(current);
  }
  return Object.freeze({
    getState:()=>current,
    getReplay:()=>structuredClone(journal),
    getPersistenceError:()=>persistenceError,
    getReplayRecoveryError:()=>replayRecoveryError,
    subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
    dispatch(rawAction){
      if(committing)throw new Error('Nested game command is not allowed');
      committing=true;
      try{
        const action=completeAction(rawAction,clock);
        const result=executeGameCommand(current,action,{captureImpacts:true});
        assertSaveState(result.state);
        const nextJournal=result.accepted&&START_ACTIONS.includes(action.type)?createReplay(current,'newRun'):journal;
        appendReplay(nextJournal,result);
        // Publish only after execution and validation both succeed.
        journal=nextJournal;publish(result.state);
        return result;
      }finally{committing=false;}
    },
    replaceState(snapshot,{source='restoredSave',save=true,resumeReplay=null}={}){
      if(committing)throw new Error('Cannot replace state during a command');
      let next=structuredClone(assertSaveState(snapshot)),nextJournal=createReplay(next,source);
      if(resumeReplay){
        const replayed=replayCommands(resumeReplay);
        if(!replayMatchesLoadedState(replayed,next))throw new Error('回放与待恢复存档不一致，当前进度已保留。');
        next=structuredClone(replayed);nextJournal=structuredClone(resumeReplay);
      }
      journal=nextJournal;publish(next,{save});
      return current;
    },
  });
}
