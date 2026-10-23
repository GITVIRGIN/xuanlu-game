import {createVisiblePolicy} from './visible-ui-policy.mjs';
import {scoreRelicOption} from './relic-decision-policy.mjs';
// New decisions use only displayed cards, piles, costs, statuses and past actions.
export function createRhythmPolicy(options={}){
 const p=createVisiblePolicy(options),estimate=p.estimate,decide=p.decide,rewardScore=p.rewardScore,otherScore=p.otherScore;
 p.estimate=function(c,v,e){const out=estimate.call(this,c,v,e);if(v.rhythm&&c.id==='bloodFang')out.heal=(e?.statusMap.bleed??0)>=6&&!v.rhythm.harvested.includes(e.uid)?6:0;return out;};
 p.rewardScore=function(c,v){const value=rewardScore.call(this,c,v);return v.rhythm&&c.id==='bloodFang'?value-30*Math.max(0,this.memory.deckCounts.bloodFang??0):value;};
 p.otherScore=function(r,v){
  if(v.rhythm&&r.entryFatal)return -10000;
  if(v.rhythm&&r.relicId)return scoreRelicOption({hp:v.hp[0],maxHp:v.hp[1],floor:v.floor,rulesVersion:'four-difficulty-c7',trueMartial:true,relics:this.memory.relicIds},{value:r.relicId,bloodSacrifice:r.bloodSacrifice},this.features(),this.mode);
  return otherScore.call(this,r,v);
 };
 p.decide=function(v){
  const decision=decide.call(this,v);
  if(!v.rhythm||v.phase!=='combat'||!['endTurn','discard'].includes(decision.kind)||v.recovery)return decision;
  const live=v.enemies.filter(e=>e.hp[0]>0),selected=v.hand.filter(c=>c.retained);
  if(!live.length)return decision;
  const nextEnergy=(v.rhythm.baseEnergy??v.energy[1])+(v.energy[0]>0?1:0),next={...v,energy:[nextEnergy,nextEnergy]};
  const ranked=v.hand.map(c=>({card:c,score:Math.max(...live.map(e=>this.score({...c,disabled:false},next,e)))})).sort((a,b)=>b.score-a.score);
  const desired=ranked.filter(x=>x.score>0).slice(0,2).map(x=>x.card),wanted=new Set(desired.map(c=>c.uid));
  const release=selected.find(c=>!wanted.has(c.uid));if(release)return {kind:'retain',index:release.index,card:release};
  const keep=desired.find(c=>!c.retained&&c.retain);if(keep)return {kind:'retain',index:keep.index,card:keep};
  if(v.rhythm.exchangeCount>0)return {kind:'exchangeAll'};
  return {kind:'endTurn'};
 };
 return p;
}
