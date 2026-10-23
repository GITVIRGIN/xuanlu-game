import {createOrdinaryVisiblePolicy} from './ordinary-visible-policy.mjs';
import {createRhythmPolicy} from './rhythm-visible-policy.mjs';
export const RESOURCE_POLICY_VERSION='visible-resource-complete-1-rerolls';
export function createResourceCompletePolicy({difficulty='regular',...options}={}){
 const policy=(difficulty==='trueMartial'?createRhythmPolicy:createOrdinaryVisiblePolicy)(options),decide=policy.decide;
 policy.decide=function(view){
  const choice=decide.call(this,view),remaining=view.rollsRemaining??0;
  if(view.phase!=='reward'||view.purge||remaining<=0||!view.rewards.length||!['cardReward','otherReward','skipReward'].includes(choice.kind))return choice;
  const healing=choice.kind==='otherReward'&&/(?:回复|恢复)\s*\d+\s*(?:点)?生命/.test(choice.other?.text??'');
  if(healing&&view.hp[0]<view.hp[1]*.65)return choice;
  const chosen=choice.kind==='cardReward'?this.rewardScore(choice.card,view):choice.kind==='otherReward'?this.otherScore(choice.other,view):-1000;
  if(chosen>=1000)return choice;
  const reserve=view.floor<6?2:view.floor<12?1:0;
  const threshold=difficulty==='trueMartial'?(view.floor<7?65:view.floor<15?105:140):(view.floor<7?35:view.floor<12?55:75);
  if((view.entryFatal&&!healing)||remaining>reserve&&(choice.kind==='skipReward'||chosen<threshold))return {kind:'reroll',score:chosen,reason:view.entryFatal?'avoid-fatal-entry':'seek-build-improvement',review:{remaining,reserve,threshold,chosen,declined:choice.kind}};
  return choice;
 };
 return policy;
}
