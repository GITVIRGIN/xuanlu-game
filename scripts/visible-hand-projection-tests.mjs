import test from'node:test';import assert from'node:assert/strict';import{readFile}from'node:fs/promises';
import{executeGameCommand}from'../src/core/reducer.js';import{projectVisibleState}from'./visible-ui-simulation.mjs';
const initial=JSON.parse(await readFile(new URL('./fixtures/user-20261010-true-martial.json',import.meta.url),'utf8')).initialState;
test('source observation uses the live arrival order before and after a free exchange',()=>{
 let s=executeGameCommand(initial,{type:'martialSelect'}).state;s=executeGameCommand(s,{type:'startTrueMartial',style:'shell',seed:973},{startRulesVersion:'four-difficulty-c8p2'}).state;
 const node=s.run.nodeChoices.find(x=>x.type==='main');s=executeGameCommand(s,{type:'chooseNode',nodeId:node.id}).state;
 for(let i=0;i<3;i++){const v=projectVisibleState(s),order=s.run.combat.flags.handDisplayOrder;assert.deepEqual(v.hand.map(c=>c.uid),order);assert.deepEqual(v.hand.map(c=>c.index),Array.from({length:order.length},(_,i)=>i));const card=v.hand.find(c=>c.discard&&!c.retained);if(!card)break;s=executeGameCommand(s,{type:'discardHandCard',cardUid:card.uid}).state;}
});
