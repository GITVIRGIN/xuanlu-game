import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { decodeSave, encodeSave } from "../src/core/save-codec.js";
import { createInitialState, startRun, makeCard } from "../src/core/state.js";
import { reduceGame } from "../src/core/reducer.js";
import { SAVE_KEY, LAST_GOOD_KEY, loadGame, saveGame, getSaveRecovery, resolveSaveRecovery } from "../src/core/save.js";
import { parseSimulationResults, assessRow, PROFILES } from "./balance-results.mjs";
import { applyEffect } from "../src/core/effects.js";
import { previewEnemyIntent } from "../src/core/combat.js";
import { describeStatus } from "../src/ui/statusDetails.js";
import { statusInfo } from "../src/core/data.js";

const legacy = JSON.parse(await readFile(new URL("./fixtures/published-combat-legacy.json",import.meta.url),"utf8"));

test("a pristine player and both normal openings round-trip without late meta defaults",()=>{
  const pristine=createInitialState();
  const states=[pristine,startRun(pristine,{seed:2028100101,difficulty:'beginner'}),startRun(pristine,{seed:2028100101,difficulty:'regular'})];
  for(const state of states)assert.deepEqual(decodeSave(encodeSave(state)),state);
  assert.equal(pristine.meta.soul,0);assert.equal(pristine.meta.totalRuns,0);
  assert.ok(Object.values(pristine.meta.talents).every(level=>level===0));
  assert.ok(Object.values(pristine.meta.mythMastery).every(level=>level===0));
  assert.deepEqual(pristine.meta.collectedRelics,[]);
});

test("invalid or stale route commands cannot reset enemies, turn, energy, or RNG",()=>{
  const combat=structuredClone(legacy);combat.run.energy=0;combat.run.combat.turn=4;combat.run.combat.enemies[0].hp=1;
  assert.deepEqual(reduceGame(combat,{type:"chooseNode",nodeId:"does-not-exist"}),combat);
  const route=startRun(createInitialState());
  assert.deepEqual(reduceGame(route,{type:"chooseNode",nodeId:"does-not-exist"}),route);
  const legal=reduceGame(route,{type:"chooseNode",nodeId:route.run.nodeChoices.find(n=>n.type==="main").id});
  assert.equal(legal.phase,"combat");assert.equal(legal.run.combat.turn,1);
});

test("thunder explanation matches real normal and true-martial resolution without invented stun",()=>{
  for(const [tm,damage] of [[false,60],[true,120]]){
    const state=structuredClone(legacy);state.run.trueMartial=tm;state.run.relics=tm?["nineSkyTribulation"]:[];
    const enemy=state.run.combat.enemies[0];enemy.hp=250;enemy.maxHp=250;enemy.block=99;enemy.statuses=[{id:"thunderMark",stacks:7}];
    const detail=describeStatus({id:"thunderMark",stacks:7},state.run);
    assert.ok(detail.lines[1].includes(`${damage} 点`));assert.ok(detail.lines[1].includes("还差 1 层"));
    assert.ok(!detail.lines[1].includes("眩晕"));
    applyEffect(state,{type:"thunderMark",target:"enemy",stacks:1},enemy.uid);
    assert.equal(enemy.hp,250-damage);assert.equal(enemy.block,99);
    assert.ok(!enemy.statuses.some(s=>s.id==="stun"&&s.stacks>0));
  }
});
test("poison explanation and enemy preview agree on four attack reduction at eight stacks",()=>{
  const state=structuredClone(legacy),enemy=state.run.combat.enemies[0];
  enemy.intent={type:"attack",value:10,text:"attack 10"};enemy.statuses=[{id:"poison",stacks:8}];
  assert.equal(previewEnemyIntent(state.run,enemy).poisonWeakness,4);
  assert.ok(describeStatus({id:"poison",stacks:8},state.run).lines[1].includes("虚弱 4 点"));
  assert.ok(statusInfo.poison.text.includes("每 2 层"));
  assert.ok(statusInfo.poison.text.includes("最多 -5"));
});
function useStorage(values = {}, quota = false) {
  const store = new Map(Object.entries(values));
  globalThis.localStorage = { getItem:key=>store.get(key)??null, setItem:(key,value)=>{if(quota)throw new Error("QuotaExceededError");store.set(key,value);},removeItem:key=>store.delete(key) };
  return store;
}
function badCardSave() {
  const state=structuredClone(legacy);state.meta.soul=321;
  state.run.combat.hand[0].cardId="unknown-published-card";
  return JSON.stringify(state);
}

