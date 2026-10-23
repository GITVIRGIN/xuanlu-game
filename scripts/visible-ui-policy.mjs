import {cards,relics,shopItems} from '../src/core/data.js';
import {previewRelicVitals} from '../src/ui/relicRewardPreview.js';
import {relicFeatures,scoreRelicOption} from './relic-decision-policy.mjs';
export const VISIBLE_UI_POLICY_VERSION='visible-ui-2.7-visible-cleanse-value';
const profileLabels={physical:'物理',spell:'法术',bleed:'流血',poison:'中毒',control:'控制',shell:'龟壳'};
export function createVisiblePolicy({profile='physical',mode='costAware',memory=null,mature=true}={}){
 const m=memory||{};m.profile=profileLabels[profile]||profile;m.rewards??={};m.pickedRoles??={};m.visited??={};m.relicNames??=[];m.relicIds??=[];m.deckCounts??={};
 const p={memory:m,audit:{active:m},mode,mature};
 p.hasRelic=function(name){return this.memory.relicNames.includes(name);};
 p.num=(s=>Number(String(s||'').match(/-?\d+/)?.[0]||0));
 p.pair=(s=>String(s||'').match(/(\d+)\s*\/\s*(\d+)/)?.slice(1).map(Number)||null);
 p.baseFacts=(function(c){const t=c.body,amount=re=>[...t.matchAll(re)].reduce((n,m)=>n+Number(m[1]),0);return {damage:amount(/造成\s*(\d+)\s*(?:点)?(?:直接)?伤(?:害)?/g),hits:/连续.*(?:两|二|2)次/.test(t)?2:1,block:amount(/获得\s*(\d+)\s*(?:点)?格挡/g),heal:amount(/(?:回复|恢复)\s*(\d+)\s*(?:点)?生命/g),pay:amount(/(?:失去|消耗|支付|损失)\s*(\d+)\s*(?:点)?生命/g),bleed:amount(/施加\s*(\d+)\s*层流血/g),poison:amount(/施加\s*(\d+)\s*层毒瘴/g),burn:amount(/施加\s*(\d+)\s*层灼烧/g),marks:amount(/施加\s*(\d+)\s*层(?:雷痕|雷印)/g),gain:amount(/(?:获得|回复)\s*(\d+)\s*(?:点)?能量/g),draw:amount(/抽\s*(\d+)\s*张/g),intent:amount(/获得\s*(\d+)\s*层战意/g),spirit:amount(/获得\s*(\d+)\s*(?:点|层)灵气/g),spikes:amount(/(\d+)\s*层荆棘/g),ward:amount(/(\d+)\s*层护体/g),aoe:/所有敌人|全体敌人|每名敌人/.test(t),recover:/弃牌堆.*(?:回|取|加入手牌)|回收/.test(t),control:/施加[^。]*(?:离间|禁锢|束缚|混乱|眩晕)/.test(t),siphon:/流血层数.*%.*回复|流血.*(?:吸取|汲血|回复)|回复.*流血/.test(t),thunderBurst:/立即触发天劫/.test(t),poisonBurst:((this.publicDefinition?.(c.id)??cards[c.id])?.effects?.some(e=>e.type==='poisonBurst')??/触发(?:目标)?(?:当前)?毒瘴|引爆[^。]*毒瘴/.test(t.replace(/\s+/g,''))),reflect:/反震|反射/.test(t),reflectPct:Number(t.match(/格挡\s*(\d+)%/)?.[1]||0)/100,doubleBlock:/格挡翻倍|格挡.*翻倍/.test(t),cleanse:/净化|清除.*负面|消除.*负面/.test(t),amplify:Number(t.match(/各增加\s*(\d+)\s*层/)?.[1]||0),physical:c.text.includes('物理')};});
 p.facts=(function(c){const f=this.baseFacts(c);f.siphon=/流血层数|(?:按|根据).{0,20}流血|流血.{0,15}(?:总和|半数|一半|吸取|汲血)/.test(c.body);return f;});
 p.threat=(function(v){const sm=v.statusMap||{};let damage=0;for(const e of v.enemies.filter(e=>e.hp[0]>0)){const s=e.statusMap||{};if((s.bleed||0)+(s.burn||0)+(s.bleed?3:0)>=e.hp[0]+e.block)continue;if(s.stun||s.chaos||s.bind&&e.intentType!=='block')continue;damage+=e.attack;}return {incoming:damage,dot:(sm.bleed||0)+(sm.poison||0)+(sm.burn||0),ward:sm.ward||0,need:Math.max(0,damage-v.block-(sm.ward||0))};});
 p.estimate=(function(c,v,e){const f=this.facts(c),s=e?.statusMap||{},own=v.statusMap||{},boost=c.boost||0,statusBoost=Math.floor(boost/2),p=this.audit.active?.profile;let base=f.damage;if((c.id==='curseKill'||/被控/.test(c.body))&&!s.chaos&&!s.bind&&!s.stun)base=Math.min(base,8);if(/低于\s*50%.*翻倍/.test(c.body)&&e&&e.hp[0]<e.hp[1]*.5)base*=2;let damage=base?((base+boost+Math.min(own.spirit||0,(c.printedCost||c.cost)<=1?4:(c.printedCost||c.cost)===2?8:12)+(f.physical?(own.battleIntent||0):0)+(s.curse||0))*f.hits):0;const cardDamage=damage;if(base&&f.physical&&this.hasRelic('破军令'))damage+=10*f.hits;if(base&&s.bleed)damage+=Math.max(0,s.bleed-(f.hits-1)/2)*f.hits+3*f.hits;const marks=(s.thunderMark||0)+(f.marks?f.marks+statusBoost:0)+(f.amplify&&s.thunderMark?f.amplify:0);if(f.marks||f.amplify&&s.thunderMark)damage+=Math.floor(marks/8)*(this.hasRelic('九天雷劫')?120:55);if(f.thunderBurst&&(s.thunderMark||0)>=3)damage+=this.hasRelic('九天雷劫')?120:55;if(f.poisonBurst)damage+=(s.poison||0)*(this.hasRelic('万毒真经')?2:1)+(s.poison?3:0);let block=f.block?f.block+boost:0;if(f.doubleBlock)block+=v.block;let heal=f.heal?f.heal+boost:0;if(f.siphon){const blood=f.aoe?v.enemies.reduce((n,x)=>n+(x.statusMap.bleed||0),0):s.bleed||0;heal+=Math.floor(blood*.5)*(this.hasRelic('修罗心')?2:1);}if(f.reflect){const scale=this.hasRelic('玄龟甲')?1.25:1;if(f.reflectPct)damage+=(v.block+block)*f.reflectPct*scale;else if(/立即反射/.test(c.body))damage+=Math.min(v.block+block,((own.spikes||0)+f.spikes+statusBoost)*3)*scale;}if(/低于\s*25%.*斩杀/.test(c.body)&&e&&e.hp[0]<e.hp[1]*.25)damage=Math.max(damage,e.hp[0]+e.block);return {f,damage,block,heal,cardDamage};});
 p.score=(function(c,v,e){if(c.disabled||c.cost>v.energy[0])return -10000;const {f,damage,block,heal}=this.estimate(c,v,e),th=this.threat(v),own=v.statusMap||{},s=e?.statusMap||{},alive=v.enemies.filter(x=>x.hp[0]>0),deficit=v.hp[1]-v.hp[0];if(f.pay>=v.hp[0])return -10000;let score=0;if(f.aoe){for(const enemy of alive){const hit=this.estimate(c,v,enemy).damage;score+=Math.min(enemy.hp[0]+enemy.block,hit)*1.25/Math.max(1,c.cost);if(hit>=enemy.hp[0]+enemy.block&&hit>0)score+=70+enemy.attack*2;}}else{score+=Math.min(e?.hp[0]+e?.block||0,damage)*1.35/Math.max(1,c.cost);if(e&&damage>=e.hp[0]+e.block&&damage>0)score+=80+e.attack*2.5;}if(block){score+=Math.min(block,th.need+th.dot)*3.1;if(this.audit.active?.profile==='龟壳'||v.hand.some(x=>this.facts(x).reflect))score+=Math.min(block,Math.max(0,90-v.block))*.8;else score+=Math.min(block,Math.max(0,22-v.block))*.2;}score+=Math.min(heal,deficit+f.pay)*(v.hp[0]<v.hp[1]*.45?4.2:2);if(f.heal&&!deficit&&!f.pay&&!damage)score-=25;const gain=Math.min(f.gain,Math.max(0,v.energy[1]-v.energy[0]+c.cost));if(gain>c.cost)score+=(gain-c.cost)*55;else if(gain>0)score+=3;if(f.draw&&v.hand.length<=10)score+=f.draw*(v.hand.length<6?18:7);if(f.recover)score+=v.energy[0]>c.cost?12:3;const mult=f.aoe?alive.length:1;score+=(f.bleed*1.8+f.poison*(this.hasRelic('万毒真经')?3:1.8)+f.burn*1.2+f.marks*1.4)*mult;if(f.control){const protectedTarget=s.controlRecovery>0;const active=s.stun||s.chaos||s.bind;score+=protectedTarget?0:s.controlResist>0?4:active?3:Math.min(e?.attack||0,th.incoming)*3+12;}score+=Math.min(f.intent,Math.max(0,36-(own.battleIntent||0)))*2;score+=Math.min(f.spirit,Math.max(0,12-(own.spirit||0)))*2;score+=f.spikes*(this.audit.active?.profile==='龟壳'?3:1.5)+f.ward*2;if(f.cleanse)score+=Math.min(th.dot+(own.curse||0),25)*3;if(f.amplify)score+=(s.poison||s.bleed||s.burn?12:0);if(e?.anchor&&alive.length>1&&damage>0)score+=8;if(f.thunderBurst&&(s.thunderMark||0)<3&&!f.damage)score-=50;if(f.poisonBurst&&!s.poison&&!f.block)score-=20;if(f.pay&&v.hp[0]-f.pay+heal<=Math.max(0,th.need-block)+th.dot&&!(damage>=e.hp[0]+e.block))score-=90;if(/能量已满时无法打出/.test(c.body)&&v.energy[0]>=v.energy[1])return -10000;return score-f.pay*2-c.cost*.4;});
 p.rewardScore=(function(c,v){const f=this.facts(c);let s=10+({common:0,uncommon:5,rare:12,legendary:18}[c.rarity]||0);if(c.text.includes(this.audit.active.profile))s+=18;s+=f.damage/Math.max(1,c.cost)*.8+f.block/Math.max(1,c.cost)*.65+f.poison*.8+f.bleed*.7+f.burn*.6+f.marks;const counts=this.audit.active.pickedRoles||{};if(f.gain||f.draw)s+=18;if(f.heal||f.siphon)s+=counts.heal?13:32;if(f.block)s+=counts.defense?5:18;if(f.control)s+=13;if(f.recover)s+=12;if(f.reflect&&this.audit.active.profile==='龟壳')s+=16;if(c.cost>v.energy[1]+1)s-=25;if(f.pay&&v.hp[0]<25)s-=20;s-=(this.audit.active.rewards[c.id]||0)*6;if(v.deck[0]>=v.deck[1])s-=35;return s;});

 p.cardScoreBase=p.score;p.cardRewardBase=p.rewardScore;p.estimateBase=p.estimate;
 p.textFacts=p.facts;p.facts=function(c){const result=this.textFacts(c);if(cards[c.id])result.physical=cards[c.id].style==='physical';return result;};
 p.features=function(){return relicFeatures(Object.entries(this.memory.deckCounts).flatMap(([id,n])=>Array(Math.max(0,n)).fill(id)),cards);};
 p.beginView=function(v){
   const battleKey=v.enemies.map(e=>e.uid).join('|');
   if(battleKey&&this.battleKey!==battleKey){this.battleKey=battleKey;this.firstDamageUsed=false;}
   const turnKey=v.floor+'/'+v.turn+'/'+battleKey;
   if(turnKey!==this.turnKey){this.turnKey=turnKey;this.turnDamageUsed=false;this.playCount=0;this.tried=new Set();}
   if(v.knownDeckCounts)this.memory.deckCounts={...v.knownDeckCounts};
   if(v.knownRelicIds){this.memory.relicIds=[...v.knownRelicIds];this.memory.relicNames=v.knownRelicIds.map(id=>relics[id]?.name).filter(Boolean);}
 };
 p.estimate=function(c,v,e){
   const result=this.estimateBase(c,v,e),f=result.f;
   if(f.damage>0){
     const firstTarget=!f.aoe||e?.uid===v.enemies.find(x=>x.hp[0]>0)?.uid;
     const bonus=firstTarget?((this.mature&&!this.firstDamageUsed?12:0)+(this.hasRelic('雷部印')&&!this.turnDamageUsed?4:0)):0;
     result.damage+=bonus;
     if(f.physical&&this.hasRelic('狂战烙印')){
       result.damage+=result.cardDamage+bonus;
     }
     result.openingBonus=bonus*(f.physical&&this.hasRelic('狂战烙印')?2:1);
   }
   return result;
 };
 p.score=function(c,v,e){
   let score=this.cardScoreBase(c,v,e);if(score<=-1000)return score;
   const hit=this.estimate(c,v,e).damage;
   if(hit>0&&e&&hit<e.hp[0]+e.block){
     for(const other of v.hand){
       if(other.index===c.index||other.disabled||c.cost+other.cost>v.energy[0])continue;
       const f=this.facts(other);if(this.facts(c).pay+f.pay>=v.hp[0])continue;
       const next=this.estimate(other,v,e),follow=next.damage-((this.facts(c).damage||this.facts(c).poisonBurst)?(next.openingBonus||0):0);
       const margin=e.statusMap.bleed&&!e.statusMap.stasis?2:0;
       if(follow>0&&hit+follow-margin>=e.hp[0]+e.block){score+=60+e.attack*2;break;}
     }
   }
   return score;
 };
 p.rewardScore=function(c,v){
   if(c.disabled)return -1000;
   if(v.deck[0]>=v.deck[1])return 15;
   const d=cards[c.id]||{},counts=this.memory.deckCounts;
   if(d.heavenlyTrigger){return counts[d.triggerTripleCardId]?-200:480+(v.floor>=19?100:0)-(v.hp[0]<v.hp[1]*.35?80:0);}
   if(d.fusionTier===2){
     const routeIds=Object.keys(counts).filter(id=>cards[id]?.fusionRoute===d.fusionRoute&&counts[id]>0),n=routeIds.length;
     let value=({base:90,commit:110,formed:150,highrollA:190,highrollB:190,mastery:270}[d.fusionStage]||50);
     if(d.fusionStage==='base'&&n===0&&v.floor<=6)value+=35;
     if(d.fusionStage==='commit'&&n===1)value+=60;
     if(d.fusionStage==='formed'&&n===2)value+=70;
     if(d.fusionStage==='mastery'&&n>=4)value+=80;
     if((d.fusionStyles||[]).some(s=>profileLabels[s]===this.memory.profile))value+=40;
     if(v.hp[0]<v.hp[1]*.35)value-=60;
     if(counts[c.id])value-=25*counts[c.id];
     return value;
   }
   const order=['physical','spell','bleed','poison','control','shell'];
   const primary=Object.keys(profileLabels).find(id=>profileLabels[id]===this.memory.profile),i=order.indexOf(primary);
   const bridge=i>=0&&[order[(i+5)%6],order[(i+1)%6]].includes(d.style)?18:0;
   return this.cardRewardBase(c,v)+bridge-(v.deck[0]>24?(v.deck[0]-24)*3:0);
 };
 p.otherScore=function(r,v){
   if(r.disabled)return -1000;
   if(r.relicId){return scoreRelicOption({hp:v.hp[0],maxHp:v.hp[1],floor:v.floor,trueMartial:true,relics:this.memory.relicIds}, {value:r.relicId,bloodSacrifice:r.bloodSacrifice},this.features(),this.mode);}
   if(/异兆|玄箓残片/.test(r.text))return 10000;
   const heal=this.num(r.text.match(/(?:回复|恢复)\s*\d+\s*(?:点)?生命/)?.[0]);
   if(heal)return Math.min(heal,v.hp[1]-v.hp[0])*(v.hp[0]<v.hp[1]*.65?3.8:1.5)+(v.hp[0]<Math.max(12,v.hp[1]*.25)?2000:0);
   if(/剔|斩念/.test(r.text))return this.badBasics()>0&&v.deck[0]>12?35:0;
   if(/获得\s*\d+\s*金/.test(r.text))return 15;
   return 0;
 };
 p.badBasics=function(){return ['strike','guard','yellowCharm','meditate'].reduce((n,id)=>n+(this.memory.deckCounts[id]||0),0);};
 p.shopScore=function(item,v){
   if(item.disabled)return -1000;const t=item.text,definition=Object.values(shopItems).find(x=>x.name===item.name);let value=0;
   if(/回复.*生命|疗伤|补血/.test(t))value=v.hp[1]-v.hp[0]>8?90:0;
   if(/生命上限|最大生命/.test(t))value=55;
   if(/能量上限|最大能量/.test(t))value=100;
   if(/手牌上限/.test(t))value=60;
   if(/战斗.*回复|每场.*回复/.test(t))value=75;
   if(/剔除|剔牌|删除/.test(t))value=v.deck[0]>12&&this.badBasics()>0?28:0;
   if(/遗物|残片/.test(t))value=Math.max(value,38);
   if(/牌组上限/.test(t)&&v.deck[0]>v.deck[1]-3)value=45;
   if(definition?.effects?.some(e=>e.type==='rareCard')&&v.deck[0]<23)value=Math.max(value,25);
   // Cleansing has value even at full HP; only count visible, present statuses.
   const cleansed=(definition?.effects??[]).filter(e=>e.type==='cleanse').reduce((n,e)=>n+Math.max(0,v.statusMap?.[e.status]??0),0);
   if(cleansed>0)value=Math.max(value,80+Math.min(80,cleansed*8));
   const pay=(definition?.effects||[]).filter(e=>e.type==='loseHp').reduce((n,e)=>n+(e.value||0),0);
   if(pay&&(v.hp[0]-pay<Math.max(35,v.hp[1]*.6)||this.badBasics()===0))return -1000;
   return value-pay;
 };
 p.decide=function(v){
   this.beginView(v);
   if(v.purge){const allowed=v.purgeCards.filter(c=>!c.disabled),order=['yellowCharm','strike','guard','meditate'],qualityView={...v,deck:[0,v.deck[1]]};allowed.sort((a,b)=>(order.includes(a.id)?order.indexOf(a.id):10+this.rewardScore(a,qualityView))-(order.includes(b.id)?order.indexOf(b.id):10+this.rewardScore(b,qualityView)));return allowed.length?{kind:'purge',index:allowed[0].index,card:allowed[0]}:{kind:'completePurge'};}
   if(v.recovery){const options=v.recoveryCards.filter(c=>!this.facts(c).recover),e=v.enemies.find(e=>e.hp[0]>0);if(!options.length)return {kind:'skipRecovery'};options.sort((a,b)=>this.score({...b,disabled:false},{...v,energy:[v.energy[1],v.energy[1]]},e)-this.score({...a,disabled:false},{...v,energy:[v.energy[1],v.energy[1]]},e));return {kind:'recover',index:options[0].index,card:options[0]};}
   if(v.phase==='route'){
     const visits=this.memory.visited[v.floor]||[];let node=v.routes.find(r=>/route-shop/.test(r.kind)&&v.gold>=30&&!visits.includes('shop'));
     if(!node&&v.hp[0]>=Math.max(60,v.hp[1]*.9)&&v.floor<=15&&!visits.includes('side'))node=v.routes.find(r=>/route-side/.test(r.kind));
     node??=v.routes.find(r=>/route-main/.test(r.kind));if(!node)throw new Error('Missing public route');return {kind:'route',index:node.index,routeKind:/route-shop/.test(node.kind)?'shop':/route-side/.test(node.kind)?'side':'main'};
   }
   if(v.phase==='reward'){
     const choices=[...v.rewards.map(card=>({kind:'cardReward',index:card.index,card,score:this.rewardScore(card,v)})),...v.otherRewards.map(other=>({kind:'otherReward',index:other.index,other,score:this.otherScore(other,v)}))].sort((a,b)=>b.score-a.score);
     const best=choices[0];if(!best||best.score<=0)return {kind:'skipReward',review:choices};return {...best,review:choices.map(c=>({kind:c.kind,index:c.index,name:c.card?.name||c.other?.text.slice(0,90),score:c.score}))};
   }
   if(v.phase==='shop'){const items=v.shop.map(item=>({item,score:this.shopScore(item,v)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);return items.length?{kind:'buy',index:items[0].item.index,item:items[0].item,score:items[0].score}:{kind:'leaveShop'};}
   if(v.phase==='combat'){
     if(this.playCount>=900)throw new Error('Long legal turn needs review; do not force a losing end-turn');
     const live=v.enemies.filter(e=>e.hp[0]>0);if(!live.length)throw new Error('No live visible enemy');
     const key=JSON.stringify([v.hp,v.energy,v.block,v.statusMap,v.hand.map(c=>[c.id,c.cost,c.disabled]),live.map(e=>[e.uid,e.hp,e.block,e.statusMap])]);
     let best=null;for(const card of v.hand)for(const enemy of live){const actionKey=key+'/'+card.id+'/'+enemy.uid;if(this.tried.has(actionKey))continue;const score=this.score(card,v,enemy);if(!best||score>best.score)best={kind:'play',index:card.index,targetIndex:enemy.index,card,enemy,score,actionKey};}
     if(best&&best.score>.1){if(!best.enemy.selected)return {kind:'target',index:best.enemy.index,enemy:best.enemy};return best;}
     const discard=v.hand.filter(c=>c.discard).map(card=>({card,score:this.score({...card,disabled:false},{...v,energy:[v.energy[1],v.energy[1]]},live[0])})).sort((a,b)=>a.score-b.score)[0];
     return discard?{kind:'discard',index:discard.card.index,card:discard.card}:{kind:'endTurn'};
   }
   throw new Error('Unexpected public phase '+v.phase);
 };
 p.commit=function(d,before,after){
   if(d.kind==='route'){const list=this.memory.visited[before.floor]||(this.memory.visited[before.floor]=[]);list.push(d.routeKind);}
   if(d.kind==='cardReward'){
     const id=d.card.id,f=this.facts(d.card);this.memory.rewards[id]=(this.memory.rewards[id]||0)+1;
     if(before.deck[0]<before.deck[1]){const granted=cards[id]?.heavenlyTrigger?cards[id].triggerTripleCardId:id;this.memory.deckCounts[granted]=(this.memory.deckCounts[granted]||0)+1;}
     if(f.heal||f.siphon)this.memory.pickedRoles.heal=(this.memory.pickedRoles.heal||0)+1;if(f.block)this.memory.pickedRoles.defense=(this.memory.pickedRoles.defense||0)+1;
   }
   if(d.kind==='purge'&&this.memory.deckCounts[d.card.id])this.memory.deckCounts[d.card.id]--;
   if(d.kind==='otherReward'&&d.other.relicId&&!this.memory.relicIds.includes(d.other.relicId)){this.memory.relicIds.push(d.other.relicId);this.memory.relicNames=this.memory.relicIds.map(id=>relics[id]?.name).filter(Boolean);}
   if(d.kind==='buy'){const item=Object.values(shopItems).find(x=>x.name===d.item.name);for(const effect of item?.effects||[])if(effect.type==='relic'&&!this.memory.relicIds.includes(effect.value))this.memory.relicIds.push(effect.value);this.memory.relicNames=this.memory.relicIds.map(id=>relics[id]?.name).filter(Boolean);}
   if(d.kind==='play'){
     this.playCount++;this.tried.add(d.actionKey);
     if(this.facts(d.card).damage>0||this.facts(d.card).poisonBurst){this.firstDamageUsed=true;this.turnDamageUsed=true;}
   }
 };
 p.exportState=function(){return {battleKey:this.battleKey,turnKey:this.turnKey,firstDamageUsed:this.firstDamageUsed,turnDamageUsed:this.turnDamageUsed,playCount:this.playCount,tried:[...(this.tried||[])]};};
 p.restoreState=function(saved){if(!saved)return;for(const key of ['battleKey','turnKey','firstDamageUsed','turnDamageUsed','playCount'])this[key]=saved[key];this.tried=new Set(saved.tried||[]);};
 if(m.policyState)p.restoreState(m.policyState);
 return p;
}
