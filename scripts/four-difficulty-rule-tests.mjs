import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {cardContractSetup} from './fixtures/card-contract-setup.mjs';
import {executeGameCommand} from '../src/core/reducer.js';
import {startRun,createInitialState} from '../src/core/state.js';
import {tickDamageStatus,applyEffect,forceControlBreak} from '../src/core/effects.js';
import {statusStacks} from '../src/core/status.js';
import {endTurn,startPlayerTurn,previewEnemyIntent,initializeTrueMartialFormation,controlBreakWindowInfo} from '../src/core/combat.js';
import {C4_RULES_VERSION,C3_RULES_VERSION,C2_RULES_VERSION,C1_RULES_VERSION,SCAFFOLD_RULES_VERSION,LEGACY_RULES_VERSION} from '../src/core/difficulties.js';
import {decodeSave,encodeSave} from '../src/core/save-codec.js';
import {simulatePlayerPath} from './player-paths.mjs';
import {replayCommands} from '../src/core/replay.js';
import {prepareRouteChoice} from '../src/core/nodes.js';
import {trueMartialDecks,cards} from '../src/core/data.js';

// These configured boundaries are engine tests, not naturally earned runs.
function fixture(id='guard',mode='trueMartial',version=C1_RULES_VERSION){
 const x=cardContractSetup(id,mode==='trueMartial',false),r=x.state.run;
 r.rulesVersion=version;r.difficulty=mode;r.trueMartial=mode==='trueMartial';r.mythMastery={};
 r.combat.enemies=r.combat.enemies.slice(0,1);r.combat.flags={};r.statuses=[];r.relics=[];
 return x;
}
test('bloodRecycle heals the printed half for new rules and preserves the historical third',()=>{
 for(const version of [LEGACY_RULES_VERSION,SCAFFOLD_RULES_VERSION,C1_RULES_VERSION,C4_RULES_VERSION])for(const blood of [0,5,6,9,12]){
  const {state,action}=fixture('bloodRecycle','trueMartial',version);state.run.combat.enemies[0].statuses=[{id:'bleed',stacks:blood}];
  const result=executeGameCommand(state,action);assert.equal(result.accepted,true);
  assert.equal(result.state.run.hp-state.run.hp,Math.floor(blood/([C1_RULES_VERSION,C4_RULES_VERSION].includes(version)?2:3)));
 }
 const {state,action}=fixture('bloodRecycle');state.run.relics=['asuraHeart'];state.run.combat.enemies[0].statuses=[{id:'bleed',stacks:12}];
 assert.equal(executeGameCommand(state,action).state.run.hp-state.run.hp,12);
});
test('paying lethal blood cost still defeats the player before later healing',()=>{
 const {state,action}=fixture('bloodOath');state.run.hp=3;state.run.combat.enemies[0].statuses=[{id:'bleed',stacks:100}];
 const result=executeGameCommand(state,action);assert.equal(result.accepted,true);assert.equal(result.state.phase,'gameOver');assert.equal(result.state.run.hp,0);
});
test('venomScripture doubles only enemy poison in new rules, retaining every old DOT outcome',()=>{
 for(const version of [LEGACY_RULES_VERSION,SCAFFOLD_RULES_VERSION,C1_RULES_VERSION,C4_RULES_VERSION])for(const id of ['poison','bleed','burn'])for(const owner of ['player','enemy']){
  const {state}=fixture('guard','trueMartial',version);state.run.relics=['venomScripture'];const target=owner==='enemy'?state.run.combat.enemies[0]:state.run;
  target.statuses=[{id,stacks:6}];const before=target.hp;tickDamageStatus(state,owner==='player'?{uid:'player'}:target,id);
  const doubled=![C1_RULES_VERSION,C4_RULES_VERSION].includes(version)||(id==='poison'&&owner==='enemy');assert.equal(before-target.hp,doubled?12:6,`${version}/${owner}/${id}`);
 }
});
test('C1 True Martial recovers from break after two normal actions and can be controlled again',()=>{
 const {state}=fixture(),enemy=state.run.combat.enemies[0];forceControlBreak(state,enemy);
 assert.equal(enemy.controlBreak.remainingActions,2);applyEffect(state,{type:'status',target:'enemy',status:'bind',stacks:3},enemy.uid);assert.equal(statusStacks(enemy,'bind'),0);
 enemy.intent={type:'block',value:0};endTurn(state);assert.equal(enemy.controlBreak.active,true);assert.equal(enemy.controlBreak.remainingActions,1);
 enemy.intent={type:'block',value:0};endTurn(state);assert.equal(enemy.controlBreak.active,false);
 applyEffect(state,{type:'status',target:'enemy',status:'bind',stacks:3},enemy.uid);assert.equal(statusStacks(enemy,'bind'),3);
});
test('skipped actions do not shorten recovery, and old saves keep permanent break immunity',()=>{
 for(const version of [LEGACY_RULES_VERSION,SCAFFOLD_RULES_VERSION,C1_RULES_VERSION]){
  const {state}=fixture('guard','trueMartial',version),enemy=state.run.combat.enemies[0];forceControlBreak(state,enemy);
  if(version===C1_RULES_VERSION){enemy.statuses.push({id:'stun',stacks:1});endTurn(state);assert.equal(enemy.controlBreak.remainingActions,2);enemy.statuses=[];}
  else{for(let i=0;i<3;i++){enemy.intent={type:'block',value:0};endTurn(state);}assert.equal(enemy.controlBreak.active,true);}
 }
});
test('difficulty block carry preserves every historical boundary and the new mode investment',()=>{
 const hundred={ [LEGACY_RULES_VERSION]:[99,99,99,99],[SCAFFOLD_RULES_VERSION]:[99,99,99,99],[C1_RULES_VERSION]:[99,99,93,84],[C2_RULES_VERSION]:[99,99,93,76],[C3_RULES_VERSION]:[99,99,93,60],[C4_RULES_VERSION]:[99,97,88,60] };
 for(const [version,values] of Object.entries(hundred))for(const [i,mode] of ['beginner','regular','hard','trueMartial'].entries())for(const [block,expected] of [[0,0],[20,19],[100,values[i]]]){
  const {state}=fixture('guard',mode,version);state.run.combat.block=block;startPlayerTurn(state);assert.equal(state.run.combat.block,expected,`${version}/${mode}/${block}`);
 }
});

