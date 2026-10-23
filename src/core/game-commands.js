import { canExchangeCard, canRetainCard, exchangeableUnretained } from "./hand-rhythm.js";
import { usesC7Rhythm } from "./difficulties.js";
import { effectiveMaxEnergy } from "./rules.js";
import { cards, shopItems, trueMartialDecks } from './data.js';
import { effectiveCardCost } from './myth.js';
import { isTrueMartialUnlocked } from './state.js';

const ALL_PHASES=['home','route','combat','reward','shop','gameOver','martialSelect'];
export const ACTION_PHASES=Object.freeze({
  startRun:['home','gameOver'],startRegular:['home','gameOver'],startHard:['home','gameOver'],
  martialSelect:['home','gameOver'],cancelMartial:['martialSelect'],startTrueMartial:['martialSelect'],
  abandonRun:['route','combat','reward','shop'],playCard:['combat'],endTurn:['combat'],discardHandCard:['combat'],toggleRetainCard:['combat'],exchangeUnretained:['combat'],
  pickDiscardCard:['combat'],cancelDiscardPick:['combat'],chooseNode:['route'],
  buyShopItem:['shop'],leaveShop:['shop'],chooseReward:['reward'],skipReward:['reward'],rollRewards:['reward'],
  buyTalent:['home','gameOver'],confirmPurge:ALL_PHASES,reset:ALL_PHASES,
});
export const START_ACTIONS=Object.freeze(['startRun','startRegular','startHard','startTrueMartial']);
const reject=(code,text=null,channel='message')=>({ok:false,code,feedback:text?{text,channel}:null});
const allow={ok:true,code:null,feedback:null};

// Only compatibility/UI boundaries may provide a clock. The command executor
// consumes the completed command, so replay never reads time or global random.
export function completeAction(action,clock=Date.now){
  if(!action||typeof action!=='object'||Array.isArray(action))return action;
  const result={...action};
  if(START_ACTIONS.includes(result.type)&&result.seed===undefined)result.seed=clock();
  return result;
}

export function validateAction(state,action){
  if(!action||typeof action!=='object'||Array.isArray(action)||typeof action.type!=='string')return reject('invalidAction');
  const phases=Object.hasOwn(ACTION_PHASES,action.type)?ACTION_PHASES[action.type]:null;
  if(!phases)return reject('unknownAction');
  // Preserve the published unlock explanation even when called before the picker.
  if(['martialSelect','startTrueMartial'].includes(action.type)&&!isTrueMartialUnlocked(state?.meta))return reject('martialLocked','真武模式尚未解锁。');
  if(!phases.includes(state?.phase))return reject('wrongPhase');
  const run=state.run,type=action.type;
  if(type==='reset')return allow;
  if(START_ACTIONS.includes(type)&&!Number.isSafeInteger(action.seed))return reject('invalidSeed');
  if(type==='martialSelect'||type==='startTrueMartial'){
    if(!isTrueMartialUnlocked(state.meta))return reject('martialLocked','真武模式尚未解锁。');
    if(type==='startTrueMartial'&&!Object.hasOwn(trueMartialDecks,action.style))return reject('invalidStyle','未知真武流派。');
  }
  if(START_ACTIONS.includes(type)||['martialSelect','cancelMartial','buyTalent'].includes(type))return allow;
  if(!run)return reject('missingRun');
  // Historical terminal saves can contain a pending purge. Its existing cleanup
  // branch remains legal; it cannot award rewards or continue the run.
  if(type==='confirmPurge')return run.pendingPurge?allow:reject('noPendingPurge');
  if(run.finished||run.endHandled)return reject('finishedRun');
  if(type==='abandonRun')return allow;
  if(run.pendingPurge)return reject('pendingPurge',type==='leaveShop'?'请先完成当前剔除。':null);
  if(run.pendingChoice&&!['pickDiscardCard','cancelDiscardPick'].includes(type))return reject('pendingChoice',state.phase==='combat'?'先完成当前选择。':null,'combatLog');
  if(type==='exchangeUnretained')return exchangeableUnretained(run).length?allow:reject('noExchangeAvailable','没有可换的未留牌。','combatLog');
  if(type==='chooseNode')return (run.nodeChoices||[]).some(n=>n.id===action.nodeId)?allow:reject('unknownNode');
  if(type==='chooseReward')return (run.rewards||[]).some(r=>r.id===action.rewardId)?allow:reject('unknownReward');
  if(type==='buyShopItem'){
    const item=(run.shopStock||[]).find(i=>i.id===action.itemId);
    if(!item||item.sold||!shopItems[action.itemId])return reject('unknownOrSoldItem');
    if(run.gold<item.price)return reject('insufficientGold','金钱不足。');
  }
  if(['playCard','discardHandCard','toggleRetainCard','endTurn','pickDiscardCard','cancelDiscardPick'].includes(type)){
    const combat=run.combat;if(!combat)return reject('missingCombat');
    if(type==='endTurn')return allow;
    if(type==='pickDiscardCard'||type==='cancelDiscardPick'){
      const choice=run.pendingChoice;
      if(choice?.type!=='discardPick')return reject('noDiscardChoice');
      if(type==='cancelDiscardPick')return allow;
      return combat.discardPile.some(i=>i.uid===action.cardUid&&i.uid!==choice.sourceUid&&!(choice.excludeStyles||[]).includes(cards[i.cardId]?.style))?allow:reject('invalidDiscardPick');
    }
    const inst=combat.hand.find(i=>i.uid===action.cardUid),card=cards[inst?.cardId];
    if(!inst||!card)return reject('unknownHandCard');
    if(type==='toggleRetainCard')return canRetainCard(run,action.cardUid)?allow:reject('retainUnavailable','本回合最多留两张牌。','combatLog');
    if(type==='discardHandCard'&&usesC7Rhythm(run)){const check=canExchangeCard(run,action.cardUid);return check.ok?allow:reject(check.code,check.text,'combatLog');}
    if(type==='discardHandCard')return combat.flags.discardedThisTurn?reject('discardUsed','本回合已主动弃牌。','combatLog'):allow;
    if(card.id==='meditate'&&run.energy>=effectiveMaxEnergy(run))return reject('energyFull','能量已满，调息未生效。','combatLog');
    if(run.energy<effectiveCardCost(run,card).cost)return reject('insufficientEnergy','能量不足。','combatLog');
    if(action.targetUid!=null&&!combat.enemies.some(e=>e.uid===action.targetUid&&e.hp>0))return reject('invalidTarget');
  }
  return allow;
}
