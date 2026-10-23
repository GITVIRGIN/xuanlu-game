import {usesC7Rhythm,locksExchangeReplacements} from './difficulties.js';
export function canExchangeCard(run,uid){
 const c=run?.combat;
 if(!c||!c.hand.some(i=>i.uid===uid)||run.pendingChoice)return {ok:false,code:'unknownHandCard',text:'当前无法换这张牌。'};
 if((c.flags.exchangedCardUids??[]).includes(uid))return {ok:false,code:'cardAlreadyExchanged',text:'这张牌本回合已经换过，抽回来也不能再换。'};
 if(locksExchangeReplacements(run)&&(c.flags.exchangeReplacementUids??[]).includes(uid))return {ok:false,code:'exchangeReplacementLocked',text:'这张牌是主动换牌补进来的，本回合不能再换；仍可出牌或留到下回合。'};
 if(!c.drawPile.length)return {ok:false,code:'exchangeDrawPileEmpty',text:'抽牌堆已空；换牌不会触发洗牌，普通抽牌仍可洗牌。'};
 return {ok:true};
}
export function canRetainCard(run,uid){
 const c=run?.combat,selected=c?.flags.retainedCardUids??[];
 return usesC7Rhythm(run)&&!!c?.hand.some(i=>i.uid===uid)&&!run.pendingChoice&&(selected.includes(uid)||selected.filter(id=>c.hand.some(i=>i.uid===id)).length<2);
}
export function exchangeableUnretained(run){
 if(!usesC7Rhythm(run)||!run.combat)return [];
 const kept=new Set(run.combat.flags.retainedCardUids??[]);
 return run.combat.hand.filter(i=>!kept.has(i.uid)&&canExchangeCard(run,i.uid).ok).slice(0,run.combat.drawPile.length).map(i=>i.uid);
}
export function toggleRetainCard(state,uid){
 if(!canRetainCard(state.run,uid))return state;
 const c=state.run.combat,current=(c.flags.retainedCardUids??[]).filter(id=>c.hand.some(i=>i.uid===id));
 c.flags.retainedCardUids=current.includes(uid)?current.filter(id=>id!==uid):[...current,uid];
 return state;
}
export function prepareRhythmEndTurn(state){
 const r=state.run,c=r.combat,selected=new Set(c.flags.retainedCardUids??[]);
 const kept=c.hand.filter(i=>selected.has(i.uid)).slice(0,2),keptIds=new Set(kept.map(i=>i.uid));
 c.discardPile.push(...c.hand.filter(i=>!keptIds.has(i.uid)));c.hand=kept;
 c.flags.bankedEnergy=Math.min(1,Math.max(0,r.energy));
 c.log.push(`收手：保留 ${kept.length} 张，其余进入弃牌堆；蓄能 ${c.flags.bankedEnergy}，仅供下一回合。`);
}
export function beginRhythmTurn(state){
 const c=state.run.combat;
 c.flags.energyBankBonus=Math.min(1,c.flags.bankedEnergy??0);c.flags.bankedEnergy=0;
 if(locksExchangeReplacements(state.run))c.flags.exchangeReplacementUids=[];
 c.flags.retainedCardUids=[];c.flags.exchangedCardUids=[];c.flags.bloodHarvestTargets=[];
}