test('announced attack, block and status values match execution across four modes and formation stages',()=>{
 for(const version of [C1_RULES_VERSION,C4_RULES_VERSION])for(const mode of ['beginner','regular','hard','trueMartial'])for(const floor of [1,8,13,18,25])for(const turn of [1,4,10]){
  if(floor>18&&mode!=='trueMartial')continue;
  for(const type of ['attack','block','status']){
   const {state}=fixture('guard',mode,version),r=state.run,e=r.combat.enemies[0];r.floor=floor;r.combat.turn=turn;r.hp=r.maxHp=10000;
   initializeTrueMartialFormation(state);e.intent=type==='status'?{type,status:'curse',stacks:7}:{type,value:11};
   if(type==='attack'){e.statuses=[{id:'poison',stacks:8}];r.statuses=[{id:'curse',stacks:2},{id:'ward',stacks:3}];r.combat.block=5;}
   const prediction=previewEnemyIntent(r,e),hp=r.hp,b=e.block;endTurn(state);assert.equal(state.phase,'combat');
   if(type==='attack')assert.equal(hp-r.hp,Math.max(0,prediction.expectedDamage-8),`${mode}/${floor}/${turn}`);
   const formationBlock=mode==='trueMartial'&&floor<=5&&turn>=3?2:0;
   if(type==='block')assert.equal(e.block-b,prediction.value+formationBlock,`${mode}/${floor}/${turn}: intent plus announced formation`);
   if(type==='status')assert.equal(statusStacks(r,'curse'),prediction.stacks);
  }
 }
});
test('new beginner assistance is explicit, meta gains stay additive, and earlier preview saves retain their resources',()=>{
 const fresh=createInitialState();fresh.meta.talents.hand=2;
 for(const version of [LEGACY_RULES_VERSION,SCAFFOLD_RULES_VERSION,C1_RULES_VERSION,C4_RULES_VERSION]){
  const s=startRun(fresh,{seed:811,rulesVersion:version});assert.equal(s.run.maxEnergy,[C1_RULES_VERSION,C4_RULES_VERSION].includes(version)?4:3);assert.equal(s.run.handLimit,[C1_RULES_VERSION,C4_RULES_VERSION].includes(version)?8:7);
  const restored=decodeSave(encodeSave(s));assert.equal(restored.run.maxEnergy,s.run.maxEnergy);assert.equal(restored.run.rulesVersion,s.run.rulesVersion);
 }
 const hard=startRun(createInitialState(),{difficulty:'hard',rulesVersion:SCAFFOLD_RULES_VERSION,seed:811});assert.equal(decodeSave(encodeSave(hard)).run.rulesVersion,SCAFFOLD_RULES_VERSION);
});
test('new rules no longer increase displayed enemy intent when the player earns strong cards or relics',()=>{
 const {state}=fixture('guard','regular');state.run.floor=16;const e=state.run.combat.enemies[0];e.intent={type:'attack',value:10};
 const before=previewEnemyIntent(state.run,e);state.run.maxEnergy+=4;state.run.deck.push(...Array.from({length:8},(_,i)=>({uid:'earned-'+i,cardId:'panguMark'})));state.run.relics.push('jadeRuyi','bloodGourd');
 assert.deepEqual(previewEnemyIntent(state.run,e),before);
});
test('a new hard player path stays legal through save restoration and full replay',()=>{
 const r=simulatePlayerPath({initialState:createInitialState(),seed:32017,mode:'hard',profile:'poison',strategy:'visibleTactical',record:true,rulesVersion:C4_RULES_VERSION});
 assert.equal(r.invalidStart,false);assert.equal(r.timedOut,false);assert.deepEqual(r.stats.rejected,[]);assert.deepEqual(replayCommands(r.journal),r.state);
 assert.equal(decodeSave(encodeSave(r.state)).run.rulesVersion,C4_RULES_VERSION);
});

