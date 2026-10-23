import {usesC9P8Rules,usesC9P9Rules} from '../src/core/difficulties.js';
import {createResourceCompletePolicy} from './resource-complete-policy.mjs';
import {usesC8P8Rules,CURRENT_RULES_VERSION} from '../src/core/difficulties.js';
import {cards} from '../src/core/data.js';
export const PROFILE_POLICY_VERSION='visible-profile-5-preplay-exchange-marginal-draft';
// Public card text/definitions and already-owned inventory only. No seed, future
// draws, outcome counters, or win-rate target can enter this decision function.
export function createProfilePolicyV4(options={}){
 const p=createResourceCompletePolicy(options),facts=p.facts,estimate=p.estimate,reward=p.rewardScore,score=p.score,begin=p.beginView,commit=p.commit,exportState=p.exportState,other=p.otherScore;
 const primary=options.profile??'physical';
 p.facts=function(c){
  const f=facts.call(this,c),multi=c.body.match(/造成\s*\d+\s*(?:点)?伤(?:害)?\s*(两|二|2|三|3)次/);
  if(multi)f.hits=['三','3'].includes(multi[1])?3:2;
  f.intentCleave=c.id==='heavySlash'&&/消耗 12 层战意/.test(c.body);if(f.intentCleave)f.aoe=Boolean(c.intentSweeping);
  const execute=c.body.match(/(?:不高于|低于)\s*(\d+)%[^。]*斩杀/);f.executeThreshold=execute?Number(execute[1])/100:0;
  f.executeInclusive=/不高于/.test(c.body);f.consumeBlock=Number(c.body.match(/消耗当前格挡的\s*(\d+)%/)?.[1]??0)/100;
  const publicEffects=(this.publicDefinition?.(c.id)??cards[c.id])?.effects??[],siphon=publicEffects.find(x=>x.type==='bleedSiphon');
  if(siphon){f.siphon=true;f.siphonRatio=c.id==='bloodRecycle'?2:siphon.ratio??3;f.siphonAll=siphon.target==='allEnemies';f.siphonEffects=publicEffects.slice(0,publicEffects.indexOf(siphon));f.flatHeal=publicEffects.filter(x=>x.type==='heal').reduce((n,x)=>n+(x.value??0),0);}
  return f;
 };
 p.siphonHealing=function(c,v,e,f=this.facts(c)){
  if(!f.siphon)return 0;
  const targets=f.siphonAll?v.enemies.filter(x=>x.hp[0]>0):e?[e]:[];
  const total=targets.reduce((n,t)=>{let blood=t.statusMap?.bleed??0;for(const effect of f.siphonEffects??[]){if(effect.target!=='allEnemies'&&effect.target!=='enemy')continue;if(effect.type==='status'&&effect.status==='bleed')blood+=(effect.stacks??0)+Math.floor((c.boost??0)/2);if(effect.type==='amplifyDebuffs'&&effect.statuses?.includes('bleed')&&blood>0)blood+=(effect.value??0)+Math.floor((c.boost??0)/2);}return n+blood;},0);
  return total>0?Math.floor(total/f.siphonRatio)*(this.hasRelic('修罗心')?2:1)+(c.boost??0)*(this.hasRelic('修罗心')&&!usesC8P8Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION})?2:1):0;
 };
 p.styleGuard=function(c,v,e){if(!options.c8)return null;const f=this.facts(c),s=e?.statusMap??{};
  if(options.difficulty!=='trueMartial'&&Object.entries(this.memory.deckCounts??{}).filter(([id])=>cards[id]?.style==='spell').reduce((n,[,count])=>n+count,0)>=4&&((s.thunderMark??0)+(f.marks?f.marks+Math.floor((c.boost??0)/2):f.thunderBurst?5:0)>=8))return 'ordinaryThunderGuard';
  if(this.hasRelic('破军令')&&f.physical&&(f.damage||f.executeThreshold)&&(v.statusMap?.battleIntent??0)>=(usesC9P9Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION,trueMartial:options.difficulty==='trueMartial'})?1:12))return 'poJunLing';
  if(this.hasRelic('九天雷劫')&&((s.thunderMark??0)+(f.marks?f.marks+Math.floor((c.boost??0)/2):f.thunderBurst?5:0)>=8))return 'nineSkyTribulation';
  if(this.hasRelic('修罗心')&&(c.id==='bloodFang'&&(s.bleed??0)>=6&&!(v.rhythm?.harvested??[]).includes(e?.uid)||this.siphonHealing(c,v,e,f)>0))return 'asuraHeart';
  if(options.c8p1&&this.hasRelic('万毒真经')&&f.poisonBurst&&/消耗一半毒瘴/.test(c.body)&&Math.ceil((s.poison??0)/2)>=6)return 'venomScripture';
  return null;
 };
 p.estimate=function(c,v,e){
  const sweeping=c.id==='heavySlash'&&/消耗 12 层战意/.test(c.body)&&(v.statusMap?.battleIntent??0)>=12;
  const out=estimate.call(this,sweeping?{...c,intentSweeping:true}:c,sweeping?{...v,statusMap:{...v.statusMap,battleIntent:v.statusMap.battleIntent-12}}:v,e),f=out.f,s=e?.statusMap??{};
  if(usesC9P8Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION,trueMartial:options.difficulty==='trueMartial'})&&f.physical&&f.hits>1){const intent=Math.max(0,(v.statusMap?.battleIntent??0)-(sweeping?12:0)),duplicates=f.hits-1;out.damage-=duplicates*(intent+(this.hasRelic('破军令')?10:0));out.cardDamage-=duplicates*intent;}
  if(usesC9P9Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION,trueMartial:options.difficulty==='trueMartial'})&&f.physical&&f.damage&&this.hasRelic('破军令')&&!(v.statusMap?.battleIntent>0))out.damage-=10;
  if(f.executeThreshold&&e&&(f.executeInclusive?e.hp[0]<=e.hp[1]*f.executeThreshold:e.hp[0]<e.hp[1]*f.executeThreshold))out.damage=Math.max(out.damage,e.hp[0]+e.block);
  if(!this.hasRelic('九天雷劫')){
   const marks=(s.thunderMark??0)+(f.marks?f.marks+Math.floor((c.boost??0)/2):0)+(f.amplify&&s.thunderMark?f.amplify:0);
   if(f.marks||f.amplify&&s.thunderMark)out.damage+=Math.floor(marks/8)*5;
   if(f.thunderBurst&&(s.thunderMark??0)>=3)out.damage+=5;
  }
  const marks=(s.thunderMark??0)+(f.marks?f.marks+Math.floor((c.boost??0)/2):0);
  const triggers=Math.floor(marks/8)+(f.thunderBurst&&!f.marks&&(s.thunderMark??0)>=3?1:0);
  if(triggers)out.damage+=(s.thunderFireMark??0)*40;
  if(f.siphon){
   out.heal=(f.flatHeal?f.flatHeal+(c.boost??0):0)+this.siphonHealing(c,v,e,f);
  }
  if(options.c8&&this.hasRelic('混沌灵宝')&&f.control&&e&&!this.controlGuardTargets?.size)out.block+=8;
  const guard=this.styleGuard(c,v,e);if(guard&&!this.guardRelicsUsed?.has(guard))out.block+=['ordinaryThunderGuard','venomScripture'].includes(guard)?6:8;
  if(f.consumeBlock)out.block-=Math.ceil((v.block+out.block)*f.consumeBlock);
  return out;
 };
 p.beginView=function(v){const before=this.turnKey;begin.call(this,v);if(before!==this.turnKey){this.controlGuardTargets=new Set();this.guardRelicsUsed=new Set();}};
 p.commit=function(d,b,a){commit.call(this,d,b,a);if(d.kind==='play'){if(this.facts(d.card).control&&this.hasRelic('混沌灵宝'))this.controlGuardTargets.add(d.enemy.uid);const key=this.styleGuard(d.card,b,d.enemy);if(key)this.guardRelicsUsed.add(key);}};
 p.exportState=function(){return {...exportState.call(this),controlGuardTargets:[...(this.controlGuardTargets??[])],guardRelicsUsed:[...(this.guardRelicsUsed??[])]};};
 p.controlGuardTargets=new Set(options.memory?.policyState?.controlGuardTargets??[]);p.guardRelicsUsed=new Set(options.memory?.policyState?.guardRelicsUsed??[]);
 p.otherScore=function(r,v){const value=other.call(this,r,v);if(!options.c8||value<=-1000||!r.relicId)return value;const f=this.features();if(r.relicId==='chaosTreasure')return value+110+Math.min(6,f.control)*8;if(r.relicId==='poJunLing'&&f.physical>=3||r.relicId==='nineSkyTribulation'&&f.thunder>=3||r.relicId==='asuraHeart'&&f.siphon>=1)return value+24;return value;};
 p.score=function(c,v,e){
  let value=score.call(this,c,v,e);if(value<=-1000)return value;const f=this.facts(c),s=e?.statusMap??{},own=v.statusMap??{};
  const follow=v.hand.filter(x=>x.uid!==c.uid&&!x.disabled&&x.cost+c.cost<=v.energy[0]).map(x=>({c:x,f:this.facts(x)}));
  if(f.intent&&v.energy[0]>c.cost){const hits=follow.filter(x=>x.f.physical&&x.f.damage>0).sort((a,b)=>a.c.cost-b.c.cost).slice(0,2).reduce((a,x)=>a+(usesC9P8Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION,trueMartial:options.difficulty==='trueMartial'})?1:x.f.hits),0);value+=Math.min(f.intent+Math.floor((c.boost??0)/2),Math.max(0,36-(own.battleIntent??0)))*(usesC9P9Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION,trueMartial:options.difficulty==='trueMartial'})?Math.min(1,hits):hits)*1.6;}
  if(f.bleed&&e){const hits=follow.filter(x=>x.f.damage>0).slice(0,2).reduce((a,x)=>a+x.f.hits,0);value+=Math.min(f.bleed,Math.max(0,e.hp[0]-(s.bleed??0)))*hits*1.1;}
  if(f.burn&&(s.burn??0)+f.burn>=4&&follow.some(x=>x.f.marks>0)&&((s.thunderMark??0)+Math.max(...follow.map(x=>x.f.marks)))>=4)value+=35;
  if(f.control&&!s.controlRecovery&&follow.some(x=>x.c.id==='curseKill')&&!s.bind&&!s.chaos&&!s.stun)value+=20;
  if(options.c8p1&&options.difficulty==='trueMartial'&&/主动荆棘爆发后消耗/.test(c.body))value-=Math.ceil(((own.spikes??0)+f.spikes+Math.floor((c.boost??0)/2))*.25);
  return value;
 };
 p.rewardScore=function(c,v){
  let value=reward.call(this,c,v);if(value<=-1000||value>=1000)return value;
  const d=cards[c.id]??{},f=this.facts(c),counts=this.memory.deckCounts??{};
  const related=d.style===primary||(d.fusionStyles??[]).includes(primary);
  if(related)value+=options.styleCommitment?70:24;
  else if(d.fusionTier===2&&!(counts[c.id]>0)&&!(d.fusionStyles??[]).some(s=>Object.keys(counts).some(id=>counts[id]>1&&cards[id]?.style===s)))value-=70;
  else if(!f.heal&&!f.block&&!f.draw&&!f.gain&&!f.cleanse&&!f.control)value-=12;
  if(primary==='physical'&&f.intent>0&&!Object.keys(counts).some(id=>counts[id]>0&&['readyStance','battleCry','furySlash'].includes(id)))value+=35;
  if(primary==='spell'&&f.marks>0)value+=12;
  if(primary==='bleed'&&f.bleed>0)value+=12;
  if(f.executeThreshold&&primary==='physical')value+=15;
  if(d.fusionTier===2&&related){const routeCopies=Object.entries(counts).filter(([id,n])=>n>0&&cards[id]?.fusionRoute===d.fusionRoute);if(routeCopies.length)value+=25;}
  return value;
 };
 return p;
}

