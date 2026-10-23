import {publicStatusIntent,publicEnemyCanAct} from './public-status-intent.mjs';
import {projectPublicHand} from './public-hand-projection.mjs';
import {createSustainPolicy} from './sustain-policy.mjs';
export const SURVIVAL_POLICY_VERSION='visible-survival-23-funded-fusion';
// Bounded planning over the currently visible hand only. No reducer, deck
// order, seed, RNG, future draw, outcome counter, or win-rate target is used.
export function createSurvivalPolicy(options={}){
 const p=createSustainPolicy(options),decide=p.decide,commit=p.commit,exportState=p.exportState;
 const priorThreat=p.threat;
 p.threat=function(v){const result=priorThreat.call(this,v);let announcedDot=0;
  for(const enemy of v.enemies){if(!publicEnemyCanAct(enemy,this.mature))continue;const intent=publicStatusIntent(enemy);if(intent&&['poison','bleed','burn'].includes(intent.status))announcedDot+=intent.stacks;}
  return {...result,dot:result.dot+announcedDot,announcedDot};
 };
 p.survivalPlan=options.memory?.policyState?.survivalPlan??null;
 p.survivalSignature=function(v){const s=o=>Object.entries(o??{}).filter(([,n])=>n>0).sort(([a],[b])=>a.localeCompare(b));return JSON.stringify([v.hp,v.energy,v.block,s(v.statusMap),v.hand.map(c=>[c.uid,c.cost]),v.enemies.map(e=>[e.uid,e.hp[0],e.block,e.attack,s(e.statusMap)])]);};
 p.survivalMargin=function(v){if(v.enemies.some(e=>e.hp[0]>0&&e.projectedUnknownAttack))return -Infinity;const t=this.threat(v);return v.hp[0]-Math.max(0,t.incoming-v.block-t.ward)-t.dot;};
 p.projectSurvivalPlay=function(v,card,enemy){return projectPublicHand(this,options,v,card,enemy);};
 p.findSurvivalSequence=function(v){
  const originalHp=v.enemies.reduce((n,e)=>n+e.hp[0],0),rating=x=>{
   const enemyHp=x.enemies.reduce((n,e)=>n+e.hp[0],0),margin=this.survivalMargin(x);
   return (enemyHp===0?1e9:margin>0?1e6:0)+(originalHp-enemyHp)*2+margin*4+x.energy[0]*2;
  };
  let best={view:v,steps:[],rating:rating(v)},frontier=[best],nodes=0;const seen=new Set();
  for(let depth=0;depth<6&&frontier.length&&nodes<2400;depth++){
   const next=[];
   for(const branch of frontier)for(const card of branch.view.projectedNeedsObservation?[]:branch.view.hand)for(const enemy of branch.view.enemies.filter(e=>e.hp[0]>0)){
    if(nodes++>=2400)break;
    const view=this.projectSurvivalPlay(branch.view,card,enemy);if(!view)continue;
    const signature=JSON.stringify([view.hp[0],view.energy[0],view.block,view.statusMap,view.projectedInverseScaleUsed,view.projectedFirstDamageUsed,view.projectedTurnDamageUsed,view.projectedGuardRelicsUsed,view.projectedControlGuardTargets,view.hand.map(c=>[c.uid,c.cost]),view.enemies.map(e=>[e.uid,e.hp[0],e.block,e.attack,e.statusMap])]);
    if(seen.has(signature))continue;seen.add(signature);
    const candidate={view,steps:[...branch.steps,{cardUid:card.uid,targetUid:enemy.uid}],rating:rating(view)};
    if(candidate.rating>best.rating)best=candidate;next.push(candidate);
   }
   frontier=next.sort((a,b)=>b.rating-a.rating).slice(0,32);
  }
  return {...best,nodes,safe:best.view.enemies.every(e=>e.hp[0]<=0)||this.survivalMargin(best.view)>0};
 };
 p.survivalAction=function(v){
  const step=this.survivalPlan?.steps[0];if(!step)return null;
  const card=v.hand.find(c=>c.uid===step.cardUid&&!c.disabled&&c.cost<=v.energy[0]),enemy=v.enemies.find(e=>e.uid===step.targetUid&&e.hp[0]>0);
  if(!card||!enemy){this.survivalPlan=null;return null;}
  return enemy.selected?{kind:'play',index:card.index,targetIndex:enemy.index,card,enemy,score:10000,actionKey:'survival/'+this.turnKey+'/'+card.uid,reason:this.survivalPlan.reason==='safe-alternative'?'public-safe-alternative':'public-survival-sequence'}:{kind:'target',index:enemy.index,enemy,reason:'survival-plan-target'};
 };
 p.safeEndTurn=function(v){
  if(v.rhythm){
   const alive=v.enemies.filter(e=>e.hp[0]>0),next={...v,energy:[v.energy[1]+1,v.energy[1]+1]};
   const wanted=v.hand.map(card=>({card,score:Math.max(...alive.map(e=>this.score({...card,disabled:false},next,e)))})).sort((a,b)=>b.score-a.score).filter(x=>x.score>0).slice(0,2).map(x=>x.card.uid);
   const release=v.hand.find(c=>c.retained&&!wanted.includes(c.uid));if(release)return {kind:'retain',index:release.index,card:release,reason:'survival-retain'};
   const keep=v.hand.find(c=>wanted.includes(c.uid)&&!c.retained&&c.retain);if(keep)return {kind:'retain',index:keep.index,card:keep,reason:'survival-retain'};
  }
  return {kind:'endTurn',reason:'preserve-projected-survival'};
 };
 p.decide=function(v){
  const choice=decide.call(this,v);
  if(v.phase!=='combat'||v.purge||v.recovery){this.survivalPlan=null;return choice;}
  if(choice.reason==='prepare-before-final-blow'||choice.reason==='reserved-final-blow')return choice;
  if(this.survivalPlan?.turnKey!==this.turnKey)this.survivalPlan=null;
  if(this.survivalPlan?.expectedBefore&&this.survivalPlan.expectedBefore!==this.survivalSignature(v))this.survivalPlan=null;
  if(this.survivalPlan?.steps.length){const action=this.survivalAction(v);if(action)return action;}
  const margin=this.survivalMargin(v),projected=choice.kind==='play'?this.projectSurvivalPlay(v,choice.card,choice.enemy):null;
  if(margin>0&&(!projected||projected.enemies.every(e=>e.hp[0]<=0)||this.survivalMargin(projected)>0))return choice;
  // Rejecting the highest-scored move must not discard safe productive moves.
  // In particular, an amplifier may break existing control while a poison or
  // bleed card still safely advances the fight. Evaluate visible alternatives
  // before the emergency search, whose objective is immediate survival only.
  if(margin>0){
   let best=null;
   for(const card of v.hand.filter(c=>!c.disabled&&c.cost<=v.energy[0]))for(const enemy of v.enemies.filter(e=>e.hp[0]>0)){
    const score=this.score(card,v,enemy);if(score<=.1)continue;
    const after=this.projectSurvivalPlay(v,card,enemy);
    if(!after||this.survivalMargin(after)<=0)continue;
    if(!best||score>best.score)best={card,enemy,score};
   }
   if(best){const {card,enemy}=best;
    // Persist through the UI's separate target-selection observation. Without
    // this reservation the base policy can select the unsafe target again.
    this.survivalPlan={turnKey:this.turnKey,steps:[{cardUid:card.uid,targetUid:enemy.uid}],expectedBefore:this.survivalSignature(v),reason:'safe-alternative'};
    return this.survivalAction(v);
   }
  }
  const plan=this.findSurvivalSequence(v);
  if(!plan.safe)return choice;
  if(!plan.steps.length)return this.safeEndTurn(v);
  this.survivalPlan={turnKey:this.turnKey,steps:plan.steps,projectedHpMargin:this.survivalMargin(plan.view)};
  return this.survivalAction(v)??choice;
 };
 p.commit=function(d,b,a){const expected=d.kind==='play'?this.projectSurvivalPlay(b,d.card,d.enemy):null;commit.call(this,d,b,a);if(expected){this.firstDamageUsed=expected.projectedFirstDamageUsed;this.turnDamageUsed=expected.projectedTurnDamageUsed;this.inverseScaleUsed=expected.projectedInverseScaleUsed;this.guardRelicsUsed=new Set(expected.projectedGuardRelicsUsed);this.controlGuardTargets=new Set(expected.projectedControlGuardTargets);}if(expected&&this.survivalPlan&&['public-survival-sequence','public-safe-alternative'].includes(d.reason)){this.survivalPlan.steps.shift();this.survivalPlan.expectedBefore=this.survivalSignature(expected);}if(a.phase!=='combat'||this.survivalPlan&&!this.survivalPlan.steps.length)this.survivalPlan=null;};
 p.exportState=function(){return {...exportState.call(this),survivalPlan:this.survivalPlan};};
 return p;
}
