import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root=new URL('../',import.meta.url).href;
const imp=p=>import(root+'src/core/'+p+'.js');
const {createInitialState,startRun,makeCard}=await imp('state');
const {cards}=await imp('data');
const {C9P10_RULES_VERSION:OLD,C9P11_RULES_VERSION:NEW,SUPPORTED_RULES_VERSIONS}=await imp('difficulties');
const {DUAL_FUSION_PAIRS,fusionRouteProgress,masteredFusionRoutes,eligibleHeavenlyTriggers,routeStageAllowed}=await imp('archetypes');
const {generateRewards,chooseReward,skipReward}=await imp('rewards');
const {prepareRouteChoice,selectNode}=await imp('nodes');
const {startCombat,previewEnemyIntent}=await imp('combat');
const {finishCombatIfWon}=await imp('combat-settlement');
const {awakenHeavenlySiege,remainingHeavenlyWaves}=await imp('heavenly-siege');
const {encodeSave,decodeSave}=await imp('save-codec');
const {executeGameCommand}=await imp('reducer');
const {stateFingerprint}=await imp('replay');
function fresh(style='physical',version=NEW){return startRun(createInitialState(),{seed:48221104,trueMartialStyle:style,rulesVersion:version});}
function node(s,f,type='main'){s.run.floor=f;s.run.currentNode={id:type+'_'+f,type,tier:Math.min(5,Math.ceil(f/5)),rewardKind:f%5===0?'bossPremium':'normal'};s.phase='reward';return s;}
function fillRoute(s,key){for(const c of Object.values(cards).filter(c=>c.fusionTier===2&&c.fusionRoute===key))s.run.deck.push(makeCard(s.run,c.id));}
test('new version preserves old rules and all card/effect strength files',async()=>{
 assert(SUPPORTED_RULES_VERSIONS.includes(OLD));assert(SUPPORTED_RULES_VERSIONS.includes(NEW));
 for(const p of ['src/core/data.js','src/core/card-definition.js','src/core/effects.js']){
  const expected=JSON.parse(await readFile(new URL('./fixtures/c9p10-strength-sha256.json',import.meta.url),'utf8'));
  const a=await readFile(new URL(p,root));
  assert.equal(createHash('sha256').update(a).digest('hex'),expected[p],p);
 }
});
test('six routes each have a complete deliberate progression by floor14',()=>{
 for(const pair of DUAL_FUSION_PAIRS){
  const s=fresh(pair[0]),key=pair.join('+');
  for(const floor of [4,6,8,10,12,14]){
   node(s,floor);s.run.rewards=generateRewards(s);
   const r=s.run.rewards.find(r=>r.id.startsWith('reward_growth_')&&cards[r.value]?.fusionRoute===key);
   assert(r,`${key} missing next stage at${floor}: `+s.run.rewards.map(r=>r.value));
   const before=s.run.deck.length;chooseReward(s,r.id);assert.equal(s.run.deck.length,before+1);
  }
  const p=fusionRouteProgress(s.run)[key];assert.equal(p.routeCardCount,6);assert(p.hasMastery);assert(masteredFusionRoutes(s.run).some(r=>r.routeKey===key));
 }
});
test('all six heavenly outcomes are offered explicitly after a matching mastered route',()=>{
 for(const triple of Object.values(cards).filter(c=>c.heavenlyTrigger)){
  const s=fresh(triple.triggerRoutes[0].split('+')[0]);fillRoute(s,triple.triggerRoutes[0]);node(s,15);s.run.rewards=generateRewards(s);
  assert(s.run.rewards.some(r=>r.value===triple.id));const r=s.run.rewards.find(r=>r.value===triple.id);chooseReward(s,r.id);
  assert(s.run.deck.some(c=>c.cardId===triple.triggerTripleCardId));assert(s.run.heavenlySiege);assert.equal(s.run.heavenlySiege.battlesWon,0);
  assert(s.run.guaranteedNextHand.includes(s.run.deck.at(-1).uid));assert.match(s.message,/天尊契机/);
 }
});
test('a full deck converted to gold never starts siege or counts as formation',()=>{
 const s=fresh();fillRoute(s,'physical+spell');node(s,24);while(s.run.deck.length<s.run.deckLimit)s.run.deck.push(makeCard(s.run,'strike'));
 s.run.rewards=generateRewards(s);const r=s.run.rewards.find(r=>cards[r.value]?.heavenlyTrigger);chooseReward(s,r.id);
 assert(!s.run.heavenlySiege);assert(!s.run.deck.some(c=>cards[c.cardId]?.fusionTier===3));
});
test('old timing remains frozen while new timing still requires owned route prerequisites',()=>{
 const s=fresh();fillRoute(s,'physical+spell');const formed=Object.values(cards).find(c=>c.fusionRoute==='physical+spell'&&c.fusionStage==='formed');
 s.run.floor=8;assert(routeStageAllowed(s.run,formed));s.run.rulesVersion=OLD;assert(!routeStageAllowed(s.run,formed));
 s.run.floor=12;assert.equal(eligibleHeavenlyTriggers(s.run).length,0);s.run.rulesVersion=NEW;assert.equal(eligibleHeavenlyTriggers(s.run).length,2);
 const unformed=fresh();unformed.run.floor=24;assert.equal(eligibleHeavenlyTriggers(unformed.run).length,0);
});
test('early awakening gets no added battles once seven victories precede the boss',()=>{
 const s=fresh();s.run.floor=15;awakenHeavenlySiege(s.run,'thunderBloodBreakArmy');s.run.heavenlySiege.battlesWon=7;s.run.floor=25;prepareRouteChoice(s);
 assert.equal(remainingHeavenlyWaves(s.run),0);assert(s.run.nodeChoices.some(n=>n.id==='main_25'));assert(!s.run.nodeChoices.some(n=>n.type==='siege'));
});
test('late awakening gives exactly seven siege battles and one final boss, without repeated extension',()=>{
 let s=fresh();s.run.floor=25;s.run.hp=s.run.maxHp=200;awakenHeavenlySiege(s.run,'thunderBloodBreakArmy');
 for(let i=0;i<8;i++){
  prepareRouteChoice(s);const n=s.run.nodeChoices.find(n=>i<7?n.type==='siege':n.type==='main');assert(n,`battle${i+1}`);
  if(i<7)assert(!s.run.nodeChoices.some(n=>n.type==='main'));
  selectNode(s,n.id);startCombat(s);assert.equal(s.run.floor,25);
  const hasSovereign=s.run.combat.enemies.some(e=>e.enemyId==='voidSovereign');assert.equal(hasSovereign,i===7);
  s.run.combat.enemies.forEach(e=>e.hp=0);finishCombatIfWon(s);
  assert.equal(s.run.heavenlySiege.battlesWon,i+1);
  if(i<7){assert.equal(s.phase,'reward');skipReward(s);awakenHeavenlySiege(s.run,'xuanThunderBreakArmy');}
 }
 assert.equal(s.phase,'gameOver');assert.equal(s.run.heavenlySiege.wavesWon,7);assert.equal(s.meta.wins,1);
});
test('siege uses ordinary floor21-24 HP and attack budgets, preserving entry state',()=>{
 for(let i=0;i<4;i++){
  const a=fresh(),b=fresh();
  for(const s of [a,b]){s.run.hp=61;s.run.maxHp=109;s.run.statuses=[{id:'curse',stacks:3},{id:'poison',stacks:2}];}
  node(a,21+i);node(b,25,'siege');awakenHeavenlySiege(b.run,'thunderBloodBreakArmy');b.run.heavenlySiege.wavesWon=i;
  startCombat(a);startCombat(b);
  assert.equal(b.run.hp,a.run.hp);assert.deepEqual(b.run.statuses,a.run.statuses);
  const projection=s=>s.run.combat.enemies.map(e=>({id:e.enemyId,hp:e.maxHp,intent:e.intent,base:e.encounterAttackBase,preview:previewEnemyIntent(s.run,e)}));
  assert.deepEqual(projection(b),projection(a));
 }
});
test('saving during siege preserves counters and the next real command outcome',()=>{
 const s=fresh();node(s,25,'siege');awakenHeavenlySiege(s.run,'thunderBloodBreakArmy');s.run.heavenlySiege.wavesWon=2;s.run.heavenlySiege.battlesWon=2;startCombat(s);
 const restored=decodeSave(encodeSave(s));assert.deepEqual(restored.run.heavenlySiege,s.run.heavenlySiege);
 assert.equal(stateFingerprint(executeGameCommand(s,{type:'endTurn'}).state),stateFingerprint(executeGameCommand(restored,{type:'endTurn'}).state));
});
