import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { reduceGame } from '../src/core/reducer.js';
import { executeGameCommand } from '../src/core/reducer.js';
import { cards } from '../src/core/data.js';
import { cardContractSetup } from './fixtures/card-contract-setup.mjs';
const golden=JSON.parse(await readFile(new URL('./fixtures/published-card-contracts.json',import.meta.url),'utf8'));
assert.equal(Object.keys(cards).length,golden.uniqueCards);
for(const id of Object.keys(cards))test(`published configured effects: ${id}`,()=>{
  const cases=golden.contracts.filter(c=>c.cardId===id);assert.equal(cases.length,4);
  for(const row of cases){
    const {state,action}=cardContractSetup(id,row.trueMartial,row.primed);
    assert.ok(!row.originalError,`Original execution failure requires an explicit repair test: ${JSON.stringify(row.originalError)}`);
    // Retain the original golden file. R6 changes actual energy consumption only;
    // printed-cost spirit capacity, reward weights and faction contribution stay original.
    const expected=structuredClone(row.expected);
    if(id==='warGodStrike'){
      expected.run.energy+=1;
      const played=expected.run.combat.log.indexOf('你打出 战神一击。');assert.ok(played>=0);
      expected.run.combat.log.splice(played+1,0,'战神一击轻耗：费用 -1。');
    }
    assert.deepEqual(reduceGame(state,action),expected,`${id} trueMartial=${row.trueMartial} primed=${row.primed}`);
  }
});

test('warGodStrike can fill one remaining energy, without granting a free play at zero',()=>{
  const {state,action}=cardContractSetup('warGodStrike',true,false);
  state.run.energy=1;
  const result=executeGameCommand(state,action);
  assert.equal(result.accepted,true);assert.equal(result.state.run.energy,0);
  assert.equal(state.run.energy,1);assert.equal(result.state.run.combat.hand.length,0);
  assert.equal(result.state.run.combat.enemies[0].hp,980);
  assert.ok(result.state.run.combat.log.includes('战神一击轻耗：费用 -1。'));
  assert.ok(!result.state.run.combat.log.some(l=>l.includes('洪荒箓印满级')));
  const empty=structuredClone(state);empty.run.energy=0;
  assert.equal(executeGameCommand(empty,action).accepted,false);
});

test('intrinsically discounted warGodStrike retains its original printed-cost spirit capacity',()=>{
  const play=stacks=>{
    const {state,action}=cardContractSetup('warGodStrike',true,false);
    state.run.statuses=[{id:'spirit',stacks}];
    return reduceGame(state,action).run.combat.enemies[0].hp;
  };
  assert.equal(play(0)-play(4),4);assert.equal(play(0)-play(12),8);
});
