import { cards, startingDeck, relics, trueMartialDecks, trueMartialRelics } from "./data.js";
import { createArchetypeAffinity } from "./archetypes.js";
import { createRunGoal, markSpecialGoalBaseline } from "./goals.js";
import { prepareRouteChoice } from "./nodes.js";
import { applyMetaProgression, migrateMeta } from "./progression.js";
import { snapshotMythMastery } from "./myth.js";
import { CURRENT_RULES_VERSION, LEGACY_RULES_VERSION, SUPPORTED_RULES_VERSIONS, DIFFICULTY_BY_ID, isRebalancedRules, tuningForRun, startingDeckForRules } from './difficulties.js';
import {usesC9P1Rules} from './difficulties.js';


export function createInitialState() {
  return {
    phase: "home",
    run: null,
    meta: migrateMeta({}),
    message: "山门未启。",
  };
}

export function cloneState(state) {
  return structuredClone(state);
}

export function nextUid(run, prefix) {
  run.nextUid += 1;
  return `${prefix}_${run.nextUid}`;
}

export function makeCard(run, cardId) {
  if (!cards[cardId]) {
    throw new Error(`未知卡牌：${cardId}`);
  }

  return {
    uid: nextUid(run, "card"),
    cardId,
  };
}

export function startRun(state, trueMartialStyleOrOpts = null, difficulty = null) {
  const options = trueMartialStyleOrOpts && typeof trueMartialStyleOrOpts === "object" && !Array.isArray(trueMartialStyleOrOpts)
    ? { ...trueMartialStyleOrOpts }
    : { trueMartialStyle: trueMartialStyleOrOpts, difficulty };
  // Compatibility boundary for existing tools. New commands always supply seed.
  options.seed ??= Date.now();
  return initializeRun(cloneState(state), options);
}

export function initializeRun(next, options = {}) {
  if (!Number.isSafeInteger(options.seed)) throw new TypeError("Run seed must be an explicit safe integer");
  const rulesVersion=options.rulesVersion ?? CURRENT_RULES_VERSION;
  if (!SUPPORTED_RULES_VERSIONS.includes(rulesVersion)) throw new TypeError('Unsupported run rules version');
  const seed=(options.seed>>>0)||1;
  let style=options.trueMartialStyle ?? null, difficulty=options.difficulty ?? 'beginner';
  next.meta=migrateMeta(next.meta);next.run=null;
  // Historical helper accepted a difficulty in its first positional argument.
  if (Object.hasOwn(DIFFICULTY_BY_ID,style)) {difficulty=style;style=null;}
  if (style && !Object.hasOwn(trueMartialDecks,style)) {next.message='未知真武流派。';return next;}
  if (style) difficulty='trueMartial';
  if (difficulty==='trueMartial'&&!style) {next.message='真武模式需要指定流派。';return next;}
  const definition=DIFFICULTY_BY_ID[difficulty];
  if (!definition || (difficulty==='hard'&&rulesVersion===LEGACY_RULES_VERSION)) {next.message='未知行旅难度。';return next;}
  const tm=difficulty==='trueMartial',relicId=tm?trueMartialRelics[style]:null;
  next.run={
    seed,nextUid:0,floor:1,goal:createRunGoal(seed,tm),nodeChoices:[],currentNode:null,
    archetypeAffinity:createArchetypeAffinity(),mythMastery:snapshotMythMastery(next.meta),
    mythStats:tm&&!usesC9P1Rules({trueMartial:tm,rulesVersion})?{lastAward:null}:{plays:{},lastAward:null},lossStreak:next.meta.lossStreak??0,
    completedSideTiers:{},finalSideCompleted:false,shopTiers:[],visitedShopTiers:[],finalShopVisited:false,
    shopStock:[],pendingChoice:null,guaranteedNextHand:[],retainedHand:[],lastGoldDrop:0,
    hp:72,maxHp:72,gold:0,energy:3,maxEnergy:3,handLimit:5,deckLimit:30,deck:[],
    relics:relicId?[relicId]:[],statuses:[],combat:null,rewards:[],finished:false,
    difficulty,rollsUsed:0,rollsMax:definition.rolls,
    ...(tm?{factionAffinity:{},trueMartial:true,trueMartialStyle:style}:{}),
    ...(rulesVersion===LEGACY_RULES_VERSION?{}:{rulesVersion}),
  };
  if (isRebalancedRules(next.run)) {
    const tune=tuningForRun(next.run);next.run.energy=tune.startingEnergy;next.run.maxEnergy=tune.startingEnergy;next.run.handLimit=tune.startingHand;
  }
  applyMetaProgression(next.run,next.meta);
  if (!tm) markSpecialGoalBaseline(next.run);
  next.run.deck=startingDeckForRules(tm?trueMartialDecks[style]:startingDeck,next.run,style).map(id=>makeCard(next.run,id));
  next.meta.totalRuns+=1;
  next.message=tm?`真武降临——你以${style}之名入山。`:
    difficulty==='beginner'?'入门旅者，携一卷残箓入山。行旅符微光护身。':
    difficulty==='hard'?'山路险峻，审视敌意，择机破局。':'你踏上山路，背后不再有行旅符的光，唯有手中残箓为凭。';
  return prepareRouteChoice(next);
}

// V2.6: Normal relics required to unlock True Martial (exclude TM-only, unimplemented)
export function normalUnlockRelics() {
  return Object.values(relics).filter(r =>
    r.implemented !== false &&
    r.trueMartialOnly !== true &&
    !r.text?.includes("真武专属")
  );
}

export function isTrueMartialUnlocked(meta) {
  const mastery = meta?.mythMastery ?? {};
  const normalRelicIds = normalUnlockRelics().map(r => r.id);
  const allNormalRelics = normalRelicIds.every(id => (meta.collectedRelics || []).includes(id));
  const threeAtThree = Object.values(mastery).filter(v => v >= 3).length >= 3;
  return allNormalRelics && threeAtThree;
}

export function canShowTrueMartialEntry(state) {
  if (!state || !state.meta) return false;
  if (state.phase !== "home" && state.phase !== "gameOver") return false;
  return isTrueMartialUnlocked(state.meta);
}
