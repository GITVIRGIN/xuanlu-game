import { readFile } from 'node:fs/promises';
const legacy=JSON.parse(await readFile(new URL('./published-combat-legacy.json',import.meta.url),'utf8'));
export function cardContractSetup(cardId,trueMartial,primed){
  const state=structuredClone(legacy),run=state.run,combat=run.combat;
  run.trueMartial=trueMartial;run.difficulty=trueMartial?'trueMartial':'regular';run.relics=[];
  run.hp=50;run.maxHp=100;run.energy=20;run.maxEnergy=21;run.handLimit=10;run.deckLimit=60;
  run.pendingChoice=null;run.pendingPurge=null;combat.block=primed?40:0;
  const card={uid:'contract-card',cardId};run.deck.push(card);combat.hand=[card];
  combat.discardPile=[{uid:'contract-discard',cardId:'guard'}];
  run.statuses=primed?[{id:'spirit',stacks:4},{id:'battleIntent',stacks:7},{id:'spikes',stacks:3}]:[];
  for(const enemy of combat.enemies){
    enemy.hp=1000;enemy.maxHp=1000;enemy.block=primed?20:0;
    enemy.statuses=primed?[{id:'thunderMark',stacks:7},{id:'burn',stacks:4},{id:'bleed',stacks:9},{id:'poison',stacks:8},{id:'chaos',stacks:2},{id:'bind',stacks:2}]:[];
  }
  return {state,action:{type:'playCard',cardUid:card.uid,targetUid:combat.enemies[0].uid}};
}
