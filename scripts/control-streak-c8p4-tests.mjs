import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startRun} from '../src/core/state.js';
import {startCombat,endTurn,controlBreakWindowInfo} from '../src/core/combat.js';
import {addStatus,clearStatus,statusStacks} from '../src/core/status.js';
import {C8P3_RULES_VERSION,C8P4_RULES_VERSION,usesC8P3Rules,usesC7Rhythm,usesC6CardCycle,tuningForRun} from '../src/core/difficulties.js';
import {combatStatusItems,statusPresentation} from '../src/ui/statusPresentation.js';
import {encodeSave,decodeSave} from '../src/core/save-codec.js';
const initial=JSON.parse(await readFile(new URL('./fixtures/user-20261010-true-martial.json',import.meta.url),'utf8')).initialState;
function fight(version=C8P4_RULES_VERSION,mode='trueMartial'){
 const s=startRun(initial,{seed:82607,rulesVersion:version,...(mode==='trueMartial'?{trueMartialStyle:'control'}:{difficulty:mode})});
 s.run.floor=mode==='trueMartial'?25:18;s.run.currentNode={id:'main_'+s.run.floor,type:'main',tier:3,rewardKind:'bossPremium'};
 s.run.hp=s.run.maxHp=10000;s.run.statuses=[];s.run.relics=[];s.run.mythMastery={};startCombat(s);
 s.run.statuses=[];s.run.combat.block=0;s.run.combat.enemies=s.run.combat.enemies.slice(0,1);
 const e=s.run.combat.enemies[0];e.hp=e.maxHp=100000;e.statuses=[];e.block=0;return s;
}
function step(s,type){s.run.combat.enemies[0].intent={type,value:20};endTurn(s);return s.run.combat.enemies[0];}
test('bound block preserves but does not advance the streak; interleaving cannot avoid break',()=>{
 for(const mode of ['regular','hard','trueMartial']){
  const s=fight(C8P4_RULES_VERSION,mode),e=s.run.combat.enemies[0],limit=controlBreakWindowInfo(s.run,e).limit;
  addStatus(e,'bind',20);
  for(let n=1;n<=limit;n++){
   step(s,'attack');
   if(n<limit){assert.equal(e.controlSkipStreak,n);step(s,'block');assert.equal(e.controlSkipStreak,n);assert.equal(controlBreakWindowInfo(s.run,e).remaining,limit-n);}
  }
  assert.equal(e.controlBreak.active,true);assert.equal(e.controlBreak.remainingActions,4);assert.equal(statusStacks(e,'bind'),0);
  const hp=s.run.hp;step(s,'attack');assert(s.run.hp<hp);assert.equal(e.controlBreak.remainingActions,3);
 }
});
test('an uncontrolled action still resets progress; natural expiry is not another skip',()=>{
 const s=fight(),e=s.run.combat.enemies[0];addStatus(e,'bind',2);step(s,'attack');step(s,'block');
 assert.equal(statusStacks(e,'bind'),0);assert.equal(e.controlSkipStreak,1);
 step(s,'block');assert.equal(e.controlSkipStreak,0);assert(!e.controlBreak?.active);
});
test('save reload retains the bound block break window',()=>{
 let s=fight();addStatus(s.run.combat.enemies[0],'bind',5);step(s,'attack');step(s,'block');
 s=decodeSave(encodeSave(s));assert.equal(controlBreakWindowInfo(s.run,s.run.combat.enemies[0]).remaining,1);
 step(s,'attack');assert.equal(s.run.combat.enemies[0].controlBreak.active,true);
});
test('C8P3 replays retain their previous reset while new runs inherit all other C8P3 rules',()=>{
 const s=fight(C8P3_RULES_VERSION),e=s.run.combat.enemies[0];addStatus(e,'bind',5);step(s,'attack');step(s,'block');step(s,'attack');
 assert.equal(e.controlSkipStreak,1);assert(!e.controlBreak?.active);
 for(const mode of ['beginner','regular','hard','trueMartial']){
  const old={rulesVersion:C8P3_RULES_VERSION,difficulty:mode,trueMartial:mode==='trueMartial'},next={...old,rulesVersion:C8P4_RULES_VERSION};
  assert.deepEqual(tuningForRun(next),tuningForRun(old));assert.equal(usesC8P3Rules(next),true);assert.equal(usesC6CardCycle(next),usesC6CardCycle(old));assert.equal(usesC7Rhythm(next),usesC7Rhythm(old));
 }
});
test('control UI distinguishes bound blocking from a normal action and shows correct remaining skips',()=>{
 const s=fight(),e=s.run.combat.enemies[0];addStatus(e,'bind',5);step(s,'attack');step(s,'block');
 const info=combatStatusItems(e.statuses,s.run,e.uid).find(s=>s.id==='controlTolerance');
 assert.equal(info.stacks,1);assert.match(statusPresentation(info,s.run,e.uid).explanation,/禁锢期间的格挡不增加、也不清空计数/);
 assert.match(statusPresentation({id:'bind',stacks:3},s.run,e.uid).explanation,/不清空连续受控计数/);
 const old=fight(C8P3_RULES_VERSION);assert.doesNotMatch(statusPresentation({id:'bind',stacks:3},old.run,'enemy').explanation,/不清空连续受控计数/);
});
