import {usesC9P8Rules,usesC9P9Rules} from '../src/core/difficulties.js';
import {publicStatusIntent} from './public-status-intent.mjs';
import {poisonGuardPayment} from '../src/core/poison-guard-payment.js';
import {usesC8P8Rules,usesC8P5Rules,CURRENT_RULES_VERSION,tuningForRun} from '../src/core/difficulties.js';
import {bleedHitConsumptionForRun,bleedHitSpendsThroughStasisForRun} from '../src/core/rules.js';
// Pure arithmetic over public card rules, visible combat resources and the
// policy's own observed-action memory. No game reducer, seed, draw order or
// outcome statistics enter this function. Draws are not invented: their new
// cards remain absent and the next actual observation invalidates the plan.
export function projectPublicHand(p,options,v,card,enemy){
 const def=p.publicDefinition(card.id),effects=def?.effects??[];
 const known=new Set(['damage','block','doubleBlock','heal','loseHp','gainEnergy','status','execute','shellReflect','spikeBurst','thunderMark','amplifyDebuffs','poisonBurst','bleedSiphon','bloodHarvest','intentCleave','draw','recoverDiscard']);
 if(!effects.length||card.cost>v.energy[0]||effects.some(e=>!known.has(e.type)))return null;
 if(/能量已满时无法打出/.test(card.body??'')&&v.energy[0]>=v.energy[1])return null;
 const post={...v,hp:[...v.hp],energy:[v.energy[0]-card.cost,v.energy[1]],block:v.block,statusMap:{...v.statusMap},hand:v.hand.filter(c=>c.uid!==card.uid).map(c=>({...c})),enemies:v.enemies.map(e=>({...e,hp:[...e.hp],statusMap:{...e.statusMap}})),rhythm:v.rhythm?{...v.rhythm,harvested:[...(v.rhythm.harvested??[])]}:null};
 const boost=card.boost??0,bonus=Math.floor(boost/2),tm=options.difficulty==='trueMartial',has=id=>(p.memory.relicIds??[]).includes(id);
 const caps={spirit:12,battleIntent:36,thunderFireMark:3,bind:18,brittle:6,controlResist:2,clearMind:1};
 const n=(t,id)=>t.statusMap[id]??0,add=(t,id,x)=>{t.statusMap[id]=Math.min(caps[id]??Infinity,n(t,id)+x);},reduce=(t,id,x)=>{t.statusMap[id]=Math.max(0,n(t,id)-x);};
 const alive=()=>post.enemies.filter(e=>e.hp[0]>0),heal=x=>{post.hp[0]=Math.min(post.hp[1],post.hp[0]+Math.max(0,x));};
 let firstUsed=v.projectedFirstDamageUsed??p.firstDamageUsed,turnUsed=v.projectedTurnDamageUsed??p.turnDamageUsed,scaleUsed=v.projectedInverseScaleUsed??p.inverseScaleUsed;
 const used=new Set(v.projectedGuardRelicsUsed??p.guardRelicsUsed??[]),controlTargets=new Set(v.projectedControlGuardTargets??p.controlGuardTargets??[]),controlAdded=new Map();
 const oncePhysical=usesC9P8Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION,trueMartial:tm}),physicalTargets=new Set();
 const spendIntent=usesC9P9Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION,trueMartial:tm});let intentBonus=null,intentPaid=0;
 const growsIntent=def.style==='physical'&&['damage','execute','intentCleave'].some(type=>effects.some(e=>e.type===type));
 const paidCleave=effects.some(e=>e.type==='intentCleave'&&n(post,'battleIntent')>=e.spend);
 let killed=post.enemies.some(e=>e.hp[0]<=0);
 const guard=id=>{const ordinary=id==='nineSkyTribulation'&&!tm&&Object.entries(p.memory.deckCounts??{}).filter(([cid])=>p.publicDefinition(cid)?.style==='spell').reduce((sum,[,c])=>sum+c,0)>=4,key=ordinary?'ordinaryThunderGuard':id;
  if(!options.c8||(!ordinary&&(!tm||!has(id)))||used.has(key))return;
  post.block+=ordinary||id==='venomScripture'?6:8;used.add(key);
 };
 const onKill=t=>{if(t.projectedKilled)return;t.projectedKilled=true;if(has('bloodGourd')&&!killed)heal(5);killed=true;if(has('ghostLantern'))for(const other of alive())add(other,'curse',2);};
 const hit=(t,raw,{pierce=false,brittle=true}={})=>{if(t.hp[0]<=0||raw<=0)return;if(brittle&&n(t,'brittle')>0)raw=Math.ceil(raw*1.5);const absorbed=pierce?0:Math.min(t.block,raw);t.block-=absorbed;t.hp[0]=Math.max(0,t.hp[0]-raw+absorbed);if(t.hp[0]<=0)onKill(t);};
 const thunder=(t,e={})=>{while(t.hp[0]>0&&n(t,'thunderMark')>=(e.threshold??(usesC8P5Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION})&&tm&&has('nineSkyTribulation')?12:8))){guard('nineSkyTribulation');reduce(t,'thunderMark',e.threshold??(usesC8P5Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION})&&tm&&has('nineSkyTribulation')?12:8));const fire=n(t,'thunderFireMark');reduce(t,'thunderFireMark',fire);const paid=tm&&has('nineSkyTribulation')&&usesC8P8Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION}),enhanced=tm&&has('nineSkyTribulation')&&(!paid||n(post,'spirit')>=3);if(enhanced&&paid){reduce(post,'spirit',3);post.projectedThunderSpiritSpent=(post.projectedThunderSpiritSpent??0)+3;}hit(t,(e.damage??60)+(enhanced?60:0)+fire*40+n(t,'curse'),{pierce:true,brittle:false});}};
 const controlBreak=t=>{const a=['chaos','bind','stun'].map(id=>n(t,id)),types=a.filter(x=>x>0).length,total=a.reduce((s,x)=>s+x,0);if(!(types>=2&&total>=6||types===1&&Math.max(...a)>=8))return;
  let remaining=types>=2?6:8;for(const id of ['chaos','bind','stun']){const spent=Math.min(remaining,n(t,id));reduce(t,id,spent);remaining-=spent;}
  if(options.difficulty!=='beginner'){for(const id of ['chaos','bind','stun'])reduce(t,id,n(t,id));add(t,'controlRecovery',tuningForRun({difficulty:options.difficulty,trueMartial:tm,rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION}).controlRecoveryActions);if(t.intentType==='attack'&&t.attack===0||!['attack','block'].includes(t.intentType)&&!publicStatusIntent(t))t.projectedUnknownAttack=true;}
  t.block=0;add(t,'brittle',2);
 };
 const direct=(t,base,style=def.style)=>{if(t.hp[0]<=0)return;const firstPhysical=!oncePhysical||!physicalTargets.has(t.uid);if(style==='physical')physicalTargets.add(t.uid);if(style==='physical'&&spendIntent&&intentBonus===null){intentBonus=n(post,'battleIntent');reduce(post,'battleIntent',intentBonus);intentPaid+=intentBonus;if(intentPaid>0)guard('poJunLing');}let raw=base+Math.min(n(post,'spirit'),Math.max(1,def.cost)*4)+(style==='physical'&&firstPhysical?(spendIntent?intentBonus:n(post,'battleIntent')):0)+n(t,'curse');
  if(p.mature&&!firstUsed)raw+=12;if(has('thunderSeal')&&!turnUsed)raw+=4;firstUsed=true;turnUsed=true;
  if(style==='physical'&&has('berserkBrand'))raw*=2;hit(t,raw);
  if(t.hp[0]>0&&n(t,'bleed')>0){const pool=n(t,'bleed'),hint={difficulty:options.difficulty,trueMartial:tm,rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION};hit(t,pool+(p.mature?3:0));if(!bleedHitSpendsThroughStasisForRun(hint)&&n(t,'stasis')>0)reduce(t,'stasis',1);else reduce(t,'bleed',bleedHitConsumptionForRun(hint,pool));}
  if(tm&&style==='physical'&&firstPhysical&&has('poJunLing')&&(!spendIntent||intentPaid>0))hit(t,10,{pierce:true,brittle:false});
 };
 const targets=e=>e.target==='self'?[post]:e.target==='allEnemies'?alive():[alive().find(t=>t.uid===enemy.uid)??alive()[0]].filter(Boolean);
 if(def.style==='physical'&&has('berserkBrand'))post.hp[0]=Math.max(1,post.hp[0]-3);
 if(!spendIntent&&growsIntent&&n(post,'battleIntent')>=12)guard('poJunLing');
 for(const e of effects){
  if(post.hp[0]<=0)return null;
  if(!alive().length)break;
  if(e.type==='draw'){post.projectedHadDraw=true;continue;}
  if(e.type==='recoverDiscard'){post.projectedNeedsObservation=true;continue;}
  if(e.type==='gainEnergy'){post.energy[0]=Math.max(post.energy[0],Math.min(post.energy[1],post.energy[0]+(e.value??0)));continue;}
  let ts=targets(e);
  if(e.type==='intentCleave'){if(n(post,'battleIntent')>=e.spend){reduce(post,'battleIntent',e.spend);intentPaid+=e.spend;ts=alive();}for(const t of ts)direct(t,(e.value??0)+boost,'physical');continue;}
  if(e.type==='bleedSiphon'){const blood=ts.reduce((sum,t)=>sum+n(t,'bleed'),0);if(blood>0){const amount=Math.floor(blood/Math.max(1,e.ratio??3))*(tm&&has('asuraHeart')?2:1)+((e.value??0)+boost)*(tm&&has('asuraHeart')&&!usesC8P8Rules({rulesVersion:options.rulesVersion??CURRENT_RULES_VERSION})?2:1);if(amount>0){heal(amount);if(e.siphonConsumeRatio>0)for(const t of ts)reduce(t,'bleed',Math.ceil(n(t,'bleed')*e.siphonConsumeRatio));if(tm&&has('asuraHeart')&&e.asuraConsumeRatio>0)for(const t of ts)reduce(t,'bleed',Math.ceil(n(t,'bleed')*e.asuraConsumeRatio));guard('asuraHeart');}}continue;}
  if(e.type==='bloodHarvest'){const t=ts[0];if(t&&n(t,'bleed')>=e.stacks&&!(post.rhythm?.harvested??[]).includes(t.uid)){reduce(t,'bleed',e.stacks);heal(e.value??0);post.rhythm?.harvested.push(t.uid);guard('asuraHeart');}continue;}
  if(e.type==='shellReflect'){const block=post.block;if(block>0){const paid=e.spendBlockForDamage?Math.min(block,Math.ceil(block*(e.consumeRatio??e.ratio??.5))):null,raw=paid!==null?Math.floor(paid*(tm&&has('turtleShell')?1.25:1)):Math.max(1,Math.floor((Math.floor(block*(e.ratio??.5))+(e.value??0)+boost)*(tm&&has('turtleShell')?1.25:1)));for(const t of ts)hit(t,raw);post.block-=Math.min(post.block,Math.ceil(block*(e.consumeRatio??0)));}continue;}
  if(e.type==='spikeBurst'){const spikes=n(post,'spikes'),raw=Math.floor(Math.min(post.block,spikes*3)*(tm&&has('turtleShell')?1.25:1));if(raw>0){for(const t of ts)hit(t,raw,{brittle:false});reduce(post,'spikes',Math.ceil(spikes*.25));}continue;}
  for(const t of ts){
   if(e.type==='damage'){const extra=['chaos','bind','stun'].some(id=>n(t,id)>0)?e.controlledBonus??0:Math.max(n(t,'brittle')>0?e.brittleBonus??0:0,n(t,'controlRecovery')>0?e.breakRecoveryBonus??0:0);direct(t,(e.value??0)*(e.tmExecute&&t.hp[0]<=t.hp[1]*.5?2:1)+boost+extra);}
   if(e.type==='execute'){if(t.hp[0]<=t.hp[1]*(e.threshold??35)/100)hit(t,t.hp[0],{pierce:true,brittle:false});else if(e.fallbackDamage!==undefined)direct(t,e.fallbackDamage+boost);}
   if(e.type==='block'){if(e.poisonGuard){const payment=poisonGuardPayment(alive().map(t=>({uid:t.uid,hp:t.hp[0],poison:n(t,'poison')})),e.poisonGuard,enemy.uid);if(!payment.funded){if(e.fallbackPoison>0){const target=alive().find(t=>t.uid===enemy.uid);if(target)add(target,'poison',e.fallbackPoison+bonus);}continue;}for(const entry of payment.payments)reduce(post.enemies.find(t=>t.uid===entry.uid),'poison',entry.spent);post.projectedPoisonGuardSpent=(post.projectedPoisonGuardSpent??0)+payment.spent;}if(e.requiresPoisonedEnemy&&!alive().some(x=>n(x,'poison')>0))continue;if(e.poisonGuardConsumeRatio>0)for(const other of alive())reduce(other,'poison',Math.ceil(n(other,'poison')*e.poisonGuardConsumeRatio));let amount=(e.value??0)+boost;if(t===post&&has('inverseScaleArmor')&&!scaleUsed){amount+=Math.ceil(amount*.5);scaleUsed=true;}t.block+=amount;}
   if(e.type==='doubleBlock')post.block*=2;
   if(e.type==='heal'){if(t===post)heal((e.value??0)+boost);else t.hp[0]=Math.min(t.hp[1],t.hp[0]+(e.value??0)+boost);}
   if(e.type==='loseHp'){t.hp[0]=Math.max(0,t.hp[0]-(e.value??0));if(t===post&&post.hp[0]<=0)return null;}
   if(e.type==='poisonBurst'&&n(t,'poison')>0){const poison=n(t,'poison');hit(t,poison*(tm&&has('venomScripture')?2:1)+(p.mature?3:0));const spent=Math.min(poison,Math.ceil(poison*(e.consumeRatio??0)));reduce(t,'poison',spent);if(tm&&spent>=6)guard('venomScripture');if(def.style!=='spell')thunder(t,e);controlBreak(t);}
   if(e.type==='status'){
    let stacks=(e.stacks??0)+Math.min(bonus,e.mythStatusBonusCap??Infinity);
    if(t!==post&&e.status==='burn'&&has('infernoLotus'))stacks+=Math.ceil(stacks*.5);
    if(t!==post&&e.status==='bleed'&&has('bloodPrisonOath')){stacks+=Math.ceil(stacks*.5);post.hp[0]=Math.max(1,post.hp[0]-2);}
    if(t!==post&&e.status==='poison'&&has('venomousCauldron')){stacks+=Math.ceil(stacks*.5);add(post,'poison',2);}
    if(t!==post&&['stun','bind','chaos'].includes(e.status)){
     if(options.c8&&tm&&has('chaosTreasure')&&!controlTargets.size&&stacks>0){post.block+=8;controlTargets.add(t.uid);}
     if(n(t,'controlRecovery')>0)stacks=0;else{const spent=Math.min(n(t,'controlResist'),stacks);reduce(t,'controlResist',spent);stacks-=spent;}
     if(stacks>0){controlAdded.set(t.uid,(controlAdded.get(t.uid)??0)+stacks);if(has('chaosBell')){hit(t,4,{brittle:false});add(t,'controlResist',1);}}
    }
    // Current C8P3 public tuning applies poison at 1x in all difficulties.
    if(stacks>0)add(t,e.status,stacks);
    if(e.status==='thunderMark'&&def.style!=='spell')thunder(t,e);controlBreak(t);
   }
   if(e.type==='amplifyDebuffs'){for(const id of e.statuses??['burn','bleed','poison','curse','chaos','bind','stun','stasis','thunderMark','brittle'])if(n(t,id)>0)add(t,id,(e.value??0)+bonus);if(def.style!=='spell')thunder(t,e);controlBreak(t);}
   if(e.type==='thunderMark'){if(t.hp[0]>0)add(t,'thunderMark',(e.stacks??e.value??0)+Math.min(bonus,e.mythStatusBonusCap??Infinity));if(def.style!=='spell')thunder(t,e);}
  }
 }
 if(def.style==='spell')for(const t of alive().filter(t=>effects.some(e=>e.target==='allEnemies'||e.target==='enemy'&&t.uid===enemy.uid))){if(n(t,'burn')>=4&&n(t,'thunderMark')>=4){reduce(t,'burn',4);add(t,'thunderFireMark',1);}}
 for(const t of alive())if(controlAdded.has(t.uid))add(t,'controlResist',Math.min(2,controlAdded.get(t.uid)));
 if(!oncePhysical&&alive().length&&growsIntent&&(paidCleave||n(post,'battleIntent')>0))add(post,'battleIntent',7);
 for(const t of alive())thunder(t);
 // An unrevealed post-break intent cannot be a guaranteed safe branch. The
 // next real page observation will expose it; no hidden intent is consulted.
 const precedingCurse=(view,uid)=>{let total=0;for(const e of view.enemies){if(e.uid===uid)break;const s=e.statusMap,bleed=s.bleed??0,burn=s.burn??0,blood=bleed+(bleed&&p.mature?3:0),dot=s.brittle>0?Math.ceil(blood*1.5)+Math.ceil(burn*1.5):blood+burn;if(e.hp[0]<=0||s.stun||s.chaos||s.bind||dot>=e.hp[0]+e.block)continue;const intent=publicStatusIntent(e);if(intent?.status==='curse')total+=intent.stacks;if(e.followup?.status==='curse')total+=e.followup.stacks;}return total;};
 for(const t of alive()){
  const before=v.enemies.find(e=>e.uid===t.uid),controlled=['stun','chaos','bind'].some(id=>n(t,id)>0);
  if(controlled){t.attack=0;continue;}
  const oldPre=precedingCurse(v,t.uid),newPre=precedingCurse(post,t.uid),oldCurse=n(v,'curse'),newCurse=n(post,'curse');
  const oldWeakness=Math.min(5,Math.floor(n(before,'poison')/2)),newWeakness=Math.min(5,Math.floor(n(t,'poison')/2));
  if(t.intentType==='attack')t.attack=Math.max(0,before.attack-oldPre-oldCurse+oldWeakness-newWeakness)+newPre+newCurse;
  if(before.name==='黑山老妖'&&before.hp[0]>before.hp[1]/2&&t.hp[0]<=t.hp[1]/2)t.attack+=2*v.turn;
 }
 post.projectedIntentSpent=(v.projectedIntentSpent??0)+intentPaid;
 post.projectedInverseScaleUsed=scaleUsed;post.projectedFirstDamageUsed=firstUsed;post.projectedTurnDamageUsed=turnUsed;post.projectedGuardRelicsUsed=[...used];post.projectedControlGuardTargets=[...controlTargets];
 const normalCost=c=>Math.max(0,(c.printedCost??p.publicDefinition(c.id)?.cost??c.cost)-(p.publicDefinition(c.id)?.energyDiscount??0)-1);
 if(def.mythTags?.includes('洪荒')&&card.cost===0&&normalCost(card)>0)for(const c of post.hand)if(p.publicDefinition(c.id)?.mythTags?.includes('洪荒')&&c.cost===0)c.cost=normalCost(c);
 // Copies share the advertised once-per-turn light-cost use.
 if(def.energyDiscountPerTurn===1)for(const c of post.hand)if(c.id===card.id)c.cost=def.cost;
 for(const c of post.hand)c.disabled=c.cost>post.energy[0];
 return post;
}
