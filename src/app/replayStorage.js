import {createGameStore} from './gameStore.js';
import {loadGame,saveGame,getSaveRecovery,getPersistenceNotice} from '../core/save.js';

export const REPLAY_KEY='xuanlu-ds-command-replay';
const MAX_REPLAY_CHARS=2*1024*1024;
let notice='';
export const getReplayPersistenceNotice=()=>notice;

export function createPersistentGameStore(options={}){
  const state=loadGame();let resumeReplay=null;notice='';
  if(!getSaveRecovery()){
    try{
      const raw=localStorage.getItem(REPLAY_KEY);
      if(raw){if(raw.length>MAX_REPLAY_CHARS)throw new Error('记录过大');resumeReplay=JSON.parse(raw);}
    }catch{notice='旧回放无法读取，本次回放从当前存档开始；游戏进度不变。';}
  }
  const game=createGameStore(state,{...options,resumeReplay,persist:(snapshot,journal)=>{
    saveGame(snapshot);
    if(getSaveRecovery()||getPersistenceNotice())return;
    try{
      const raw=JSON.stringify(journal);
      if(raw.length>MAX_REPLAY_CHARS)throw new Error('记录过大');
      localStorage.setItem(REPLAY_KEY,raw);notice='';
    }catch{notice='回放记录未能保存；离开页面前可下载本局回放。';}
  }});
  if(game.getReplayRecoveryError())notice='旧回放与存档不一致，本次回放从当前存档开始；游戏进度不变。';
  return game;
}
