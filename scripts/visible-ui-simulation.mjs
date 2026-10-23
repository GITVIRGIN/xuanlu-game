import {relicTextForRun} from '../src/ui/relicText.js';
import {createProfilePolicy as createResourceCompletePolicy} from './profile-policy.mjs';
import {usesC7Rhythm,usesC8Rules,usesC8P1Rules} from '../src/core/difficulties.js';
import {canExchangeCard,canRetainCard,exchangeableUnretained} from '../src/core/hand-rhythm.js';
import {createRhythmPolicy} from './rhythm-visible-policy.mjs';
import {cards,relics,shopItems,styleInfo} from '../src/core/data.js';
import {cardDefinitionForRun} from '../src/core/card-definition.js';
import {effectiveCardCost,cardMythBoost} from '../src/core/myth.js';
import {previewEnemyIntent,effectiveMaxEnergy} from '../src/core/combat.js';
import {combatStatusItems} from '../src/ui/statusPresentation.js';
import {shopItemForRun} from '../src/core/shop.js';
import {shopAvailability} from '../src/ui/shopAvailability.js';
import {previewRelicVitals} from '../src/ui/relicRewardPreview.js';
import {previewCombatEntry} from '../src/ui/entryPreview.js';
import {MIN_DECK_SIZE,UNDELETABLE_CARD_IDS} from '../src/core/types.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {createVisiblePolicy} from './visible-ui-policy.mjs';
const rank=d=>{const e=d.effects||[];if(e.some(x=>x.type==='block'||x.type==='shellReflect'||x.status==='ward'))return 0;if(e.some(x=>x.type==='damage'||x.type==='execute'))return 1;if(e.some(x=>['status','amplifyDebuffs','thunderMark','bleedSiphon'].includes(x.type)))return 2;if(e.some(x=>['draw','gainEnergy','recoverDiscard'].includes(x.type)))return 3;if(e.some(x=>['heal','cleanse'].includes(x.type)))return 4;return 5;};
const sort=instances=>[...instances].sort((a,b)=>rank(cards[a.cardId])-rank(cards[b.cardId])||cards[a.cardId].cost-cards[b.cardId].cost||cards[a.cardId].name.localeCompare(cards[b.cardId].name,'zh-Hans'));
const status=(r,items,uid)=>Object.fromEntries(combatStatusItems(items,r,uid).map(s=>[s.id,s.stacks]));
function projectCard(i,r,index,hand=false){const base=cards[i.cardId],d=cardDefinitionForRun(r,base),cost=hand?effectiveCardCost(r,base).cost:Math.max(0,d.cost-(d.energyDiscount||0)),boost=cardMythBoost(r,base);return {index,uid:i.uid,id:d.id,name:d.name,body:d.text,text:[d.name,d.text,styleInfo[d.style]?.label,...(d.fusionStyles||[]).map(s=>styleInfo[s]?.label)].join(' '),rarity:{common:'common',rare:'uncommon',epic:'rare',legendary:'legendary'}[d.rarity],cost,printedCost:d.cost,boost:boost.active?boost.numericBonus:0,disabled:hand&&(cost>r.energy||d.id==='meditate'&&r.energy>=effectiveMaxEnergy(r)),discard:hand&&(usesC7Rhythm(r)?canExchangeCard(r,i.uid).ok:!r.combat.flags.discardedThisTurn&&!r.pendingChoice),retain:hand&&canRetainCard(r,i.uid),retained:hand&&(r.combat.flags.retainedCardUids??[]).includes(i.uid)};}
export function projectVisibleState(state,selectedUid){
 const r=state.run,c=r.combat;
 const enemies=(c?.enemies||[]).map((e,index)=>{const s=status(r,e.statuses,e.uid),intent=previewEnemyIntent(r,e),controlled=s.stun>0||s.chaos>0||s.bind>0;return {index,uid:e.uid,name:e.name,hp:[e.hp,e.maxHp],block:e.block||0,selected:e.uid===selectedUid,statusMap:s,anchor:c?.flags.trueMartialFormation?.anchorUid===e.uid&&e.hp>0,followup:controlled?null:intent?.followup||null,intent:controlled?'受控空过':String(e.intent?.text??'').replace(/\s*\d+\s*$/,'').trim()+' '+(intent?.type==='attack'?intent.expectedDamage:intent?.type==='block'?intent.value:intent?.stacks??0),intentType:intent?.type==='status'?e.intent.status:intent?.type||e.intent?.type,attack:!controlled&&intent?.type==='attack'?intent.expectedDamage:0};});
 const cardsFor=(items,hand=false)=>{
  // The live UI keeps arrivals at the front. Sorting the hand by role changed
  // tie-breaks in source diagnostics and no longer represented that UI.
  const order=c?.flags.handDisplayOrder,byId=new Map(items.map(i=>[i.uid,i]));
  const ordered=hand&&usesC8P1Rules(r)?[...(order??[]).filter(id=>byId.has(id)).map(id=>byId.get(id)),...items.filter(i=>!order?.includes(i.uid))]:sort(items);
  return ordered.map((i,index)=>projectCard(i,r,index,hand));
 };
 const rewards=(r.rewards||[]).filter(x=>x.type==='card').map((x,index)=>({...projectCard({cardId:x.value},r,index),rewardId:x.id}));
 const rewardPreview=x=>{
  const vitals=x.type==='relic'?previewRelicVitals(r,x):x.type==='heal'?{hp:Math.min(r.maxHp,r.hp+x.value),maxHp:r.maxHp}:null;
  if(!vitals)return {};
  const entry=r.trueMartial?previewCombatEntry(state,{...vitals,...(x.type==='relic'?{relic:x.value}:{})}):null;
  return {...vitals,hpAfter:vitals.hp,maxHpAfter:vitals.maxHp,...(entry?{entryPreviewed:true,entryHpAfter:entry.hp,entryFatal:entry.fatal}:{})};
 };
 const otherRewards=(r.rewards||[]).filter(x=>x.type!=='card').map((x,index)=>({index,rewardId:x.id,type:x.type,relicId:x.type==='relic'?x.value:null,bloodSacrifice:!!x.bloodSacrifice,text:x.type==='relic'?[x.label||relics[x.value].name,x.text||relicTextForRun(r,x.value)].join(' '):x.type==='heal'?`回复 ${x.value} 点生命`:x.type==='gold'?`获得 ${x.value} 金`:x.type==='specialFragment'?'异兆 玄箓残片':'剔牌 '+(x.label||'斩念')+' '+(x.text||''),disabled:false,...rewardPreview(x)}));
 const purgeFilter=typeof r.pendingPurge==='object'?r.pendingPurge?.filter:r.pendingPurge;
 const purgeCards=r.pendingPurge?cardsFor(r.deck).map(card=>({...card,disabled:r.deck.length<=MIN_DECK_SIZE||cards[card.id].undeletable||cards[card.id].isCurse||UNDELETABLE_CARD_IDS.has(card.id)||purgeFilter==='basic'&&!['strike','guard','yellowCharm','meditate'].includes(card.id)})):[];
 const choice=r.pendingChoice;
 const nextEntry=r.trueMartial&&['route','reward','shop'].includes(state.phase)?previewCombatEntry(state):null;
 const entryView=nextEntry?{entry:'下一战入场预览',entryHp:nextEntry.hp,entryFatal:nextEntry.fatal}:{};
 const specialGoal=r.goal?.special?.active?{fragments:r.goal.special.fragments??0,required:r.goal.special.requiredFragments??2}:null;
 const recoveryCards=choice?.type==='discardPick'?cardsFor(c.discardPile.filter(i=>i.uid!==choice.sourceUid&&!(choice.excludeStyles||[]).includes(cards[i.cardId].style))):[];
 return {...entryView,specialGoal,rollsRemaining:Math.max(0,(r.rollsMax??3)-(r.rollsUsed??0)),rhythm:usesC7Rhythm(r)?{harvested:c?.flags.bloodHarvestTargets??[],kept:c?.flags.retainedCardUids??[],exchangeCount:exchangeableUnretained(r).length,baseEnergy:effectiveMaxEnergy(r)-(c?.flags.energyBankBonus??0)}:null,phase:state.phase,floor:r.floor,turn:c?.turn||0,hp:[r.hp,r.maxHp],energy:[r.energy,effectiveMaxEnergy(r)],block:c?.block||0,gold:r.gold,deck:[r.deck.length,r.deckLimit],statusMap:status(r,r.statuses,'player'),enemies,hand:c?cardsFor(c.hand,true):[],rewards,otherRewards,purge:!!r.pendingPurge,purgeCards,recovery:choice?.type==='discardPick',recoveryCards,routes:(r.nodeChoices||[]).map((n,index)=>({index,id:n.id,kind:'route-'+n.type})),shop:(r.shopStock||[]).map((s,index)=>({index,id:s.id,name:shopItems[s.id].name,text:shopItemForRun(r,s.id).name+' '+shopItemForRun(r,s.id).text,disabled:!shopAvailability(state,s).canBuy})),knownDeckCounts:r.deck.reduce((m,i)=>(m[i.cardId]=(m[i.cardId]||0)+1,m),{}),knownRelicIds:[...r.relics]};
}
export function simulateVisiblePolicy({initialState,seed,profile,mode='costAware',maxActions=10000,rulesVersion,observe=null,policyOptions={},policyFactory=createResourceCompletePolicy}){
 let result=executeGameCommand(initialState,{type:'martialSelect'}),state=result.state;
 if(!result.accepted)throw new Error('True Martial unlock rejected');
 result=executeGameCommand(state,{type:'startTrueMartial',style:profile,seed},rulesVersion?{startRulesVersion:rulesVersion}:{});state=result.state;if(!result.accepted)throw new Error('Start rejected');
 const policy=policyFactory({difficulty:'trueMartial',profile,mode,mature:true,c8:usesC8Rules(state.run),c8p1:usesC8P1Rules(state.run),rulesVersion:state.run.rulesVersion,...policyOptions});let selectedUid=null,actions=2,targetChanges=0,sacrifices=0,stalled=0;const rejections=[];
 while(state.phase!=='gameOver'&&actions+targetChanges<maxActions){
  if(!state.run.combat?.enemies.some(e=>e.uid===selectedUid&&e.hp>0))selectedUid=state.run.combat?.enemies.find(e=>e.hp>0)?.uid||null;
  const view=projectVisibleState(state,selectedUid),d=policy.decide(view);let action;
  if(d.kind==='target'){selectedUid=d.enemy.uid;targetChanges++;continue;}
  if(d.kind==='route')action={type:'chooseNode',nodeId:view.routes[d.index].id};
  if(d.kind==='cardReward')action={type:'chooseReward',rewardId:view.rewards[d.index].rewardId};
  if(d.kind==='otherReward'){action={type:'chooseReward',rewardId:view.otherRewards[d.index].rewardId};if(d.other.bloodSacrifice)sacrifices++;}
  if(d.kind==='reroll')action={type:'rollRewards'};
  if(d.kind==='skipReward')action={type:'skipReward'};
  if(d.kind==='buy')action={type:'buyShopItem',itemId:view.shop[d.index].id};
  if(d.kind==='leaveShop')action={type:'leaveShop'};
  if(d.kind==='purge')action={type:'confirmPurge',cardUid:view.purgeCards[d.index].uid};
  if(d.kind==='completePurge')action={type:'confirmPurge'};
  if(d.kind==='recover')action={type:'pickDiscardCard',cardUid:view.recoveryCards[d.index].uid};
  if(d.kind==='skipRecovery')action={type:'cancelDiscardPick'};
  if(d.kind==='play')action={type:'playCard',cardUid:view.hand[d.index].uid,targetUid:d.enemy.uid};
  if(d.kind==='retain')action={type:'toggleRetainCard',cardUid:view.hand[d.index].uid};
  if(d.kind==='discard')action={type:'discardHandCard',cardUid:view.hand[d.index].uid};
  if(d.kind==='exchangeAll')action={type:'exchangeUnretained'};
  if(d.kind==='endTurn')action={type:'endTurn'};
  if(!action)throw new Error('Unmapped decision '+d.kind);
  const beforeState=state;
  const before=JSON.stringify([state.phase,state.run.hp,state.run.gold,state.run.combat?.hand,state.run.combat?.block,state.run.pendingPurge,state.run.pendingChoice,state.run.combat?.flags.retainedCardUids]);
  result=executeGameCommand(state,action);if(!result.accepted){rejections.push({action,reason:result.rejection});break;}
  observe?.(beforeState,action,result.state);
  const after=projectVisibleState(result.state,selectedUid);policy.commit(d,view,after);state=result.state;actions++;
  const next=JSON.stringify([state.phase,state.run.hp,state.run.gold,state.run.combat?.hand,state.run.combat?.block,state.run.pendingPurge,state.run.pendingChoice,state.run.combat?.flags.retainedCardUids]);
  stalled=before===next?stalled+1:0;if(stalled>5)throw new Error('No-progress policy cycle');
  if(state.run.combat)state.run.combat.log=[];
 }
 return {state,won:!!state.run.goal?.completedBy,floor:state.run.floor,actions,targetChanges,sacrifices,maxHp:state.run.maxHp,error:state.phase!=='gameOver'||rejections.length>0,rejections};
}

