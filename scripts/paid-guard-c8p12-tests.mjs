import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startRun,makeCard} from '../src/core/state.js';
import {startCombat,endTurn,previewEnemyIntent} from '../src/core/combat.js';
import {addStatus} from '../src/core/status.js';
import {ordinaryShellGuardInfo,grantPaidSpikeGuard} from '../src/core/relic-triggers.js';
import {C8P11_RULES_VERSION,C8P12_RULES_VERSION,SUPPORTED_RULES_VERSIONS,usesC6CardCycle,usesC8P11Rules,blockDecayForRun,tuningForRun} from '../src/core/difficulties.js';
import {combatStatusItems,statusPresentation} from '../src/ui/statusPresentation.js';
import {relicTextForRun} from '../src/ui/relicText.js';
import {encodeSave,decodeSave} from '../src/core/save-codec.js';
import {createSurvivalPolicy} from './survival-policy.mjs';
import {projectVisibleState} from './visible-ui-simulation.mjs';
const initial=JSON.parse(await readFile(new URL('./fixtures/user-20261010-true-martial.json',import.meta.url),'utf8')).initialState;
function fight({version=C8P12_RULES_VERSION,mode='hard',hits=3,attack=6,block=100,spikes=10,count=4,relic=true}={}){
 const s=startRun(initial,{seed:7139,rulesVersion:version,...(mode==='trueMartial'?{trueMartialStyle:'shell'}:{difficulty:mode})});
 s.run.deck=[...Array(count).fill('thornMail'),...Array(10-count).fill('guard')].map(id=>makeCard(s.run,id));
 startCombat(s);s.run.hp=s.run.maxHp=1000;s.run.mythMastery={};s.run.relics=mode==='trueMartial'&&relic?['turtleShell']:[];s.run.statuses=[];
 s.run.combat.block=block;s.run.combat.flags.travelSpellCharge=0;s.run.combat.flags.trueMartialFormation=null;
 const e=s.run.combat.enemies[0];e.enemyId='littleYao';e.hp=e.maxHp=10000;e.statuses=[];e.block=0;
 s.run.combat.enemies=Array.from({length:hits},(_,i)=>({...structuredClone(e),uid:'paid_guard_enemy_'+i}));
 for(const enemy of s.run.combat.enemies){
  let found=false;
  for(let value=0;value<100;value++){enemy.intent={type:'attack',value};if(previewEnemyIntent(s.run,enemy).expectedDamage===attack){found=true;break;}}
  assert(found,'fixture must display the declared attack');
 }
 if(spikes)addStatus(s.run,'spikes',spikes);
 return s;
}
function resolve(s){const c=s.run.combat;endTurn(s);return {combat:c,refunds:c.log.filter(x=>x.startsWith('荆棘护身：')),counters:c.log.filter(x=>x.startsWith('荆棘反击：'))};}
test('small paid hits accumulate in C8P12, while C8P11 keeps its single-hit rule',()=>{
 for(const mode of ['beginner','regular','hard','trueMartial'])for(const version of [C8P11_RULES_VERSION,C8P12_RULES_VERSION]){
  const s=fight({mode,version}),result=resolve(s),newRule=version===C8P12_RULES_VERSION;
  assert.equal(result.refunds.length,newRule?1:0,mode+'/'+version);
  const beforeDecay=100-18+(newRule?4:0);
  assert.equal(result.combat.block,beforeDecay-blockDecayForRun(s.run,beforeDecay));
 }
});
test('a single qualifying heavy hit still receives only four block',()=>{
 for(const version of [C8P11_RULES_VERSION,C8P12_RULES_VERSION]){
  const s=fight({version,hits:4,attack:20,block:100}),r=resolve(s);assert.equal(r.refunds.length,1);assert.match(r.refunds[0],/获得 4 点格挡/);
 }
});
test('small attacks cannot count unpaid block or create a free refund loop',()=>{
 for(const options of [{block:11},{spikes:0},{spikes:1},{count:3},{mode:'trueMartial',relic:false}])assert.equal(resolve(fight(options)).refunds.length,0,JSON.stringify(options));
 for(const id of ['ward','blockShield']){const s=fight();addStatus(s.run,id,100);const r=resolve(s);assert.equal(r.refunds.length,0);assert.equal(r.counters.length,0);assert.equal(r.combat.flags.paidSpikeGuard,undefined);}
 const s=fight();for(const e of s.run.combat.enemies)addStatus(e,'bind',8);assert.equal(resolve(s).refunds.length,0);
 const dot=fight();for(const e of dot.run.combat.enemies)e.intent={type:'block',value:0};addStatus(dot.run,'poison',20);const d=resolve(dot);assert.equal(d.refunds.length,0);assert.equal(d.combat.flags.paidSpikeGuard,undefined);
 const lethal=fight({hits:1,attack:50,block:12});lethal.run.hp=1;const l=resolve(lethal);assert.equal(lethal.run.hp,0);assert.equal(l.refunds.length,0);
});
test('saving preserves the paid tally and once-per-turn ceiling; a new turn starts at zero',()=>{
 let s=fight();assert.equal(grantPaidSpikeGuard(s,6),false);assert.equal(ordinaryShellGuardInfo(s.run).spent,6);
 s=decodeSave(encodeSave(s));assert.equal(grantPaidSpikeGuard(s,6),true);assert.equal(ordinaryShellGuardInfo(s.run).spent,12);assert(ordinaryShellGuardInfo(s.run).used);
 s=decodeSave(encodeSave(s));assert.equal(grantPaidSpikeGuard(s,12),false);
 s.run.combat.turn++;assert.equal(ordinaryShellGuardInfo(s.run).spent,0);assert.equal(grantPaidSpikeGuard(s,6),false);assert.equal(grantPaidSpikeGuard(s,6),true);
});
test('public information policy forecasts cumulative counters without reading hidden state',()=>{
 for(const mode of ['hard','trueMartial'])for(const version of [C8P11_RULES_VERSION,C8P12_RULES_VERSION]){
  const s=fight({mode,version,block:12}),view=projectVisibleState(s),p=createSurvivalPolicy({c8:true,c8p1:true,difficulty:mode,profile:'shell',mature:false,rulesVersion:version});
  p.memory.deckCounts={thornMail:4,guard:6};p.memory.relicIds=[...s.run.relics];p.memory.relicNames=s.run.relics.length?['玄龟甲']:[];
  const prediction=p.reactiveReturn(view),r=resolve(s),actual=r.counters.reduce((n,text)=>n+Number(text.match(/反击 (\d+) 点伤害/)[1]),0);assert.equal(prediction,actual,mode+'/'+version);
 }
});
test('new UI explains the cumulative cap, and old saves still show their actual old rule',()=>{
 const s=fight(),visible=combatStatusItems(s.run.statuses,s.run,'player').find(x=>x.id==='shellGuard'),text=statusPresentation(visible,s.run,'player');
 assert.match(text.summary,/累计耗甲/);assert.match(text.explanation,/每回合一次/);assert.match(text.explanation,/持续伤害/);assert.match(text.explanation,/护身咒不计入/);assert.match(text.timing,/0\/12/);
 assert.match(relicTextForRun(fight({mode:'trueMartial'}).run,'turtleShell'),/累计实际耗甲/);
 const old=fight({version:C8P11_RULES_VERSION}),oldVisible=combatStatusItems(old.run.statuses,old.run,'player').find(x=>x.id==='shellGuard');assert.doesNotMatch(statusPresentation(oldVisible,old.run,'player').summary,/累计/);
 assert.doesNotMatch(relicTextForRun(fight({mode:'trueMartial',version:C8P11_RULES_VERSION}).run,'turtleShell'),/累计/);
 for(const version of [C8P11_RULES_VERSION,C8P12_RULES_VERSION]){assert(SUPPORTED_RULES_VERSIONS.includes(version));assert(usesC6CardCycle({rulesVersion:version}));assert(usesC8P11Rules({rulesVersion:version}));}
 for(const mode of ['beginner','regular','hard','trueMartial'])assert.deepEqual(tuningForRun({rulesVersion:C8P11_RULES_VERSION,difficulty:mode,trueMartial:mode==='trueMartial'}),tuningForRun({rulesVersion:C8P12_RULES_VERSION,difficulty:mode,trueMartial:mode==='trueMartial'}));
});
