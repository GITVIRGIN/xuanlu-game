import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {shopAvailability} from '../src/ui/shopAvailability.js';
import {executeGameCommand} from '../src/core/reducer.js';
import {MIN_DECK_SIZE} from '../src/core/types.js';
const fixture=JSON.parse(await readFile(new URL('./fixtures/ui-tm-shop-no-basic.json',import.meta.url),'utf8'));
const stock=(state,id)=>state.run.shopStock.find(item=>item.id===id);
test('actual floor 15 shop disables basic purge after the last basic card is removed',()=>{
  const availability=shopAvailability(fixture,stock(fixture,'purgeBasic'));
  assert.equal(availability.canBuy,false);assert.equal(availability.label,'无可剔牌');
  const result=executeGameCommand(fixture,{type:'buyShopItem',itemId:'purgeBasic'});
  assert.equal(result.state.run.gold,fixture.run.gold);
  assert.equal(result.state.run.deck.length,fixture.run.deck.length);
  assert.equal(stock(result.state,'purgeBasic').sold,false);
});
test('valid any-card purge stays purchasable and settlement still works',()=>{
  const item=stock(fixture,'purgeWithBlood');
  assert.equal(shopAvailability(fixture,item).canBuy,true);
  const result=executeGameCommand(fixture,{type:'buyShopItem',itemId:item.id});
  assert.equal(result.state.run.gold,fixture.run.gold-item.price);
  assert.equal(stock(result.state,item.id).sold,true);
  assert.ok(result.state.run.pendingPurge);
});
test('minimum deck and depleted funds disable otherwise eligible stock',()=>{
  const state=structuredClone(fixture);state.run.deck=state.run.deck.slice(0,MIN_DECK_SIZE);
  assert.equal(shopAvailability(state,stock(state,'purgeWithBlood')).label,'已达最低牌数');
  state.run.gold=0;
  assert.equal(shopAvailability(state,stock(state,'purgeWithBlood')).label,'金钱不足');
});
