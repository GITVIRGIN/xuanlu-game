import {usesC9P9Rules,usesC9P10Rules} from '../src/core/difficulties.js';
import {poisonGuardPayment} from '../src/core/poison-guard-payment.js';
import {projectPublicHand} from './public-hand-projection.mjs';
import {createProfilePolicy} from './profile-policy.mjs';
import {cards} from '../src/core/data.js';
import {cardDefinitionForRun} from '../src/core/card-definition.js';
import {CURRENT_RULES_VERSION,usesC8P12Rules,usesC8P8Rules,usesC8P6Rules,usesC8P5Rules,usesC8P2Rules,usesC8P3Rules} from '../src/core/difficulties.js';
import {C8P2_SPIKE_RETURN_RATIO,C8P3_SHELL_GUARD,C8P3_SHELL_GUARD_SPEND,bleedHitConsumptionForRun,bleedHitSpendsThroughStasisForRun} from '../src/core/rules.js';
export const RESOURCE_PRESSURE_POLICY_VERSION='visible-pressure-13-cumulative-paid-guard';
export function createResourcePressurePolicy(options={}){
 const p=createProfilePolicy(options),estimate=p.estimate,score=p.score,collection=p.collectionCard,facts=p.facts,begin=p.beginView,commit=p.commit,exportState=p.exportState;
 const runHint={difficulty:options.difficulty,trueMartial:options.difficulty==='trueMartial',rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION};
 const styleGuard=p.styleGuard;
 p.styleGuard=function(c,v,e){
  const key=styleGuard.call(this,c,v,e);
  if(!usesC8P5Rules(runHint)||!this.hasRelic('九天雷劫'))return key;
  const f=this.facts(c),s=e?.statusMap??{},marks=(s.thunderMark??0)+(f.marks?f.marks+Math.floor((c.boost??0)/2):0)+(f.amplify&&s.thunderMark?f.amplify:0);
  if((f.marks||f.amplify&&s.thunderMark)&&marks>=12)return 'nineSkyTribulation';
  return key==='nineSkyTribulation'?null:key;
 };
 const definitionCache=new Map(),factCache=new Map();
 p.publicDefinition=id=>{if(!definitionCache.has(id))definitionCache.set(id,options.publicCards?options.publicCards[id]:cardDefinitionForRun(runHint,cards[id]));return definitionCache.get(id);};
 p.inverseScaleUsed=options.memory?.policyState?.inverseScaleUsed??false;
 p.beginView=function(v){const old=this.turnKey;begin.call(this,v);if(old!==this.turnKey)this.inverseScaleUsed=false;};
 p.commit=function(d,b,a){commit.call(this,d,b,a);if(d.kind==='play'&&this.publicDefinition(d.card.id)?.effects?.some(e=>e.type==='block'&&e.target==='self'&&(!e.poisonGuard||poisonGuardPayment(b.enemies.map(x=>({uid:x.uid,hp:x.hp[0],poison:x.statusMap?.poison??0})),e.poisonGuard,d.enemy?.uid).funded)&&(!e.requiresPoisonedEnemy||b.enemies.some(x=>x.hp[0]>0&&(x.statusMap?.poison??0)>0))))this.inverseScaleUsed=true;};
 p.exportState=function(){return {...exportState.call(this),inverseScaleUsed:this.inverseScaleUsed};};
 p.facts=function(c){
  const key=c.id+'|'+c.body+'|'+Boolean(c.intentSweeping);
  let stored=factCache.get(key);
  if(!stored){const f=facts.call(this,c),effects=this.publicDefinition(c.id)?.effects??[],executeIndex=effects.findIndex(e=>e.type==='execute'),reflect=effects.find(e=>e.type==='shellReflect'),marks=effects.filter(e=>e.type==='thunderMark'||e.type==='status'&&e.status==='thunderMark');
  if(reflect){f.reflect=true;f.reflectPct=reflect.ratio??.5;f.consumeBlock=reflect.consumeRatio??0;}
  if(effects.some(e=>e.target==='allEnemies'))f.aoe=true;
  // Conditional text also contains a damage number; it is not unconditional base damage.
  if(effects.some(e=>e.type==='damage'&&(e.brittleBonus||e.breakRecoveryBonus)&&!e.controlledBonus))f.damage=effects.filter(e=>e.type==='damage').reduce((n,e)=>n+(e.value??0),0);
  if(marks.length){f.marks=marks.reduce((n,e)=>n+(e.stacks??e.value??0),0);f.thunderBurst=false;f.markStatusBonusCap=Math.min(...marks.map(e=>e.mythStatusBonusCap??Infinity));}
  if(executeIndex>=0){f.executeThreshold=(effects[executeIndex].threshold??35)/100;f.executeInclusive=true;f.executeAfterDamage=effects.slice(0,executeIndex).some(e=>e.type==='damage');}
  f.conditionalHalf=effects.find(e=>e.type==='damage'&&e.tmExecute)?.value??0;
  factCache.set(key,f);stored=f;}
  const f={...stored};if(f.marks&&Number.isFinite(f.markStatusBonusCap)){const bonus=Math.floor((c.boost??0)/2);f.marks+=Math.min(bonus,f.markStatusBonusCap)-bonus;}
  if(c.omitSingleDamage){f.damage=0;f.hits=1;f.executeThreshold=0;}
  if(c.singleDamageEstimate)f.aoe=false;
  if(c.poisonGuardFunded!==undefined){if(c.poisonGuardFunded)f.poison=0;else f.block=0;}
  return f;
 };
 p.collectionCard=function(id){const original=collection.call(this,id),d=this.publicDefinition(id);return original&&d?{...original,body:d.text,text:[d.name,d.text,d.style==='physical'?'物理':''].join(' '),cost:Math.max(0,d.cost-(d.energyDiscount??0)),printedCost:d.cost}:original;};
 p.estimate=function(c,v,e){
  const effects=this.publicDefinition(c.id)?.effects??[],mixed=effects.some(x=>x.type==='damage'&&x.target==='enemy')&&effects.some(x=>x.type==='shellReflect'&&x.target==='allEnemies'),aim=c.aimUid??e?.uid;
  let observed=mixed?{...c,omitSingleDamage:e?.uid!==aim,singleDamageEstimate:e?.uid===aim}:c;
  const alternating=effects.find(x=>x.poisonGuard&&x.fallbackPoison>0);
  if(alternating&&e)observed={...observed,poisonGuardFunded:poisonGuardPayment(v.enemies.map(x=>({uid:x.uid,hp:x.hp[0],poison:x.statusMap?.poison??0})),alternating.poisonGuard,aim).funded};
  const out=estimate.call(this,observed,v,e),f=out.f,s=e?.statusMap??{},own=v.statusMap??{};
  if(mixed)f.aoe=true;
  if(!e)return out;
  if(f.executeThreshold&&(f.executeInclusive?e.hp[0]<=e.hp[1]*f.executeThreshold:e.hp[0]<e.hp[1]*f.executeThreshold)){out.hpDamage=e.hp[0];return out;}
  if(f.damage&&effects.some(x=>x.type==='damage')){
   const first=effects.findIndex(x=>x.type==='damage'),aim=c.aimUid??e.uid;let pool=s.bleed??0,stasis=s.stasis??0;
   for(const effect of effects.slice(0,first))if(effect.target==='allEnemies'||effect.target==='enemy'&&e.uid===aim){
    if(effect.type==='status'&&effect.status==='bleed'){let gained=(effect.stacks??0)+Math.floor((c.boost??0)/2);if(this.memory.relicIds.includes('bloodPrisonOath'))gained+=Math.ceil(gained*.5);pool+=gained;}
    if(effect.type==='bleedSiphon'&&effect.siphonConsumeRatio>0)pool-=Math.ceil(pool*effect.siphonConsumeRatio);
    if(effect.type==='bleedSiphon'&&effect.asuraConsumeRatio>0&&this.hasRelic('修罗心'))pool-=Math.ceil(pool*effect.asuraConsumeRatio);
   }
   const oldBlood=s.bleed?Math.max(0,s.bleed-(f.hits-1)/2)*f.hits+3*f.hits:0;let bloodDamage=0;
   for(let i=0;i<f.hits;i++)if(pool>0){bloodDamage+=pool+3;if(!bleedHitSpendsThroughStasisForRun(runHint)&&stasis>0)stasis--;else pool=Math.max(0,pool-bleedHitConsumptionForRun(runHint,pool));}
   out.damage+=bloodDamage-oldBlood;out.bloodDamage=bloodDamage;
  }
  if(effects.some(x=>x.type==='damage'&&(x.brittleBonus||x.breakRecoveryBonus))&&!s.bind&&!s.chaos&&!s.stun){const effect=effects.find(x=>x.type==='damage'),bonus=Math.max(s.brittle>0?effect?.brittleBonus??0:0,s.controlRecovery>0?effect?.breakRecoveryBonus??0:0);out.damage+=bonus;out.cardDamage=(out.cardDamage??0)+bonus;}
  const poisonSpend=effects.find(x=>x.poisonGuardConsumeRatio>0)?.poisonGuardConsumeRatio??0;
  // A spent poison layer is a future resource cost, never negative direct damage.
  if(poisonSpend&&s.poison>0)out.poisonSpent=Math.ceil(s.poison*poisonSpend);
  if(f.conditionalHalf){
   const already=/低于\s*50%.*翻倍/.test(c.body)&&e.hp[0]<e.hp[1]*.5;
   const baseDelta=(e.hp[0]<=e.hp[1]*.5&&!already?f.conditionalHalf:0)-(usesC8P2Rules(runHint)?0:(c.boost??0));
   out.damage+=baseDelta*(this.hasRelic('狂战烙印')?2:1);out.cardDamage=(out.cardDamage??0)+baseDelta;
  }
  const boost=c.boost??0,scale=this.hasRelic('玄龟甲')?1.25:1;
  let projectedBlock=v.block,projectedSpikes=own.spikes??0,usedScale=this.inverseScaleUsed,actualReflect=0,actualSpike=0;
  for(const effect of effects){
   if(effect.type==='block'&&effect.target==='self'){if(effect.poisonGuard&&!poisonGuardPayment(v.enemies.map(x=>({uid:x.uid,hp:x.hp[0],poison:x.statusMap?.poison??0})),effect.poisonGuard,aim).funded)continue;if(effect.requiresPoisonedEnemy&&!v.enemies.some(x=>x.hp[0]>0&&(x.statusMap?.poison??0)>0))continue;let amount=(effect.value??0)+boost;if(this.memory.relicIds.includes('inverseScaleArmor')&&!usedScale){amount+=Math.ceil(amount*.5);usedScale=true;}projectedBlock+=amount;}
   if(effect.type==='doubleBlock')projectedBlock*=2;
   if(effect.type==='status'&&effect.target==='self'&&effect.status==='spikes')projectedSpikes+=(effect.stacks??0)+Math.floor(boost/2);
   if(effect.type==='shellReflect'&&projectedBlock>0){actualReflect+=effect.spendBlockForDamage?Math.floor(Math.min(projectedBlock,Math.ceil(projectedBlock*(effect.consumeRatio??effect.ratio??.5)))*scale):Math.max(1,Math.floor((Math.floor(projectedBlock*(effect.ratio??.5))+(effect.value??0)+boost)*scale));projectedBlock-=Math.ceil(projectedBlock*(effect.consumeRatio??0));}
   if(effect.type==='spikeBurst'){actualSpike+=Math.floor(Math.min(projectedBlock,projectedSpikes*3)*scale);if(usesC8P2Rules(runHint)||options.c8p1&&options.difficulty==='trueMartial')projectedSpikes-=Math.ceil(projectedSpikes*.25);}
  }
  const oldGain=(f.block?f.block+boost:0)+(f.doubleBlock?v.block:0),oldBefore=v.block+oldGain,oldAfter=oldBefore-Math.ceil(oldBefore*(f.consumeBlock??0));
  if(effects.some(x=>x.type==='block'||x.type==='doubleBlock'||x.type==='shellReflect'))out.block+=projectedBlock-oldAfter;
  out.projectedSpikes=projectedSpikes;
  if(f.reflectPct)out.damage+=actualReflect-oldBefore*f.reflectPct*scale;
  if(f.reflect&&!f.reflectPct&&/立即反射/.test(c.body))out.damage+=actualSpike-Math.min(oldBefore,((own.spikes??0)+f.spikes+Math.floor(boost/2))*3)*scale;
  const bonus=Math.floor((c.boost??0)/2),marks=(s.thunderMark??0)+(f.marks?f.marks+bonus:0)+(f.amplify&&s.thunderMark?f.amplify:0);
  let thunder=(f.marks||f.amplify&&s.thunderMark?Math.floor(marks/(usesC8P5Rules(runHint)&&this.hasRelic('九天雷劫')?12:8)):0)*(this.hasRelic('九天雷劫')?120:60);
  if(usesC8P5Rules(runHint)&&this.hasRelic('九天雷劫')&&(f.marks||f.amplify&&s.thunderMark))out.damage+=thunder-Math.floor(marks/8)*120;
  if(f.thunderBurst&&(s.thunderMark??0)>=3)thunder+=this.hasRelic('九天雷劫')?120:60;
  if(thunder>0)thunder+=(s.thunderFireMark??0)*40;
  const burn=(s.burn??0)+(f.burn?f.burn+bonus:0)+(f.amplify&&s.burn?f.amplify:0);
  // Spell resonance consumes burn, while thunder marks remain as a catalyst.
  const resonance=cards[c.id]?.style==='spell'&&burn>=4&&marks>=4&&thunder>0?Math.min(1,Math.max(0,3-(s.thunderFireMark??0)))*40:0;
  if(resonance){out.damage+=resonance;thunder+=resonance;}
  const trueStrike=f.damage&&f.physical&&this.hasRelic('破军令')?10*f.hits:0;
  const spikeBurst=f.reflect&&!f.reflectPct&&/立即反射/.test(c.body)?actualSpike:0;
  const piercing=thunder+trueStrike,notAmplified=piercing+spikeBurst;
  if(s.brittle>0){out.damage=notAmplified+Math.ceil(Math.max(0,out.damage-notAmplified)*1.5);out.openingBonus=Math.ceil((out.openingBonus??0)*1.5);}
  out.hpDamage=piercing+Math.max(0,out.damage-piercing-e.block);
  if(f.executeAfterDamage&&e.hp[0]-out.hpDamage<=e.hp[1]*f.executeThreshold){out.damage=Math.max(out.damage,e.hp[0]+e.block);out.hpDamage=e.hp[0];}
  if(usesC8P8Rules(runHint)&&this.hasRelic('九天雷劫')&&effects.some(x=>x.type==='thunderMark'||x.type==='status'&&x.status==='thunderMark'||x.type==='amplifyDebuffs'&&(!x.statuses||x.statuses.includes('thunderMark')))){
   const projected=projectPublicHand(this,options,v,c,v.enemies.find(x=>x.uid===c.aimUid)??e),target=projected?.enemies.find(x=>x.uid===e.uid);
   if(projected&&target){out.spiritSpent=projected.projectedThunderSpiritSpent??0;out.hpDamage=e.hp[0]-target.hp[0];out.damage=out.hpDamage+Math.max(0,e.block-target.block);out.block=projected.block-v.block;}
  }
  if(effects.some(x=>x.poisonGuard)){
   const projected=projectPublicHand(this,options,v,c,v.enemies.find(x=>x.uid===aim)??e),target=projected?.enemies.find(x=>x.uid===e.uid);
   if(projected&&target){out.hpDamage=e.hp[0]-target.hp[0];out.damage=out.hpDamage+Math.max(0,e.block-target.block);out.block=projected.block-v.block;out.poisonGuardSpent=(projected.projectedPoisonGuardSpent??0)-(v.projectedPoisonGuardSpent??0);}
  }
  if(usesC9P9Rules(runHint)&&f.physical&&effects.some(x=>['damage','intentCleave','execute'].includes(x.type))){
   const projected=projectPublicHand(this,options,v,c,v.enemies.find(x=>x.uid===aim)??e),target=projected?.enemies.find(x=>x.uid===e.uid);
   if(projected&&target){out.hpDamage=e.hp[0]-target.hp[0];out.damage=out.hpDamage+Math.max(0,e.block-target.block);out.block=projected.block-v.block;out.heal=Math.max(0,projected.hp[0]-v.hp[0]);out.intentSpent=(projected.projectedIntentSpent??0)-(v.projectedIntentSpent??0);}
  }
  if(usesC9P10Rules(runHint)&&this.publicDefinition(c.id)?.fusionStyles?.includes('shell')){
   const projected=projectPublicHand(this,options,v,c,v.enemies.find(x=>x.uid===aim)??e),target=projected?.enemies.find(x=>x.uid===e.uid);
   if(projected&&target){out.hpDamage=e.hp[0]-target.hp[0];out.damage=out.hpDamage+Math.max(0,e.block-target.block);out.block=projected.block-v.block;out.heal=Math.max(0,projected.hp[0]-v.hp[0]);}
  }
  return out;
 };
 // Price only the counterattack that the visible, surviving attackers can
 // trigger. Ward and locked block cannot fund a free retaliation.
 p.reactiveReturn=function(v,block=v.block,spikes=v.statusMap?.spikes??0,ward=v.statusMap?.ward??0){
  if(!usesC8P2Rules(runHint)||v.statusMap?.blockShield||spikes<=0||block<=0)return 0;
  let hp=v.hp[0],total=0,guardUsed=false,paidBlock=0;const scale=this.hasRelic('玄龟甲')?1.25:1;
  const shellCount=v.statusMap?.shellGuard??Object.entries(this.memory.deckCounts??{}).filter(([id])=>id!=='guard'&&cards[id]?.style==='shell').reduce((n,[,count])=>n+count,0);
  const tmShell=usesC8P6Rules(runHint)&&options.difficulty==='trueMartial'&&this.hasRelic('玄龟甲');
  const shellGuard=tmShell||usesC8P3Rules(runHint)&&options.difficulty!=='trueMartial'&&shellCount>=4;
  for(const e of v.enemies.filter(x=>x.hp[0]>0)){
   const s=e.statusMap??{};
   if(s.stun||s.chaos||s.bind&&e.intentType!=='block'||(s.bleed??0)+(s.burn??0)+(s.bleed?3:0)>=e.hp[0]+e.block)continue;
   const attack=Math.max(0,e.attack??0),absorbed=Math.min(ward,attack);ward-=absorbed;
   const spent=Math.min(block,attack-absorbed);block-=spent;hp-=attack-absorbed-spent;
   if(hp<=0)break;
   const damage=Math.floor(Math.min(spent*C8P2_SPIKE_RETURN_RATIO,spikes*3)*scale);
   if(damage>0){total+=Math.min(damage,e.hp[0]+e.block);spikes--;paidBlock+=spent;if(shellGuard&&(usesC8P12Rules(runHint)?paidBlock:spent)>=C8P3_SHELL_GUARD_SPEND&&!guardUsed){block+=C8P3_SHELL_GUARD;guardUsed=true;}}
   if(spikes<=0||block<=0)break;
  }
  return total;
 };
 p.score=function(c,v,e){
  c={...c,aimUid:e?.uid};
  let value=score.call(this,c,v,e);if(value<=-1000)return value;
  const out=this.estimate(c,v,e),f=out.f,th=this.threat(v);
  if(usesC8P2Rules(runHint)){
   const enemies=v.enemies.map(target=>{const affected=f.aoe||target.uid===e?.uid,hit=affected?this.estimate(c,v,target):null;return {...target,hp:[Math.max(0,target.hp[0]-(hit?.hpDamage??0)),target.hp[1]],statusMap:affected&&f.control&&!target.statusMap?.controlRecovery&&!target.statusMap?.controlResist?{...target.statusMap,stun:1}:target.statusMap};});
   const after={...v,hp:[Math.min(v.hp[1],v.hp[0]+out.heal-f.pay),v.hp[1]],enemies};
   const ward=(v.statusMap?.ward??0)+(f.ward?f.ward+Math.floor((c.boost??0)/2):0);
   value+=(this.reactiveReturn(after,Math.max(0,v.block+out.block),out.projectedSpikes,ward)-this.reactiveReturn(v))*1.1;
  }
  if(out.block<0){
   const spent=-out.block,shellValue=this.memory.profile==='龟壳'||v.hand.some(x=>this.facts(x).reflect),oldPenalty=out.block*(3.1+(shellValue?.8:.2));
   const demand=Math.max(0,th.incoming-th.ward)+th.dot,after=Math.max(0,v.block+out.block);
   const immediateRisk=Math.max(0,demand-after)-Math.max(0,demand-v.block);
   const reserveLoss=Math.min(spent,Math.max(0,demand*1.5+12-after));
   // Spending excess shield is an offensive resource choice, not HP damage.
   value-=oldPenalty;value-=immediateRisk*3.1+reserveLoss*.25+Math.max(0,spent-reserveLoss)*.03;
  }
  if(out.spiritSpent)value-=out.spiritSpent*2;
  if(out.poisonGuardSpent)value-=out.poisonGuardSpent*1.8;
  const poisonSpend=cardDefinitionForRun(runHint,cards[c.id])?.effects?.find(x=>x.poisonGuardConsumeRatio>0)?.poisonGuardConsumeRatio??0;
  if(poisonSpend){
   const cost=v.enemies.filter(x=>x.hp[0]>0).reduce((sum,target)=>sum+Math.ceil((target.statusMap?.poison??0)*poisonSpend),0);
   // Use the same 1.8 value per layer as poison added by the base policy.
   value-=cost*1.8;
  }
  const targets=f.aoe?v.enemies.filter(x=>x.hp[0]>0):e?[e]:[];
  for(const target of targets){const hit=this.estimate(c,v,target);if(hit.hpDamage>=target.hp[0]&&hit.damage<target.hp[0]+target.block)value+=(f.aoe?70:80)+target.attack*(f.aoe?2:2.5);}
  return value;
 };
 return p;
}
