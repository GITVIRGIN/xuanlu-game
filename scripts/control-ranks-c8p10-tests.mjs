import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startRun} from '../src/core/state.js';
import {startCombat,endTurn,controlBreakWindowInfo} from '../src/core/combat.js';
import {addStatus} from '../src/core/status.js';
import {C8P9_RULES_VERSION,C8P10_RULES_VERSION,tuningForRun} from '../src/core/difficulties.js';
import {combatStatusItems,statusPresentation} from '../src/ui/statusPresentation.js';
import {encodeSave,decodeSave} from '../src/core/save-codec.js';
const initial=JSON.parse(await readFile(new URL('./fixtures/user-20261010-true-martial.json',import.meta.url),'utf8')).initialState;
function fight(floor,mode='hard',version=C8P10_RULES_VERSION){
 const s=startRun(initial,{seed:771031,rulesVersion:version,...(mode==='trueMartial'?{trueMartialStyle:'control'}:{difficulty:mode})});
 s.run.floor=floor;s.run.currentNode={id:'main_'+floor,type:'main',tier:Math.ceil(floor/(mode==='trueMartial'?5:6)),rewardKind:'normal'};
 s.run.hp=s.run.maxHp=100000;s.run.statuses=[];s.run.relics=[];s.run.mythMastery={};startCombat(s);s.run.statuses=[];s.run.combat.block=0;return s;
}
const limitsByMode={regular:{normal:6,elite:5,boss:4},hard:{normal:4,elite:3,boss:2}};
test('ordinary escorts retain their difficulty-specific limit alongside the actual boss or elite',()=>{
 for(const mode of ['regular','hard'])for(const floor of [3,6,9,12,15,18]){
  const s=fight(floor,mode),[leader,...followers]=s.run.combat.enemies;
  assert(followers.length>0);const rank=floor%6===0?'boss':'elite',limit=limitsByMode[mode][rank];
  assert.equal(controlBreakWindowInfo(s.run,leader).rank,rank);assert.equal(controlBreakWindowInfo(s.run,leader).limit,limit);
  for(const enemy of followers){const info=controlBreakWindowInfo(s.run,enemy);assert.equal(info.rank,'normal');assert.equal(info.limit,limitsByMode[mode].normal);}
 }
});
test('ordinary fifth/tenth floors and life scaling cannot promote ordinary monsters',()=>{
 for(const mode of ['regular','hard'])for(const floor of [1,5,10,17]){
  const s=fight(floor,mode);
  for(const enemy of s.run.combat.enemies){assert.equal(controlBreakWindowInfo(s.run,enemy).limit,limitsByMode[mode].normal);enemy.hp=enemy.maxHp=100000;assert.equal(controlBreakWindowInfo(s.run,enemy).limit,limitsByMode[mode].normal);}
 }
});
test('actual enemy turns break the boss at two and its followers at four; recovery still permits attacks',()=>{
 const s=fight(18),[boss,...followers]=s.run.combat.enemies;
 for(const enemy of s.run.combat.enemies){enemy.hp=enemy.maxHp=100000;enemy.statuses=[];addStatus(enemy,'bind',16);}
 for(let n=1;n<=4;n++){
  const hp=s.run.hp;for(const enemy of s.run.combat.enemies)enemy.intent={type:'attack',value:5};endTurn(s);
  assert.equal(!!boss.controlBreak?.active,n>=2);
  for(const enemy of followers)assert.equal(!!enemy.controlBreak?.active,n>=4);
  if(n===3)assert(s.run.hp<hp,'Boss acts after breaking control');
 }
 for(const enemy of followers)assert.equal(enemy.controlBreak.remainingActions,4);
});
test('rank, remaining skips and explanatory UI survive save reload',()=>{
 let s=fight(18);const follower=s.run.combat.enemies[1];addStatus(follower,'bind',4);follower.controlSkipStreak=1;
 s=decodeSave(encodeSave(s));const after=s.run.combat.enemies[1],info=controlBreakWindowInfo(s.run,after);
 assert.equal(info.rank,'normal');assert.equal(info.remaining,3);
 const badge=combatStatusItems(after.statuses,s.run,after.uid).find(x=>x.id==='controlTolerance');
 assert.match(statusPresentation(badge,s.run,after.uid).summary,/普通敌人.*上限 4 次/);
});
test('old ordinary saves preserve old limits, all numerical tuning and True Martial stay unchanged',()=>{
 for(const mode of ['regular','hard']){
  const old=fight(18,mode,C8P9_RULES_VERSION);for(const enemy of old.run.combat.enemies)assert.equal(controlBreakWindowInfo(old.run,enemy).limit,limitsByMode[mode].boss);
  const fifth=fight(5,mode,C8P9_RULES_VERSION);for(const enemy of fifth.run.combat.enemies)assert.equal(controlBreakWindowInfo(fifth.run,enemy).limit,limitsByMode[mode].boss);
 }
 for(const mode of ['beginner','regular','hard','trueMartial'])assert.deepEqual(tuningForRun({rulesVersion:C8P9_RULES_VERSION,difficulty:mode,trueMartial:mode==='trueMartial'}),tuningForRun({rulesVersion:C8P10_RULES_VERSION,difficulty:mode,trueMartial:mode==='trueMartial'}));
 for(let floor=1;floor<=25;floor++){
  const old=fight(floor,'trueMartial',C8P9_RULES_VERSION),next=fight(floor,'trueMartial');
  assert.deepEqual(next.run.combat.enemies,old.run.combat.enemies);
  for(let i=0;i<old.run.combat.enemies.length;i++)assert.deepEqual(controlBreakWindowInfo(old.run,old.run.combat.enemies[i]),controlBreakWindowInfo(next.run,next.run.combat.enemies[i]));
 }
});
