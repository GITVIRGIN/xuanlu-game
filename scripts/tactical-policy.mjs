// Deterministic, bounded policy. Reads visible hand, deck composition, statuses,
// announced intent and known discard choices. Never selects from future draws.
import {cards} from '../src/core/data.js';
import {cardDefinitionForRun} from '../src/core/card-definition.js';
import {effectiveCardCost} from '../src/core/myth.js';
import {previewEnemyIntent} from '../src/core/combat.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {usesC7Rhythm} from '../src/core/difficulties.js';
import {canExchangeCard} from '../src/core/hand-rhythm.js';
import {statusStacks as stacks} from '../src/core/status.js';
import {effectiveMaxEnergy,tribulationDamageForRun,THUNDER_TRIBULATION_THRESHOLD,THUNDER_FIRE_MARK_DAMAGE} from '../src/core/rules.js';
import {decideNextAction,rewardScore} from './sim-ai.mjs';

export const TACTICAL_POLICY_VERSION='visible-tactical-4-relic-cost';
const live=run=>(run.combat?.enemies||[]).filter(e=>e.hp>0);
const sumHp=run=>live(run).reduce((s,e)=>s+e.hp,0);
const sumBlock=run=>live(run).reduce((s,e)=>s+Math.max(0,e.block),0);
const effects=(run,card)=>cardDefinitionForRun(run,card).effects||[];
const has=(run,id)=>run.trueMartial&&run.relics.includes(id);
// Only public counts are used. The played card itself can return through a
// shuffle, but recycling it is not new hand access when both piles are empty.
const drawAccess=(run,count)=>Math.min(count,Math.max(0,run.handLimit-run.combat.hand.length+1),run.combat.drawPile.length+run.combat.discardPile.length);
const actionKey=action=>`${action.cardUid}:${action.targetUid??''}`;
function visibleStateKey(run){
 // This is the observed state before acting, never a hypothetical future hand.
 // Logs, RNG and hidden draw identities/order cannot influence cycle detection.
 const c=run.combat;
 return JSON.stringify([run.hp,run.maxHp,run.energy,run.statuses,c.block,c.flags,
  c.hand.map(i=>[i.uid,i.cardId]).sort((a,b)=>a[0].localeCompare(b[0])),
  c.drawPile.length,c.discardPile.map(i=>[i.uid,i.cardId]),
  c.enemies.map(e=>[e.uid,e.hp,e.block,e.statuses,e.controlBreak,previewEnemyIntent(run,e)])]);
}
const roleCounts=run=>{
 const count={defense:0,draw:0,heal:0,setup:0};
 for(const i of run.deck){const e=effects(run,cards[i.cardId]);
  if(e.some(x=>['block','doubleBlock'].includes(x.type)))count.defense++;
  if(e.some(x=>['draw','recoverDiscard'].includes(x.type)))count.draw++;
  if(e.some(x=>['heal','bleedSiphon'].includes(x.type)))count.heal++;
  if(e.some(x=>['bleed','poison','burn','battleIntent'].includes(x.status)||x.type==='thunderMark'))count.setup++;
 }return count;
};

