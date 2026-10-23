import {usesC8P8Rules,CURRENT_RULES_VERSION} from '../src/core/difficulties.js';
import {createResourcePressurePolicy} from './resource-pressure-policy.mjs';
export const SUSTAIN_POLICY_VERSION='visible-sustain-8-safe-victory-preparation';
// All projections below use public hand text/definitions, visible resources,
// current enemy blood and already-observed relics. Never draw or sample RNG.
export function createSustainPolicy(options={}){
 const p=createResourcePressurePolicy(options),decide=p.decide,commit=p.commit,exportState=p.exportState;
 p.victoryPlan=options.memory?.policyState?.victoryPlan??null;
 p.specialFragments=options.memory?.policyState?.specialFragments??0;
 p.projectPreparation=function(card,v,enemy,finisher){
  if(card.disabled||card.uid===finisher.uid||card.cost>v.energy[0])return null;
  const def=this.publicDefinition(card.id),effects=def?.effects??[];
  const heals=new Set(['heal','bleedSiphon','bloodHarvest']);
  if(!effects.some(e=>heals.has(e.type)))return null;
  if(effects.some(e=>!['heal','bleedSiphon','bloodHarvest','status','block','gainEnergy'].includes(e.type)||e.type==='status'&&!(e.target==='self'&&['spirit','ward','spikes','blockShield','stasis','battleIntent'].includes(e.status)||e.target==='enemy'&&e.status==='bleed')))return null;
  const post={...v,hp:[...v.hp],energy:[v.energy[0]-card.cost,v.energy[1]],statusMap:{...v.statusMap},hand:v.hand.filter(c=>c.uid!==card.uid)},target={...enemy,hp:[...enemy.hp],statusMap:{...enemy.statusMap}},boost=card.boost??0,asura=options.difficulty==='trueMartial'&&this.hasRelic('修罗心');
  const heal=n=>{post.hp[0]=Math.min(post.hp[1],post.hp[0]+Math.max(0,n));};
  for(const effect of effects){
   if(effect.type==='heal'){if(effect.target!=='self')return null;heal((effect.value??0)+boost);}
   if(effect.type==='bloodHarvest'&&(target.statusMap.bleed??0)>=effect.stacks&&!(v.rhythm?.harvested??[]).includes(target.uid)){target.statusMap.bleed-=effect.stacks;heal(effect.value??0);}
   if(effect.type==='bleedSiphon'){
    const blood=target.statusMap.bleed??0;if(blood>0){heal(Math.floor(blood/Math.max(1,effect.ratio??3))*(asura?2:1)+((effect.value??0)+boost)*(asura&&!usesC8P8Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION})?2:1));if(effect.siphonConsumeRatio>0)target.statusMap.bleed-=Math.ceil(blood*effect.siphonConsumeRatio);if(asura&&effect.asuraConsumeRatio>0)target.statusMap.bleed-=Math.ceil(blood*effect.asuraConsumeRatio);}
   }
   if(effect.type==='status'){
    let gained=(effect.stacks??0)+Math.floor(boost/2);
    if(effect.target==='enemy'){if(this.memory.relicIds.includes('bloodPrisonOath')){gained+=Math.ceil(gained*.5);post.hp[0]=Math.max(1,post.hp[0]-2);}target.statusMap.bleed=(target.statusMap.bleed??0)+gained;}
    else{const cap={spirit:12,battleIntent:36,blockShield:Infinity,spikes:Infinity,ward:Infinity,stasis:Infinity}[effect.status];post.statusMap[effect.status]=Math.min(cap,(post.statusMap[effect.status]??0)+gained);}
   }
   if(effect.type==='gainEnergy')post.energy[0]=Math.max(post.energy[0],Math.min(post.energy[1],post.energy[0]+(effect.value??0)));
  }
  if(post.hp[0]<=v.hp[0])return null;
  post.block=Math.max(0,v.block+this.estimate(card,v,enemy).block);post.enemies=v.enemies.map(e=>e.uid===enemy.uid?target:e);
  const normalDiscount=c=>Math.max(0,(c.printedCost??this.publicDefinition(c.id)?.cost??c.cost)-(this.publicDefinition(c.id)?.energyDiscount??0)-1);
  const usesFree=c=>this.publicDefinition(c.id)?.mythTags?.includes('洪荒')&&c.cost===0&&normalDiscount(c)>0;
  const finishCost=usesFree(card)&&usesFree(finisher)?normalDiscount(finisher):finisher.cost;
  if(post.energy[0]<finishCost)return null;
  const afterFinisher={...finisher,cost:finishCost,disabled:false};
  if(this.estimate(afterFinisher,post,target).hpDamage<target.hp[0])return null;
  return {hpGain:post.hp[0]-v.hp[0],hpAfter:post.hp[0],finishCost,post,target};
 };
 p.decide=function(v){
  const hasEntry=options.difficulty==='trueMartial'&&Boolean(v.entry)&&Number.isFinite(v.entryHp);
  const routeView=v.phase==='route'&&hasEntry?{...v,hp:[Math.min(v.hp[0],v.entryHp),v.hp[1]]}:v;
  let choice=decide.call(this,routeView);
  if(v.phase==='reward'&&!v.purge){
   const goal=v.specialGoal??{fragments:this.specialFragments,required:2};
   const other=v.otherRewards.find(r=>!r.disabled&&/异兆|玄箓残片/.test(r.text??''));
   if(other&&goal.fragments+1>=goal.required)return {kind:'otherReward',index:other.index,other,score:1000000,reason:'complete-visible-special-goal'};
  }
  if(v.phase==='reward'&&!v.purge&&hasEntry&&v.entryFatal){
   const safe=v.otherRewards.filter(r=>!r.disabled&&r.entryPreviewed&&!r.entryFatal&&r.entryHpAfter>0&&(!r.relicId||!this.memory.relicIds.includes(r.relicId))).sort((a,b)=>b.entryHpAfter-a.entryHpAfter);
   if(safe.length){const other=safe[0];return {kind:'otherReward',index:other.index,other,score:10000+other.entryHpAfter,reason:'survive-visible-next-entry',review:{entryHp:v.entryHp,afterRewardEntryHp:other.entryHpAfter}};}
  }
  if(v.phase!=='combat'||v.purge||v.recovery){this.victoryPlan=null;return choice;}
  const live=v.enemies.filter(e=>e.hp[0]>0);if(live.length!==1){this.victoryPlan=null;return choice;}
  const enemy=live[0],plan=this.victoryPlan;
  if(plan&&plan.turnKey===this.turnKey&&plan.targetUid===enemy.uid){
   const card=v.hand.find(c=>c.uid===plan.cardUid&&!c.disabled&&c.cost<=v.energy[0]);
   if(card&&this.estimate(card,v,enemy).hpDamage>=enemy.hp[0])choice=enemy.selected?{kind:'play',index:card.index,targetIndex:enemy.index,card,enemy,score:this.score(card,v,enemy),actionKey:'reserved-finish/'+this.turnKey+'/'+card.uid,reason:'reserved-final-blow'}:{kind:'target',index:enemy.index,enemy};else this.victoryPlan=null;
  }else this.victoryPlan=null;
  if(choice.kind!=='play'||this.estimate(choice.card,v,enemy).hpDamage<enemy.hp[0])return choice;
  const candidates=v.hand.map(card=>({card,projection:this.projectPreparation(card,v,enemy,choice.card)})).filter(x=>x.projection).sort((a,b)=>b.projection.hpGain-a.projection.hpGain||a.card.cost-b.card.cost);
  if(!candidates.length)return choice;
  const best=candidates[0];return {kind:'play',index:best.card.index,targetIndex:enemy.index,card:best.card,enemy,score:best.projection.hpGain,actionKey:choice.actionKey+'/prepare/'+best.card.uid,reason:'prepare-before-final-blow',finisher:{cardUid:choice.card.uid,targetUid:enemy.uid,turnKey:this.turnKey},review:{hpBefore:v.hp[0],hpAfterPreparation:best.projection.hpAfter,preparationCost:best.card.cost,remainingFinisherCost:best.projection.finishCost,projectedSameTurnFinish:true}};
 };
 p.commit=function(d,b,a){commit.call(this,d,b,a);if(d.kind==='otherReward'&&/异兆|玄箓残片/.test(d.other?.text??''))this.specialFragments++;if(d.reason==='prepare-before-final-blow'&&a.phase==='combat')this.victoryPlan=d.finisher;else if(d.reason==='reserved-final-blow'||a.phase!=='combat')this.victoryPlan=null;};
 p.exportState=function(){return {...exportState.call(this),victoryPlan:this.victoryPlan,specialFragments:this.specialFragments};};
 return p;
}