test('C2 curseKill has a real control payoff, while stasis and recovery immunity alone do not qualify',()=>{
 for(const version of [C1_RULES_VERSION,C2_RULES_VERSION])for(const status of [null,'stasis','bind','chaos','stun']){
  const {state,action}=fixture('curseKill','trueMartial',version),e=state.run.combat.enemies[0];e.statuses=status?[{id:status,stacks:2}]:[];
  const next=executeGameCommand(state,action);assert.equal(next.accepted,true);
  assert.equal(e.hp-next.state.run.combat.enemies[0].hp,version===C1_RULES_VERSION||['bind','chaos','stun'].includes(status)?25:8);
 }
});
test('C2 counts friendly fire as controlled action and lets a boss recover after three normal actions',()=>{
 const {state}=fixture('guard','trueMartial',C2_RULES_VERSION),r=state.run,c=r.combat;r.floor=5;r.hp=r.maxHp=10000;
 const e=c.enemies[0];e.hp=e.maxHp=10000;e.statuses=[{id:'chaos',stacks:3},{id:'stasis',stacks:30}];
 const other=structuredClone(e);other.uid='companion';other.statuses=[];c.enemies.push(other);
 for(let i=0;i<2;i++){e.intent={type:'attack',value:4};other.intent={type:'block',value:0};endTurn(state);}
 assert.equal(e.controlBreak.active,true);assert.equal(e.controlBreak.remainingActions,3);assert.equal(statusStacks(e,'chaos'),0);
 for(let i=0;i<3;i++){e.intent={type:'block',value:0};other.intent={type:'block',value:0};endTurn(state);}
 assert.equal(e.controlBreak.active,false);applyEffect(state,{type:'status',target:'enemy',status:'bind',stacks:3},e.uid);assert.equal(statusStacks(e,'bind'),3);
});
test('C2 final boss HP comes from its announced stage, not the player deck power',()=>{
 const setup=strong=>{
  let s=startRun(createInitialState(),{trueMartialStyle:'physical',seed:817,rulesVersion:C2_RULES_VERSION});s.run.floor=25;
  if(strong){s.run.maxEnergy=12;s.run.deck.push(...Array.from({length:10},(_,i)=>({uid:'strong-'+i,cardId:'panguMark'})));}
  s=prepareRouteChoice(s);return executeGameCommand(s,{type:'chooseNode',nodeId:s.run.nodeChoices.find(n=>n.type==='main').id}).state;
 };
 const normal=setup(false),strong=setup(true);assert.equal(normal.run.combat.enemies[0].enemyId,'voidSovereign');
 assert.equal(normal.run.combat.enemies[0].maxHp,1198);assert.equal(strong.run.combat.enemies[0].maxHp,1198);
});

test('C3 physical starter uses existing setup and defense while all earlier starters remain exact',()=>{
 for(const style of Object.keys(trueMartialDecks))for(const version of [C1_RULES_VERSION,C2_RULES_VERSION,C3_RULES_VERSION,C4_RULES_VERSION]){
  const r=startRun(createInitialState(),{trueMartialStyle:style,seed:817,rulesVersion:version}).run;
  const ids=r.deck.map(i=>i.cardId);assert.equal(ids.length,trueMartialDecks[style].length);assert.ok(ids.every(id=>cards[id]));
  if(style==='physical'&&[C3_RULES_VERSION,C4_RULES_VERSION].includes(version)){assert.equal(ids.filter(id=>id==='readyStance').length,2);assert.equal(ids.filter(id=>id==='guard').length,2);assert.equal(ids.filter(id=>id==='strike').length,0);}
  else assert.deepEqual(ids,trueMartialDecks[style]);
 }
});
test('C3 break countdown completes after four normal actions and block still supports reflection',()=>{
 const {state}=fixture('guard','trueMartial',C3_RULES_VERSION),e=state.run.combat.enemies[0];state.run.combat.block=100;startPlayerTurn(state);assert.equal(state.run.combat.block,60);
 forceControlBreak(state,e);assert.equal(e.controlBreak.remainingActions,4);
 for(let i=3;i>=0;i--){e.intent={type:'block',value:0};endTurn(state);assert.equal(e.controlBreak.remainingActions,i);assert.equal(e.controlBreak.active,i>0);}
});
test('C3 final boss explicit HP is1419 while old C2 games retain1198',()=>{
 for(const [version,hp] of [[C2_RULES_VERSION,1198],[C3_RULES_VERSION,1419]]){
  let s=startRun(createInitialState(),{trueMartialStyle:'physical',seed:817,rulesVersion:version});s.run.floor=25;s=prepareRouteChoice(s);
  s=executeGameCommand(s,{type:'chooseNode',nodeId:s.run.nodeChoices.find(n=>n.type==='main').id}).state;assert.equal(s.run.combat.enemies[0].maxHp,hp);
 }
});