// Evaluate a card against the already-owned collection, then exchange before
// spending the energy needed to use its replacement. This policy never reads
// a shuffled order or adjusts decisions to observed win-rate targets.
export function createProfilePolicy(options={}){
 const p=createProfilePolicyV4(options);
 if(options.policyVersion==='p4')return p;
 const decide=p.decide,reward=p.rewardScore,shop=p.shopScore;
 const basics=new Set(['strike','guard','yellowCharm']);
 const core={physical:['readyStance','heavySlash','chainBlade'],spell:['attractThunder','thunderCharm'],bleed:['bloodNet','bloodDemonLoop','bloodOath'],poison:['venomFang','poisonBurst'],control:['bindingRope','discordCharm','curseKill'],shell:['stoneShell','thornMail','shellTap']}[options.profile??'physical'];
 const thin=options.draftMode==='thin';
 p.collectionCard=function(id){const d=cards[id];return d?{id,name:d.name,body:d.text,text:[d.name,d.text,d.style==='physical'?'物理':''].join(' '),cost:Math.max(0,d.cost-(d.energyDiscount??0)),printedCost:d.cost,rarity:{common:'common',rare:'uncommon',epic:'rare',legendary:'legendary'}[d.rarity],disabled:false,boost:0}:null;};
 p.rewardScore=function(c,v){
  let value=reward.call(this,c,v);if(options.draftMode==='generous'||value<=-1000||value>=1000||v.deck[0]>=v.deck[1])return value;
  const counts=this.memory.deckCounts??{},owned=Object.entries(counts).filter(([id,n])=>n>0&&!basics.has(id)),qualityView={...v,deck:[10,30]};
  const values=owned.flatMap(([id,n])=>{const card=this.collectionCard(id);return card?Array(n).fill(reward.call(this,card,qualityView)):[];}).filter(x=>Number.isFinite(x)&&x<1000);
  const average=values.length?values.reduce((a,b)=>a+b,0)/values.length:25;
  // At a lean size, a useful addition is welcome. As the deck grows, dilution
  // must be repaid by an actual upgrade, synergy, or missing defensive role.
  const sizePenalty=Math.max(0,v.deck[0]-(thin?10:13))*(thin?5:3);
  value-=Math.max(thin?30:18,average*(thin?.7:.45))+sizePenalty;
  const f=this.facts(c),features=this.features();
  if(f.heal||f.siphon)value+=features.siphon<1?18:0;
  if(f.block&&!Object.entries(counts).some(([id,n])=>n>0&&!basics.has(id)&&this.facts(this.collectionCard(id)).block>0))value+=20;
  if(core.includes(c.id))value+=thin?25:10;
  return value;
 };
 p.shopScore=function(item,v){let value=shop.call(this,item,v);if(value<=-1000)return value;if(/剔除|剔牌|删除/.test(item.text)&&v.deck[0]>10&&this.badBasics()>0)value=Math.max(value,thin?70:40);return value;};
 p.decide=function(v){
  const choice=decide.call(this,v);
  if(v.phase!=='combat'||v.recovery||v.purge)return choice;
  const alive=v.enemies.filter(e=>e.hp[0]>0);
  if(!alive.length||v.energy[0]<=0)return choice;
  if(choice.kind==='play'&&alive.length===1&&this.estimate(choice.card,v,alive[0]).damage>=alive[0].hp[0]+alive[0].block)return choice;
  const hand=v.hand.map(c=>{
   const full={...v,energy:[v.energy[1],v.energy[1]]},f=this.facts(c);
   let score=Math.max(...alive.map(e=>this.score({...c,disabled:false},full,e)));
   // A full-energy Meditate is usable later in this very turn, not dead weight.
   if(f.gain>c.cost)score=Math.max(score,80);
   if(c.cost>v.energy[0]&&!v.hand.some(x=>x.uid!==c.uid&&this.facts(x).gain>x.cost))score-=40;
   return {card:c,score};
  }).sort((a,b)=>a.score-b.score);
  const spendable=hand.filter(x=>x.card.cost>0&&x.card.cost<=v.energy[0]).length;
  const disposable=hand.find(x=>x.card.discard&&!x.card.retained&&!(this.facts(x.card).gain>x.card.cost));
  if(!disposable)return choice;
  const bestScore=hand.at(-1)?.score??0;
  const hasSurplus=v.hand.length>v.energy[0]+1||spendable>v.energy[0];
  if(disposable.score<=0||(hasSurplus&&disposable.score<bestScore*.65))return {kind:'discard',index:disposable.card.index,card:disposable.card,reason:'exchange-before-spending-energy',review:{weakest:disposable.score,best:bestScore,remainingEnergy:v.energy[0]}};
  return choice;
 };
 return p;
}
