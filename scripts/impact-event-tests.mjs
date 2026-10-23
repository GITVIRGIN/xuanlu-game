import test from 'node:test';
import assert from 'node:assert/strict';
import {createInitialState,makeCard} from '../src/core/state.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {beginImpactTrace,finishImpactTrace,impactBefore,recordImpact} from '../src/core/impact-events.js';
import {presentImpact} from '../src/ui/impactPresentation.js';
import {cards} from '../src/core/data.js';

import {impactFixture} from './fixtures/impact-fixture.mjs';
export {impactFixture};

const play=(s,index=0,target=1)=>executeGameCommand(s,{type:'playCard',cardUid:s.run.combat.hand[index].uid,targetUid:s.run.combat.enemies[target].uid},{captureImpacts:true});
const impacts=r=>r.events.filter(e=>e.type==='enemyImpact');

test('actual selected UID and partial/full absorption are observed without changing state',()=>{
 for(const block of [0,3,100]){
  const s=impactFixture();s.run.combat.enemies[1].block=block;const r=play(s),e=impacts(r)[0];
  assert.equal(e.targetUid,'impact-second');assert.equal(e.hpLoss,Math.max(0,7-block));assert.equal(e.absorbed,Math.min(block,7));
  assert.equal(presentImpact(e,r.state.run).outcome,block>=7?'blocked':'damage');
  assert.deepEqual(r.state,executeGameCommand(s,r.action).state);assert.equal(s.run.combat.enemies[1].hp,1000);
 }
});
test('fire AOE reports each actually damaged enemy, not only the selection',()=>{
 const s=impactFixture(['fireRite']),r=play(s);assert.deepEqual(impacts(r).map(e=>e.targetUid),s.run.combat.enemies.map(e=>e.uid));
 assert.ok(impacts(r).every(e=>presentImpact(e,r.state.run).nature==='fire'));
});
test('pure burns/poison/marks apply status without a fake damage burst',()=>{
 for(const id of ['flameTalisman','miasma','attractThunder']){
  const r=play(impactFixture([id]));assert.equal(impacts(r).length,0,id);assert.ok(r.events.some(e=>e.type==='enemyStatusApplied'));
  assert.ok(r.events.filter(e=>e.type==='enemyStatusApplied').every(e=>presentImpact(e,r.state.run).art===null));
 }
});
test('self-only guard/healing/draw/recovery does not create an enemy hit',()=>{
 for(const id of ['guard','nuwaStone','kunlunBreath','gatherAsh'])assert.equal(impacts(play(impactFixture([id]))).length,0,id);
});
test('bleed triggered by an attack is a separate blood event, not another physical hit',()=>{
 const s=impactFixture();s.run.combat.enemies[1].statuses=[{id:'bleed',stacks:5,fresh:0}];
 const e=impacts(play(s));assert.equal(e.length,2);assert.deepEqual(e.map(x=>[x.damageKind,x.hpLoss]),[['card',7],['blood',5]]);assert.equal(e[1].mode,'trigger');
});
test('thunder threshold and thunder-fire bonus are observed only when actually triggered',()=>{
 const s=impactFixture(['thunderCharm']);s.run.combat.enemies[1].statuses=[{id:'thunderMark',stacks:5,fresh:0},{id:'thunderFireMark',stacks:1,fresh:0}];s.run.combat.enemies[1].block=100;
 const e=impacts(play(s));assert.equal(e[0].hpLoss,0);assert.ok(e.some(x=>x.damageKind==='thunder'&&x.bypassBlock&&x.hpLoss>0&&x.components.includes('fire')));
});
test('multi-hit definitions retain every direct settlement in source effect order',()=>{
 const c=Object.values(cards).find(c=>c.effects.filter(e=>e.type==='damage').length>1);assert.ok(c);
 const e=impacts(play(impactFixture([c.id]))).filter(e=>e.damageKind==='card');assert.equal(e.length,c.effects.filter(e=>e.type==='damage').length);
 assert.ok(e.every((v,i)=>i===0||v.sourceEffectIndex>e[i-1].sourceEffectIndex));
});
test('end-turn bleed/burn/poison are actual DOT outcomes with no invented card source',()=>{
 const s=impactFixture();s.run.combat.enemies[1].statuses=['bleed','burn','poison'].map(id=>({id,stacks:3,fresh:0}));
 const r=executeGameCommand(s,{type:'endTurn'},{captureImpacts:true}),e=impacts(r).filter(e=>e.targetUid==='impact-second');
 assert.deepEqual(e.filter(e=>e.mode==='dot').map(e=>e.damageKind),['blood','fire','poison']);assert.ok(e.every(e=>e.sourceCardId===null));
});
test('terminal events survive combat removal, and overkill labels use actual HP lost',()=>{
 const s=impactFixture();s.run.combat.enemies=s.run.combat.enemies.slice(1);s.run.combat.enemies[0].hp=2;
 const r=play(s,0,0);assert.equal(r.state.phase,'reward');assert.equal(impacts(r)[0].hpLoss,2);assert.equal(impacts(r)[0].killed,true);
});
test('rejected input and no-op poison bursts produce no fabricated hit',()=>{
 const s=impactFixture();s.run.energy=0;assert.equal(impacts(play(s)).length,0);
 const id=Object.values(cards).find(c=>c.effects.length===1&&c.effects[0].type==='poisonBurst')?.id;
 if(id)assert.equal(impacts(play(impactFixture([id]))).length,0);
});
test('trace data is external to saves, discarded on abort and isolated between transactions',()=>{
 const s=impactFixture(),before=structuredClone(s),enemy=s.run.combat.enemies[0];beginImpactTrace(s,{type:'endTurn'});assert.deepEqual(s,before);
 const hit=impactBefore(s,enemy);enemy.hp-=2;recordImpact(s,enemy,hit);assert.deepEqual(finishImpactTrace(s,false),[]);assert.deepEqual(finishImpactTrace(s),[]);
 assert.equal(impactBefore(s,enemy),null);assert.ok(!JSON.stringify(s).includes('enemyImpact'));
});
