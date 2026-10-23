import test from'node:test';import assert from'node:assert/strict';import{createResourcePressurePolicy}from'./resource-pressure-policy.mjs';
const c=(id,body,boost=0)=>({id,uid:id,index:0,body,text:body,cost:1,printedCost:1,boost,disabled:false});
const e={uid:'enemy',hp:[1000,1000],block:0,statusMap:{},attack:20};
const v={phase:'combat',turn:1,floor:10,hp:[100,100],energy:[3,3],block:20,gold:0,deck:[10,30],statusMap:{},enemies:[e],hand:[]};
test('two-hit bleed prediction pays the current layer cost after each hit',()=>{for(const version of ['four-difficulty-c8p2','four-difficulty-c8p3']){const p=createResourcePressurePolicy({difficulty:'regular',profile:'bleed',mature:false,rulesVersion:version}),hit=p.estimate(c('chainBlade','连续造成 8 点伤害两次。'),v,{...e,statusMap:{bleed:10}});assert.equal(hit.damage,version.endsWith('p3')?40:41);}});
test('newly applied blood contributes after siphon has paid its versioned resource cost',()=>{for(const version of ['four-difficulty-c8p4','four-difficulty-c8p5']){const p=createResourcePressurePolicy({difficulty:'regular',profile:'bleed',mature:false,rulesVersion:version});for(const oldBlood of [0,9]){const hit=p.estimate(c('bloodOath','失去 3 点生命。施加 7 层流血，然后汲血，最后造成 9 点伤害。',5),v,{...e,statusMap:{bleed:oldBlood}});const spent=version.endsWith('p5')?Math.ceil((oldBlood+9)*.25):0;assert.equal(hit.damage,26+oldBlood-spent);}}});
test('stasis charges are forecast per hit rather than assuming all layers disappear',()=>{const p=createResourcePressurePolicy({difficulty:'regular',profile:'bleed',mature:false});assert.equal(p.estimate(c('chainBlade','连续造成 8 点伤害两次。'),v,{...e,statusMap:{bleed:10,stasis:2}}).damage,42);});
test('earned counter guard can fund the following attack, once for the whole turn',()=>{const p=createResourcePressurePolicy({difficulty:'hard',profile:'shell',mature:true}),view={...v,block:20,statusMap:{spikes:10,shellGuard:4},enemies:[{...e,attack:18},{...e,uid:'second',attack:18}]};assert.equal(p.reactiveReturn(view),13);assert.equal(p.reactiveReturn({...view,statusMap:{spikes:10,shellGuard:3}}),11);});
test('a C8P7 Asura oath predicts healing before payment and damage after payment',()=>{const p=createResourcePressurePolicy({difficulty:'trueMartial',profile:'bleed',mature:false,rulesVersion:'four-difficulty-c8p7'});p.memory.relicNames.push('修罗心');p.memory.relicIds.push('asuraHeart');const hit=p.estimate(c('bloodOath','失去 3 点生命。施加 7 层流血，然后汲血，最后造成 9 点伤害。',5),v,{...e,statusMap:{bleed:9}});assert.equal(hit.heal,28);assert.equal(hit.damage,26);});
test('new direct-mark caps are included before predicting a tribulation',()=>{const p=createResourcePressurePolicy({difficulty:'regular',profile:'spell',mature:false}),charm=c('thunderCharm','造成 8 点伤害，施加 6 层雷痕。',5);assert.equal(p.estimate(charm,v,e).damage,13);assert.equal(p.estimate(charm,v,{...e,statusMap:{thunderMark:1}}).damage,73);});

test('enhanced thunder guard requires the same public twelve-mark threshold as damage',()=>{
 for(const version of ['four-difficulty-c8p4','four-difficulty-c8p5']){
  const p=createResourcePressurePolicy({c8:true,difficulty:'trueMartial',profile:'spell',mature:false,rulesVersion:version});p.memory.relicIds=['nineSkyTribulation'];p.memory.relicNames=['九天雷劫'];
  const burst=c('thunderBurst','施加 5 层雷痕。');
  for(const marks of [2,6,7])assert.equal(p.estimate(burst,v,{...e,statusMap:{thunderMark:marks}}).block,marks+5>=(version.endsWith('p5')?12:8)?8:0,version+'/'+marks);
 }
});

test('enhanced thunder predicts no burst damage at eleven marks and pays twelve at threshold',()=>{
 const p=createResourcePressurePolicy({c8:true,difficulty:'trueMartial',profile:'spell',mature:false,rulesVersion:'four-difficulty-c8p5'});p.memory.relicIds=['nineSkyTribulation'];p.memory.relicNames=['九天雷劫'];
 const burst=c('thunderBurst','施加 5 层雷痕。');
 for(const [marks,damage]of [[2,0],[6,0],[7,120]]){const hit=p.estimate(burst,v,{...e,statusMap:{thunderMark:marks}});assert.equal(hit.damage,damage);assert.equal(hit.hpDamage,damage);}
});

test('curse kill values the actual conditional damage instead of the first printed number only',()=>{
 const p=createResourcePressurePolicy({difficulty:'trueMartial',profile:'control',mature:false,rulesVersion:'four-difficulty-c8p5'}),kill=c('curseKill','造成 8 伤；目标被离间、禁锢或眩晕时额外造成 17 伤。');
 for(const [statusMap,damage]of [[{},8],[{bind:1},25],[{brittle:2},12]])assert.equal(p.estimate(kill,v,{...e,statusMap}).damage,damage);
});