// Conservative incoming HP exposure from currently announced actions. No enemy
// RNG, next-turn intent, hidden pile order or exact future chaos target is read.
function exposure(run){
 if(!run.combat)return 0;
 let block=run.combat.block,ward=stacks(run,'ward'),loss=0;
 const shield=stacks(run,'blockShield')>0;
 for(const e of live(run)){
  const burn=stacks(e,'burn'),bleed=stacks(e,'bleed');
  if(burn+bleed>=e.hp+e.block)continue;
  const p=previewEnemyIntent(run,e);
  const disabled=stacks(e,'stun')>0||stacks(e,'chaos')>0||stacks(e,'bind')>0&&p?.type!=='block';
  if(disabled||p?.type!=='attack')continue;
  let damage=p.expectedDamage;const w=Math.min(ward,damage);ward-=w;damage-=w;
  const b=Math.min(block,damage);damage-=b;if(!shield)block-=b;loss+=damage;
 }
 // Player DOT resolves on the next player turn and may bypass an empty defence.
 const dot=stacks(run,'bleed')+stacks(run,'burn')+stacks(run,'poison');
 return loss+Math.max(0,dot-Math.max(0,block-1));
}
function potential(run){
 let value=0;
 for(const e of live(run)){
  const poison=stacks(e,'poison'),bleed=stacks(e,'bleed'),burn=stacks(e,'burn');
  const poisonMult=has(run,'venomScripture')?2:1;
  value+=Math.min(e.hp,poison*poisonMult*1.65+bleed*1.4+burn*.9)*.65;
  const marks=stacks(e,'thunderMark'),fire=stacks(e,'thunderFireMark');
  value+=Math.min(e.hp,marks/THUNDER_TRIBULATION_THRESHOLD*(tribulationDamageForRun(run)+fire*THUNDER_FIRE_MARK_DAMAGE))*.55;
  if(stacks(e,'brittle')>0)value+=8;
 }
 const shellPayoff=run.deck.some(i=>effects(run,cards[i.cardId]).some(e=>e.type==='shellReflect'));
 const block=run.combat?.block||0;
 value+=Math.min(120,block)*(shellPayoff?.28:.08);
 value+=stacks(run,'battleIntent')*.65+stacks(run,'spirit')*1.9;
 return value;
}
function cheapValue(run,card,target){
 let score=0,damage=0,selfLoss=0,healing=0;
 const cardEffects=effects(run,card),targets=target?[target]:live(run);
 for(const e of cardEffects){
  const n=e.value??e.stacks??0,es=e.target==='allEnemies'?live(run):e.target==='self'?[]:targets.slice(0,1);
  if(e.type==='loseHp')selfLoss+=n;
  if(e.type==='heal')healing+=n;
  if(e.type==='bleedSiphon'){
   const total=es.reduce((s,t)=>s+stacks(t,'bleed'),0);healing+=Math.floor(total/(e.ratio??3))*(has(run,'asuraHeart')?2:1);
  }
  if(e.type==='block')score+=n*(exposure(run)>0?1.1:.3);
  if(e.type==='doubleBlock')score+=(run.combat.block||0)*.55;
  if(e.type==='draw')score+=drawAccess(run,n)*5;
  if(e.type==='gainEnergy')score+=Math.min(n,Math.max(0,effectiveMaxEnergy(run)-run.energy+effectiveCardCost(run,card).cost))*8;
  if(e.type==='recoverDiscard')score+=Math.min(n,run.combat.discardPile.filter(i=>!(e.excludeStyles||[]).includes(cards[i.cardId].style)).length)*5;
  for(const t of es){
   if(e.type==='damage'){
    const raw=n+(card.style==='physical'?stacks(run,'battleIntent'):0);
    damage+=Math.max(0,raw-t.block);score+=Math.min(t.block,raw)*.6;
   }
   if(e.type==='execute')damage+=t.hp<t.maxHp*.5?n*2:n;
   if(e.type==='shellReflect')damage+=(run.combat.block||0)*(e.ratio??.5);
   if(e.type==='poisonBurst')damage+=stacks(t,'poison')*(has(run,'venomScripture')?2:1);
   if(e.type==='thunderMark'||e.status==='thunderMark'){
    const added=e.stacks??e.value??0,m=stacks(t,'thunderMark');
    damage+=Math.floor((m+added)/8)*tribulationDamageForRun(run);score+=added*2;
   }
   if(e.type==='status'&&['poison','bleed','burn'].includes(e.status))score+=n*1.7;
   if(e.type==='status'&&['bind','chaos','stun'].includes(e.status)&&!t.controlBreak?.active)score+=Math.min(n,3)*(previewEnemyIntent(run,t)?.expectedDamage||3);
   if(e.type==='amplifyDebuffs')score+=n*(e.statuses||['poison','bleed','burn','thunderMark']).filter(id=>stacks(t,id)>0).length*1.5;
  }
  if(e.status==='battleIntent'||e.status==='spirit')score+=n*2;
 }
 if(selfLoss>=run.hp)return -Infinity;
 score+=damage+Math.min(healing,run.maxHp-run.hp+selfLoss)*(run.hp/run.maxHp<.4?4:1.6)-selfLoss*2;
 return score-effectiveCardCost(run,card).cost*1.5;
}
function candidates(state,known,alreadyTried=new Set()){
 const run=state.run;if(state.phase!=='combat'||run.pendingChoice)return [];
 const choices=[],definitions=new Set();
 for(const i of run.combat.hand){
  if(!known.has(i.uid))continue;
  const c=cards[i.cardId],cost=effectiveCardCost(run,c).cost;
  if(cost>run.energy||c.id==='meditate'&&run.energy>=effectiveMaxEnergy(run))continue;
  const enemyTarget=effects(run,c).some(e=>e.target==='enemy');
  for(const t of enemyTarget?live(run):[null]){
   const action={type:'playCard',cardUid:i.uid,targetUid:t?.uid??null},definition=`${c.id}:${t?.uid??''}`;
   if(alreadyTried.has(actionKey(action))||definitions.has(definition))continue;
   definitions.add(definition);
   const value=cheapValue(run,c,t);
   if(Number.isFinite(value))choices.push({action,value,card:c});
  }
 }
 return choices.sort((a,b)=>b.value-a.value||a.action.cardUid.localeCompare(b.action.cardUid)||(a.action.targetUid||'').localeCompare(b.action.targetUid||'')).slice(0,5);
}
function stateValue(before,after,known,drawCredit=0){
 const b=before.run,a=after.run;
 if(a.hp<=0)return -1e8;
 if(after.phase!=='combat')return 1e6+(a.hp-b.hp)*5;
 const hpWeight=b.hp/b.maxHp<.35?5:3;
 const beforeRisk=exposure(b),risk=exposure(a);
 const lethalPenalty=risk>=a.hp?5000+20*(risk-a.hp):0;
 const delta=(sumHp(b)-sumHp(a))*1.3+(sumBlock(b)-sumBlock(a))*.8+(a.hp-b.hp)*hpWeight+(beforeRisk-risk)*2.8-lethalPenalty;
 // New drawn identities are deliberately excluded from lookahead and hand score.
 return delta+(potential(a)-potential(b))+(a.energy-b.energy)*1.1+drawCredit*4;
}
function combatAction(state,memory){
 // History text does not affect rules or this policy. Omit it from hypothetical
 // copies so exploring legal choices does not repeatedly copy an entire log.
 state={...state,run:{...state.run,combat:{...state.run.combat,log:[]}}};
 const run=state.run,turnKey=`${run.floor}:${run.currentNode?.id}:${run.combat.turn}`;
 if(memory.turnKey!==turnKey){memory.turnKey=turnKey;memory.actions=0;memory.triedByVisibleState=new Map();}
 if(++memory.actions>60)return {type:'endTurn',simReason:'boundedTurnBudget'};
 const visibleKey=visibleStateKey(run),tried=memory.triedByVisibleState.get(visibleKey)||new Set();
 const known=new Set(run.combat.hand.map(i=>i.uid)),initialRisk=exposure(run),ranked=[];
 for(const option of candidates(state,known,tried)){
  const r=executeGameCommand(state,option.action);if(!r.accepted)continue;
  const drawCredit=drawAccess(run,effects(run,option.card).filter(e=>e.type==='draw').reduce((s,e)=>s+(e.value||0),0));
  const one=stateValue(state,r.state,known,drawCredit);let score=one;
  // Two visible-card ordering alternatives. All future draw identities ignored.
  if(r.state.phase==='combat'&&!r.state.run.pendingChoice){
   const remainingKnown=new Set([...known].filter(uid=>uid!==option.action.cardUid));
   for(const second of candidates(r.state,remainingKnown).slice(0,2)){
    const rr=executeGameCommand(r.state,second.action);if(!rr.accepted)continue;
    score=Math.max(score,stateValue(state,rr.state,known,drawCredit)*.95);
   }
  }
  ranked.push({...option,score,one});
 }
 ranked.sort((a,b)=>b.score-a.score||b.one-a.one);
 const best=ranked[0];
 if(best&&(best.score>-.2||initialRisk>=run.hp)){
  tried.add(actionKey(best.action));memory.triedByVisibleState.set(visibleKey,tried);
  return {...best.action,simReason:'visibleTactical'};
 }
 const replaceable=run.combat.hand.filter(i=>usesC7Rhythm(run)?canExchangeCard(run,i.uid).ok:!run.combat.flags.discardedThisTurn);
 if(replaceable.length){
  const lowest=replaceable.map(i=>({i,v:cheapValue(run,cards[i.cardId],live(run)[0]||null)-effectiveCardCost(run,cards[i.cardId]).cost*3})).sort((a,b)=>a.v-b.v)[0];
  return {type:'discardHandCard',cardUid:lowest.i.uid,simReason:'replaceIdleCard'};
 }
 return {type:'endTurn',simReason:'visibleTacticalEnd'};
}
function rewardAction(state,profile,relicMode="costAware"){
 const run=structuredClone(state.run),roles=roleCounts(run);
 const ranked=run.rewards.map(reward=>{
  let score=rewardScore(run,reward,profile,relicMode);
  if(reward.type==='heal')score+=Math.min(Number(reward.value)||0,run.maxHp-run.hp)*(run.hp/run.maxHp<.55?4:1);
  if(reward.type==='card'){
   const c=cards[reward.value],es=effects(run,c),same=run.deck.filter(i=>i.cardId===c.id).length;
   if(!c.fusionStyles&&!c.heavenlyTrigger){
    if(es.some(e=>['block','doubleBlock'].includes(e.type))&&roles.defense<3)score+=35;
    if(es.some(e=>['heal','bleedSiphon'].includes(e.type))&&roles.heal===0)score+=35;
    if(es.some(e=>['draw','recoverDiscard'].includes(e.type))&&roles.draw<2)score+=25;
    if(c.style===profile)score+=18;
    if(same>=2)score-=same*16;
    const hpCost=es.filter(e=>e.type==='loseHp').reduce((s,e)=>s+(e.value||0),0);
    if(hpCost&&run.hp<12&&roles.heal===0)score-=50;
   }
  }
  return {reward,score};
 }).sort((a,b)=>b.score-a.score);
 return ranked[0]&&(relicMode==='legacy'||ranked[0].score>0)?{type:'chooseReward',rewardId:ranked[0].reward.id,simReason:'adaptiveRoles'}:{type:'skipReward'};
}
export function decideTacticalAction(state,profile,memory={}){
 if(state.run?.pendingChoice||state.run?.pendingPurge)return decideNextAction(structuredClone(state),profile,'styleAware',0,{relicMode:memory.relicMode});
 if(state.phase==='combat')return combatAction(state,memory);
 if(state.phase==='reward')return rewardAction(state,profile,memory.relicMode);
 return decideNextAction(structuredClone(state),profile,'styleAware',0,{relicMode:memory.relicMode});
}