test("published combat save migrates without losing run or mutating its input",()=>{
  const original=JSON.stringify(legacy);
  const decoded=decodeSave(original);
  assert.deepEqual(decoded.run,legacy.run);
  assert.equal(JSON.stringify(legacy),original);
  assert.deepEqual(decodeSave(encodeSave(decoded)),decoded);
});
test("legacy true martial and faction mastery keep their original progression",()=>{
  const state=structuredClone(legacy);
  state.run.trueMartial=true;delete state.run.difficulty;delete state.run.rollsMax;
  state.meta.factionMastery={"天庭":3};delete state.meta.mythMastery;
  const decoded=decodeSave(JSON.stringify(state));
  assert.equal(decoded.run.difficulty,"trueMartial");assert.equal(decoded.run.rollsMax,5);
  assert.equal(decoded.meta.mythMastery["天庭"],3);
  assert.deepEqual(decoded.run.deck,state.run.deck);
});
test("unknown card is archived verbatim and blocks all automatic overwrites",()=>{
  const raw=badCardSave();const store=useStorage({[SAVE_KEY]:raw});
  assert.equal(loadGame().phase,"home");
  const recovery=getSaveRecovery();assert.ok(recovery);assert.ok(recovery.backupKey);
  assert.equal(store.get(recovery.backupKey),raw);assert.equal(store.get(SAVE_KEY),raw);
  saveGame(createInitialState());assert.equal(store.get(SAVE_KEY),raw);
  const next=resolveSaveRecovery("home");
  assert.equal(next.phase,"home");assert.equal(next.meta.soul,321);
  assert.equal(store.get(recovery.backupKey),raw);assert.equal(getSaveRecovery(),null);
});
test("a previous valid save can be restored while keeping the damaged original",()=>{
  const raw=badCardSave();const good=encodeSave(decodeSave(JSON.stringify(legacy)));
  const store=useStorage({[SAVE_KEY]:raw,[LAST_GOOD_KEY]:good});loadGame();
  const recovery=getSaveRecovery();assert.equal(recovery.previousAvailable,true);
  const restored=resolveSaveRecovery("previous");
  assert.equal(restored.phase,"combat");assert.equal(restored.run.hp,legacy.run.hp);
  assert.equal(store.get(recovery.backupKey),raw);
});
test("quota failure cannot replace the only original save",()=>{
  const raw=badCardSave();const store=useStorage({[SAVE_KEY]:raw},true);loadGame();
  assert.equal(getSaveRecovery().backupKey,null);
  assert.throws(()=>resolveSaveRecovery("home"),/Quota/);
  assert.equal(store.get(SAVE_KEY),raw);
});
test("malformed JSON and future schemas remain recoverable instead of being overwritten",()=>{
  for(const raw of ['{broken',JSON.stringify({...legacy,saveSchema:99})]){
    const store=useStorage({[SAVE_KEY]:raw});loadGame();
    const recovery=getSaveRecovery();assert.ok(recovery);
    assert.equal(store.get(recovery.backupKey),raw);assert.equal(store.get(SAVE_KEY),raw);
  }
});
test("invalid card references and non-finite resources are rejected before rendering",()=>{
  assert.throws(()=>decodeSave(badCardSave()),/卡牌/);
  const state=structuredClone(legacy);state.run.hp=null;
  assert.throws(()=>decodeSave(JSON.stringify(state)),/hp/);
});
test("legitimate terminal saves and pending discard choices survive reload",()=>{
  const terminal=reduceGame(structuredClone(legacy),{type:"abandonRun"});
  assert.equal(decodeSave(encodeSave(terminal)).phase,"gameOver");
  const pending=structuredClone(legacy);
  pending.run.pendingChoice={type:"discardPick",count:1,title:"取回",excludeStyles:["control"]};
  assert.deepEqual(decodeSave(encodeSave(pending)).run.pendingChoice,pending.run.pendingChoice);
});

const validRows=()=>PROFILES.map(profile=>({profile,mode:"normal",runs:10,effectiveRuns:10,timeouts:0,wins:2,winRate:0.2,avgFloor:14,errors:[],simErrors:[]}));
test("balance gate rejects the original empty-success regression",()=>{
  assert.throws(()=>parseSimulationResults("[]","normal",10),/six/);
  assert.equal(parseSimulationResults(JSON.stringify(validRows()),"normal",10).length,6);
});
test("balance gate rejects missing, duplicated, and inconsistent outcomes",()=>{
  const duplicate=validRows();duplicate[5].profile=duplicate[0].profile;
  assert.throws(()=>parseSimulationResults(JSON.stringify(duplicate),"normal",10),/duplicate/);
  const incomplete=validRows();incomplete[0].effectiveRuns=9;
  assert.throws(()=>parseSimulationResults(JSON.stringify(incomplete),"normal",10),/incomplete/);
  const wrong=validRows();wrong[0].winRate=0.9;
  assert.throws(()=>parseSimulationResults(JSON.stringify(wrong),"normal",10),/inconsistent/);
});
test("timeouts cannot satisfy the true martial zero-win target",()=>{
  assert.equal(assessRow({mode:"trueMartial",winRate:0,timeouts:10,effectiveRuns:0}).status,"FAIL");
});
test("published thunder/fire lethal resolution clears combat once and keeps reward flow",()=>{
  const originalNow=Date.now;Date.now=()=>1;
  let state;try{state=startRun(createInitialState());}finally{Date.now=originalNow;}
  state=reduceGame(state,{type:"chooseNode",nodeId:state.run.nodeChoices.find(n=>n.type==="main").id});
  assert.equal(state.run.combat.enemies.length,1);
  const enemy=state.run.combat.enemies[0];enemy.hp=100;enemy.maxHp=100;enemy.block=99;enemy.statuses=[{id:"thunderMark",stacks:10}];
  const card=makeCard(state.run,"flameTalisman");state.run.combat.hand=[card];
  const result=reduceGame(state,{type:"playCard",cardUid:card.uid,targetUid:enemy.uid});
  assert.equal(result.phase,"reward");assert.equal(result.run.combat,null);
  assert.ok(result.run.rewards.length>0);assert.ok(result.run.gold>0);
  const again=reduceGame(result,{type:"playCard",cardUid:card.uid,targetUid:enemy.uid});
  assert.equal(again.run.gold,result.run.gold);assert.deepEqual(again.run.rewards,result.run.rewards);
});
