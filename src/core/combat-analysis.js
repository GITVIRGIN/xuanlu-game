import { cards } from './data.js';
import { cardDefinitionForRun } from './card-definition.js';
import { previewEnemyIntent } from './combat.js';
import { effectiveCardCost } from './myth.js';
import { executeGameCommand } from './reducer.js';

export const ACTION_CONTROL_STATUSES=Object.freeze(['chaos','bind','stun']);
const control=new Set(ACTION_CONTROL_STATUSES);
const stacks=(enemy,id)=>enemy?.statuses?.find(s=>s.id===id)?.stacks??0;

// Same pre-defence announced attack as the UI. This is not a prediction of
// final HP loss: DOT, control, ward, shields and enemy order resolve later.
export function announcedIncomingDamage(run) {
  return (run?.combat?.enemies||[]).filter(e=>e.hp>0).reduce((sum,enemy)=>{
    const preview=previewEnemyIntent(run,enemy);
    return sum+(preview?.type==='attack'?preview.expectedDamage:0);
  },0);
}
export function simulationCard(run,definition) {
  const card=cardDefinitionForRun(run,definition);
  return card?{...card,cost:effectiveCardCost(run,definition).cost}:null;
}
export function cardTargetsEnemy(run,card) {
  return (cardDefinitionForRun(run,card)?.effects||[]).some(e=>e.target==='enemy');
}
export function previewCardImpact(state,cardUid,targetUid) {
  const before=state.run?.combat?.enemies||[];
  const result=executeGameCommand(state,{type:'playCard',cardUid,targetUid});
  if(!result.accepted)return {accepted:false,kills:0,damage:0,score:-Infinity};
  const next=result.state,after=next.run?.combat?.enemies;
  const wonCombat=!after&&next.run?.hp>0;
  let kills=0,damage=0,pressure=0;
  for(const enemy of before.filter(e=>e.hp>0)){
    const remaining=after?.find(e=>e.uid===enemy.uid);
    const hp=remaining?.hp??(wonCombat?0:enemy.hp);
    if(hp<=0)kills++;
    damage+=Math.max(0,enemy.hp-hp);
    if(remaining?.hp>0){
      const attack=previewEnemyIntent(state.run,enemy);
      for(const id of ['poison','bleed','burn','thunderMark',...control]){
        const gain=Math.max(0,stacks(remaining,id)-stacks(enemy,id));
        pressure+=gain*(control.has(id)?1+(attack?.expectedDamage??0):1);
      }
    }
  }
  return {accepted:true,kills,damage,playerHpDelta:(next.run?.hp??0)-state.run.hp,
    score:next.run?.hp<=0?-Infinity:kills*10000+damage*10+pressure};
}
export function findLethalAction(state,hand=state.run?.combat?.hand||[]) {
  const enemies=(state.run?.combat?.enemies||[]).filter(e=>e.hp>0);
  for(const inst of hand){
    const card=simulationCard(state.run,cards[inst.cardId]);
    if(!card||card.cost>state.run.energy||!card.effects.some(e=>['enemy','allEnemies'].includes(e.target)))continue;
    for(const target of cardTargetsEnemy(state.run,card)?enemies:[null]){
      const targetUid=target?.uid??null,impact=previewCardImpact(state,inst.uid,targetUid);
      if(impact.accepted&&impact.kills>0&&impact.score!==-Infinity)return {type:'playCard',cardUid:inst.uid,targetUid};
    }
  }
  return null;
}
export function completeCombatTarget(state,action) {
  if(action?.type!=='playCard'||action.targetUid!=null)return action;
  const inst=state.run?.combat?.hand.find(i=>i.uid===action.cardUid);
  if(!inst||!cardTargetsEnemy(state.run,cards[inst.cardId]))return action;
  const ranked=state.run.combat.enemies.filter(e=>e.hp>0).map(enemy=>({
    uid:enemy.uid,score:previewCardImpact(state,inst.uid,enemy.uid).score,
  })).sort((a,b)=>b.score-a.score);
  return {...action,targetUid:ranked[0]?.uid??null};
}
