import fs from 'node:fs/promises';import assert from 'node:assert/strict';
const root=new URL('../',import.meta.url),m={};
for(const f of ['src/core/state.js','src/core/combat.js','src/core/reducer.js','scripts/visible-ui-simulation.mjs','scripts/survival-policy.mjs'])Object.assign(m,await import(new URL(f,root)));
const initial=JSON.parse(await fs.readFile(new URL('fixtures/user-20261010-true-martial.json',import.meta.url),'utf8')).initialState;
let checks=0;
for(const [mode,id]of [['trueMartial','venomFang'],['regular','softBoneSmoke'],['hard','softBoneSmoke']])for(const boost of [0,5])for(const poison of [0,5,6,8,20])for(const others of [0,30])for(const target of [0,1])for(const scale of [false,true]){
 const s=m.startRun(initial,{seed:9931,difficulty:mode,rulesVersion:'four-difficulty-c8p9',...(mode==='trueMartial'?{trueMartialStyle:'poison'}:{})});m.startCombat(s);s.run.hp=s.run.maxHp=1000;s.run.statuses=[];s.run.relics=scale?['inverseScaleArmor']:[];s.run.energy=s.run.maxEnergy=10;s.run.mythMastery=Object.fromEntries(['幽冥','妖','山海','天庭','洪荒','人间','昆仑','龙宫'].map(k=>[k,boost]));s.run.combat.block=0;
 const base=s.run.combat.enemies[0],pools=[poison,others];s.run.combat.enemies=pools.map((n,i)=>({...structuredClone(base),uid:'e'+i,hp:10000,maxHp:10000,block:0,statuses:[{id:'poison',stacks:n},{id:'stasis',stacks:2}],controlBreak:null}));
 const c=m.makeCard(s.run,id);s.run.deck.push(c);s.run.combat.hand=[c];
 const p=m.createSurvivalPolicy({c8:true,difficulty:mode,profile:'poison',mature:boost===5,rulesVersion:'four-difficulty-c8p9'});p.memory.relicIds=s.run.relics;p.memory.relicNames=scale?['逆鳞甲']:[];
 const v=m.projectVisibleState(s,'e'+target);p.beginView(v);const predicted=p.projectSurvivalPlay(v,v.hand[0],v.enemies[target]),estimate=p.estimate(v.hand[0],v,v.enemies[target]);
 const result=m.executeGameCommand(s,{type:'playCard',cardUid:c.uid,targetUid:'e'+target});assert(result.accepted);const actual=m.projectVisibleState(result.state,'e'+target);
 assert.deepEqual(predicted.hp,actual.hp);assert.deepEqual(predicted.energy,actual.energy);assert.equal(predicted.block,actual.block);assert.equal(estimate.block,actual.block-v.block);
 assert.deepEqual(predicted.enemies.map(e=>e.statusMap.poison??0),actual.enemies.map(e=>e.statusMap.poison??0));
 const supplier=mode==='trueMartial'?target:pools[0]>=pools[1]?0:1,spent=mode==='trueMartial'?(pools[target]>=6?6:0):Math.ceil(pools[supplier]*.25),funded=spent>0;
 const baseBlock=(mode==='trueMartial'?5:9)+boost;assert.equal(actual.block,funded?baseBlock+(scale?Math.ceil(baseBlock*.5):0):0);
 for(let i=0;i<pools.length;i++)assert.equal(actual.enemies[i].statusMap.poison??0,pools[i]-(i===supplier?spent:0)+((mode!=='trueMartial'||i===target)?(mode==='trueMartial'?6:7)+Math.floor(boost/2):0));
 assert.equal(predicted.projectedPoisonGuardSpent??0,spent);checks++;
}
console.log({pass:true,checks,scope:'C8P9 contracts: resource cost, insufficient funding, chosen/strongest supplier, area preservation, mastery, stasis and inverse-scale accounting; not natural games.'});

const {cardDefinitionForRun}=await import(new URL('src/core/card-definition.js',root)),{cards}=await import(new URL('src/core/data.js',root));
for(const rulesVersion of ['four-difficulty-c8p7','four-difficulty-c8p8']){assert(!cardDefinitionForRun({rulesVersion,trueMartial:true,difficulty:'trueMartial'},cards.venomFang).effects.some(e=>e.poisonGuard));assert(cardDefinitionForRun({rulesVersion,difficulty:'hard'},cards.softBoneSmoke).effects.some(e=>e.poisonGuardConsumeRatio===.25));}
console.log({oldVersionPaymentUnchanged:true});
