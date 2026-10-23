import { executeGameCommand } from '../src/core/reducer.js';
import { createReplay,appendReplay } from '../src/core/replay.js';
import { cards } from '../src/core/data.js';
import { decideNextAction } from './sim-ai.mjs';
import { decideTacticalAction } from './tactical-policy.mjs';
import { CURRENT_RULES_VERSION } from '../src/core/difficulties.js';

// Full player-state simulation. Unlike the historical seed benchmark, this
// enters through the same unlock/phase commands as the UI and retains earned meta.
export function simulatePlayerPath({initialState,seed,mode='trueMartial',profile='physical',strategy='styleAware',route='balanced',reward='profile',record=false,onStep=()=>{},rulesVersion=CURRENT_RULES_VERSION,compactLogs=false,policyOptions={}}){
  if(record&&compactLogs)throw new TypeError('Recorded witnesses must preserve full combat logs');
  let state=structuredClone(initialState),journal=record?createReplay(state,'earnedProgressionPath'):null;
  if(journal)journal.startRulesVersion=rulesVersion;
  const stats={actions:0,rejected:[],offered:new Set(),acquired:new Set(),played:new Set(),cardUses:{},hpLossByFloor:{},damageByEnemy:{},phases:new Set(),rewards:[],shops:[],combatEnds:0};
  let combatSteps=0,rc=null,combatTurnKey=null;const tacticalMemory={...policyOptions};
  const observe=()=>{
    if(state.run&&!state.run.finished){
      for(const c of state.run.deck||[])stats.acquired.add(c.cardId);
      for(const r of state.run.rewards||[])if(r.type==='card')stats.offered.add(r.value);
    }
    stats.phases.add(state.phase);
  };
  const commit=action=>{
    const before=state,result=executeGameCommand(state,action,{startRulesVersion:rulesVersion});
    if(!result.accepted){stats.rejected.push({action,reason:result.rejection});return false;}
    if(action.type==='playCard'){
      const id=state.run.combat.hand.find(c=>c.uid===action.cardUid).cardId;
      stats.played.add(id);stats.cardUses[id]=(stats.cardUses[id]||0)+1;
    }
    if(action.type==='chooseReward')stats.rewards.push({floor:state.run.floor,reward:state.run.rewards.find(r=>r.id===action.rewardId)});
    if(action.type==='buyShopItem')stats.shops.push({floor:state.run.floor,item:action.itemId});
    if(action.type==='endTurn'){
      const loss=Math.max(0,before.run.hp-result.state.run.hp),floor=before.run.floor;
      stats.hpLossByFloor[floor]=(stats.hpLossByFloor[floor]||0)+loss;
    }
    if(before.phase==='combat'&&result.state.phase!=='combat')stats.combatEnds++;
    if(journal)appendReplay(journal,result);
    state=result.state;stats.actions++;observe();onStep({before,action,after:state});
    // Optional fast batch path: log text is observed before compaction. Commands,
    // rules, RNG and resources are untouched; recorded witnesses never use this.
    if(compactLogs&&state.run?.combat)state.run.combat.log=[];
    return true;
  };
  if(mode==='trueMartial'){
    if(!commit({type:'martialSelect'}))return {state,journal,stats,timedOut:false,invalidStart:true};
    if(!commit({type:'startTrueMartial',style:profile,seed}))return {state,journal,stats,timedOut:false,invalidStart:true};
  }else if(!commit({type:mode==='regular'?'startRegular':mode==='hard'?'startHard':'startRun',seed}))return {state,journal,stats,timedOut:false,invalidStart:true};
  while(state.phase!=='gameOver'&&stats.actions<5000){
    const copy=structuredClone(state);
    if(copy.phase==='combat'){
      const key=`${copy.run.floor}:${copy.run.currentNode?.id}:${copy.run.combat.turn}`;
      if(key!==combatTurnKey){combatSteps=0;combatTurnKey=key;}
      combatSteps++;if(rc)copy.run.combat._rcs=rc;
    }
    else{combatSteps=0;rc=null;combatTurnKey=null;}
    let action=strategy==='visibleTactical'?decideTacticalAction(copy,profile,tacticalMemory):decideNextAction(copy,profile,strategy,combatSteps,policyOptions);rc=copy.run?.combat?._rcs??null;
    if(action.type==='__stateResult'){
      const bought=state.run.shopStock.find(i=>!i.sold&&action.nextState.run.shopStock.find(a=>a.id===i.id)?.sold);
      action=bought?{type:'buyShopItem',itemId:bought.id}:{type:'leaveShop'};
    }
    if(route==='main'&&action.type==='chooseNode'){
      const selected=state.run.nodeChoices.find(n=>n.id===action.nodeId);
      if(selected.type==='side')action={type:'chooseNode',nodeId:state.run.nodeChoices.find(n=>n.type==='main').id};
    }
    if(reward==='unseenRelics'&&action.type==='chooseReward'){
      const unseen=state.run.rewards.find(r=>r.type==='relic'&&!state.meta.collectedRelics?.includes(r.value));
      if(unseen)action={type:'chooseReward',rewardId:unseen.id};
    }
    if(!commit(action))break;
  }
  stats.phases=[...stats.phases];for(const k of ['offered','acquired','played'])stats[k]=[...stats[k]].sort();
  stats.deck=state.run.deck.map(c=>c.cardId);
  stats.deckStyles=stats.deck.reduce((acc,id)=>{const style=cards[id]?.style||'none';acc[style]=(acc[style]||0)+1;return acc;},{});
  return {state,journal,stats,timedOut:state.phase!=='gameOver',invalidStart:false,won:!!state.run.goal?.completedBy,bossWon:state.run.goal?.completedBy==='boss',floor:state.run.floor};
}
