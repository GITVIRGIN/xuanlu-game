import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startRun} from '../src/core/state.js';
import {startCombat,startPlayerTurn,endTurn,previewEnemyIntent} from '../src/core/combat.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {addStatus,statusStacks} from '../src/core/status.js';
import {C8P1_RULES_VERSION,C8P2_RULES_VERSION} from '../src/core/difficulties.js';
const initial=JSON.parse(await readFile(new URL('./fixtures/user-20261010-true-martial.json',import.meta.url),'utf8')).initialState;
function fight(version=C8P2_RULES_VERSION){
 const s=startRun(initial,{seed:7729,difficulty:'regular',rulesVersion:version});startCombat(s);
 s.run.hp=s.run.maxHp=1000;s.run.relics=[];s.run.mythMastery={};s.run.statuses=[];s.run.combat.block=100;s.run.combat.enemies=s.run.combat.enemies.slice(0,1);
 const e=s.run.combat.enemies[0];e.hp=e.maxHp=1000;e.statuses=[];e.block=0;e.intent={type:'attack',value:40};addStatus(s.run,'spikes',8);return s;
}
test('reactive spikes spend one charge for the actual shield consumed, capped by spike stock',()=>{
 for(const block of [10,100]){const s=fight();s.run.combat.block=block;const expected=Math.floor(Math.min(block,previewEnemyIntent(s.run,s.run.combat.enemies[0]).expectedDamage)*.6),before=s.run.combat.enemies[0].hp;
  const r=executeGameCommand(s,{type:'endTurn'},{captureImpacts:true}),e=r.state.run.combat.enemies[0];assert.equal(before-e.hp,Math.min(expected,24));assert.equal(statusStacks(r.state.run,'spikes'),7);assert.equal(r.events.filter(x=>x.type==='enemyImpact'&&x.reason==='spikes').length,1);
 }
});
test('ward and locked block do not buy free reactive damage',()=>{
 for(const [status,stacks] of [['ward',100],['blockShield',1]]){const s=fight();addStatus(s.run,status,stacks);endTurn(s);assert.equal(s.run.combat.enemies[0].hp,1000);assert.equal(statusStacks(s.run,'spikes'),8);}
});
test('passive damage is no longer available while enemies cannot attack; legacy remains reproducible',()=>{
 for(const version of [C8P1_RULES_VERSION,C8P2_RULES_VERSION]){const s=fight(version);startPlayerTurn(s);assert.equal(s.run.combat.enemies[0].hp,version===C8P2_RULES_VERSION?1000:976);}
 const s=fight();addStatus(s.run.combat.enemies[0],'stun',1);endTurn(s);assert.equal(s.run.combat.enemies[0].hp,1000);
});
test('a lethal enemy hit settles defeat before any reactive retaliation',()=>{
 const s=fight();s.run.hp=1;s.run.combat.block=10;const result=executeGameCommand(s,{type:'endTurn'},{captureImpacts:true});assert.equal(result.state.phase,'gameOver');assert.equal(result.state.run.hp,0);assert.equal(result.events.filter(x=>x.type==='enemyImpact'&&x.reason==='spikes').length,0);
});
test('a counter kill cancels that enemy follow-up and settles only once',()=>{
 const s=fight(),enemy=s.run.combat.enemies[0];enemy.hp=3;enemy.intent.followup={type:'status',status:'poison',stacks:9};endTurn(s);assert.notEqual(s.phase,'combat');assert.equal(enemy.hp,0);assert.equal(statusStacks(s.run,'poison'),0);assert.equal(s.run.hp,1000);
});
test('ordinary cleanse resolves after damage on turn three even when the foe is controlled',()=>{
 for(const version of [C8P1_RULES_VERSION,C8P2_RULES_VERSION]){const s=fight(version),e=s.run.combat.enemies[0];s.run.statuses=[];s.run.combat.turn=3;addStatus(e,'poison',14);addStatus(e,'bleed',14);addStatus(e,'stun',1);endTurn(s);assert.equal(statusStacks(e,'poison'),version===C8P2_RULES_VERSION?6:13);assert.equal(statusStacks(e,'bleed'),version===C8P2_RULES_VERSION?6:13);assert.equal(e.hp,972);}
});
