import {createVisiblePolicy} from './visible-ui-policy.mjs';
import {scoreRelicOption} from './relic-decision-policy.mjs';
export const ORDINARY_POLICY_VERSION='visible-ui-2.4-ordinary-adapter-2-combos';
export function createOrdinaryVisiblePolicy(options={}){
 const p=createVisiblePolicy(options),original=p.otherScore;
 p.otherScore=function(reward,view){
  if(reward.disabled)return -1000;
  if(reward.relicId)return scoreRelicOption({hp:view.hp[0],maxHp:view.hp[1],floor:view.floor,trueMartial:false,relics:this.memory.relicIds},{value:reward.relicId,bloodSacrifice:reward.bloodSacrifice},this.features(),this.mode);
  return original.call(this,reward,view);
 };
 const priorThreat=p.threat;
 p.threat=function(view){
  const result=priorThreat.call(this,view);
  for(const enemy of view.enemies){
   const s=enemy.statusMap||{},f=enemy.followup;
   if(enemy.hp[0]<=0||s.stun||s.chaos||s.bind||!f)continue;
   if((s.bleed||0)+(s.burn||0)+(s.bleed?3:0)>=enemy.hp[0]+enemy.block)continue;
   if(f.type==='status'&&['burn','bleed','poison'].includes(f.status))result.dot+=f.stacks;
  }
  return result;
 };
 return p;
}