test('C4 normal and hard bosses have finite control recovery while old ordinary saves remain unchanged',()=>{
 for(const [mode,actions,skipLimit] of [['regular',1,4],['hard',2,3]]){
  const {state}=fixture('guard',mode,C4_RULES_VERSION),r=state.run,e=r.combat.enemies[0];r.floor=3;r.hp=r.maxHp=10000;e.hp=e.maxHp=10000;
  assert.equal(controlBreakWindowInfo(r,e).limit,skipLimit);
  assert.equal(forceControlBreak(state,e),true);assert.equal(e.controlBreak.remainingActions,actions);
  applyEffect(state,{type:'status',target:'enemy',status:'bind',stacks:3},e.uid);assert.equal(statusStacks(e,'bind'),0);
  applyEffect(state,{type:'status',target:'enemy',status:'poison',stacks:3},e.uid);assert.equal(statusStacks(e,'poison'),3);
  for(let i=actions-1;i>=0;i--){e.intent={type:'block',value:0};endTurn(state);assert.equal(e.controlBreak.remainingActions,i);}
  assert.equal(e.controlBreak.active,false);applyEffect(state,{type:'status',target:'enemy',status:'bind',stacks:3},e.uid);assert.equal(statusStacks(e,'bind'),3);
  for(const version of [C1_RULES_VERSION,C2_RULES_VERSION,C3_RULES_VERSION]){
   const old=fixture('guard',mode,version).state;assert.equal(forceControlBreak(old,old.run.combat.enemies[0]),false);assert.equal(controlBreakWindowInfo(old.run,old.run.combat.enemies[0]),null);
  }
 }
 const beginner=fixture('guard','beginner',C4_RULES_VERSION).state;assert.equal(forceControlBreak(beginner,beginner.run.combat.enemies[0]),false);
});

test('C4 ordinary chaos friendly fire counts toward the announced boss break limit',()=>{
 for(const [mode,limit,recovery] of [['regular',4,1],['hard',3,2]]){
  const {state}=fixture('guard',mode,C4_RULES_VERSION),r=state.run,c=r.combat;r.floor=3;r.hp=r.maxHp=10000;
  const e=c.enemies[0];e.hp=e.maxHp=10000;e.statuses=[{id:'chaos',stacks:3},{id:'stasis',stacks:30}];
  const other=structuredClone(e);other.uid='companion';other.statuses=[];c.enemies.push(other);
  for(let i=0;i<limit;i++){e.intent={type:'attack',value:4};other.intent={type:'block',value:0};endTurn(state);if(i<limit-1)assert.notEqual(e.controlBreak?.active,true);}
  assert.equal(e.controlBreak.active,true);assert.equal(e.controlBreak.remainingActions,recovery);assert.equal(statusStacks(e,'chaos'),0);
 }
});

test('C4 final-stage HP is explicit and earlier C3 saves keep their exact boss HP',()=>{
 for(const [version,mode,hp] of [[C3_RULES_VERSION,'regular',205],[C3_RULES_VERSION,'hard',242],[C3_RULES_VERSION,'trueMartial',1419],[C4_RULES_VERSION,'regular',551],[C4_RULES_VERSION,'hard',860],[C4_RULES_VERSION,'trueMartial',1695]]){
  let s=startRun(createInitialState(),{difficulty:mode,trueMartialStyle:mode==='trueMartial'?'physical':undefined,seed:817,rulesVersion:version});s.run.floor=mode==='trueMartial'?25:18;s=prepareRouteChoice(s);
  s=executeGameCommand(s,{type:'chooseNode',nodeId:s.run.nodeChoices.find(n=>n.type==='main').id}).state;
  assert.equal(s.run.combat.enemies[0].maxHp,hp,`${version}/${mode}`);assert.equal(decodeSave(encodeSave(s)).run.rulesVersion,version);
 }
});
