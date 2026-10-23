import {createInitialState,makeCard} from '../../src/core/state.js';
import {executeGameCommand} from '../../src/core/reducer.js';
export function impactFixture(ids=['strike']) {
 let s=executeGameCommand(createInitialState(),{type:'startRegular',seed:12345}).state;
 s=executeGameCommand(s,{type:'chooseNode',nodeId:s.run.nodeChoices.find(n=>n.type==='main').id}).state;
 s.run.relics=[];s.run.statuses=[];s.run.energy=30;s.run.hp=s.run.maxHp;
 const c=s.run.combat;c.flags={};c.enemies[0].hp=c.enemies[0].maxHp=1000;c.enemies[0].block=0;c.enemies[0].statuses=[];
 c.enemies=[c.enemies[0],{...structuredClone(c.enemies[0]),uid:'impact-second',enemyId:'waterGhost',name:'水鬼'}];
 c.hand=ids.map(id=>makeCard(s.run,id));s.run.deck.push(...c.hand);
 return s;
}
