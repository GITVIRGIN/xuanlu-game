import test from 'node:test';
import assert from 'node:assert/strict';
import {cardContractSetup} from './fixtures/card-contract-setup.mjs';
import {executeGameCommand} from '../src/core/reducer.js';
import {relics} from '../src/core/data.js';
import {CURRENT_RULES_VERSION} from '../src/core/difficulties.js';
import {previewRelicVitals} from '../src/ui/relicRewardPreview.js';
import {scoreRelicOption} from './relic-decision-policy.mjs';

test('relic preview matches real settlement across acquisition costs and health boundaries',()=>{
  let checked=0;
  for(const id of Object.keys(relics).filter(id=>id!=='hollowBlessing'))for(const bloodSacrifice of [false,true])for(const [hp,maxHp] of [[109,109],[90,109],[29,109],[25,73],[31,31],[1,1]]){
    const {state}=cardContractSetup('guard',true,false),run=state.run;
    run.rulesVersion=CURRENT_RULES_VERSION;run.hp=hp;run.maxHp=maxHp;run.floor=2;run.combat=null;run.currentNode={id:'main_2',type:'main',tier:1};
    const reward={id:'preview-test',type:'relic',value:id,bloodSacrifice};run.rewards=[reward];state.phase='reward';
    const expected=previewRelicVitals(run,reward),result=executeGameCommand(state,{type:'chooseReward',rewardId:reward.id});
    assert.equal(result.accepted,true,`${id} accepted`);assert.equal(result.state.run.hp,expected.hp,`${id} hp`);assert.equal(result.state.run.maxHp,expected.maxHp,`${id} maxHp`);checked++;
  }
  assert.equal(checked,240);
});
test('blood sacrifice plus blood contract exposes the combined permanent loss',()=>{
  assert.deepEqual(previewRelicVitals({hp:109,maxHp:109,relics:[]},{value:'bloodContract',bloodSacrifice:true}),{hp:37,maxHp:59,hpLoss:72,maxHpLoss:50,duplicate:false});
});
test('corrected policy values permanent HP, synergy and harmful relics',()=>{
  const r={hp:109,maxHp:109,relics:[],floor:5,trueMartial:true},f={physical:4,block:4,heal:1};
  const free=scoreRelicOption(r,{value:'turtleShell'},f);
  const paid=scoreRelicOption(r,{value:'turtleShell',bloodSacrifice:true},f);
  assert.ok(free>paid+100);
  assert.ok(scoreRelicOption(r,{value:'chaosTreasure'},f)<0);
  assert.equal(scoreRelicOption(r,{value:'turtleShell',bloodSacrifice:true},f,'noSacrifice'),-1000);
  assert.equal(scoreRelicOption(r,{value:'turtleShell',bloodSacrifice:true},f,'legacy'),65);
});
