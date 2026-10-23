import { heavenlyEncounterFloor } from './heavenly-siege.js';
import {ordinaryEnemyControlRank} from './enemy-control-rank.js';
import {usesC9P7Rules,usesC9P6Rules,usesC9P5Rules,usesC9P1Rules,usesC9P2Rules,usesC9P3Rules,usesC9P4Rules} from './difficulties.js';
import {c9EnemyIds,configureC9Encounter,configureC9EarlyBoss,configureC9P3Attacks,setC9EncounterIntents} from './true-martial-encounters.js';
import {usesC8P10Rules} from './difficulties.js';
import { recordHandArrival } from "./hand-events.js";
import {grantPaidSpikeGuard} from './relic-triggers.js';
import { beginRhythmTurn, prepareRhythmEndTurn, canExchangeCard } from "./hand-rhythm.js";
import { playerCombatant as playerAsFighter } from "./player-combatant.js";
import { drawCards } from "./card-piles.js";
import { finishCombatIfWon, finishDefeat } from "./combat-settlement.js";
export { drawCards } from "./card-piles.js";
export { finishCombatIfWon } from "./combat-settlement.js";
import { poisonAttackReductionForStacks, effectiveMaxEnergy, C8P2_SPIKE_RETURN_RATIO } from "./rules.js";
export { effectiveMaxEnergy } from "./rules.js";
import { cards, enemies, relics, trueMartialEnemies } from "./data.js";
import { dominantArchetype } from "./archetypes.js";
import { beginFormationVanguard, applyCardEffects, applyIncomingDamage, forceControlBreak, gainControlResist, tickDamageStatus } from "./effects.js";
import { impactBefore, recordImpact } from "./impact-events.js";
import { onEnemyKilled } from "./combat-events.js";
import { choice, randomInt, shuffle } from "./rng.js";
import { applyMythCombatStartBonuses, commitEffectiveCardCost, effectiveCardCost, recordMythCardPlay } from "./myth.js";
import {
  addStatus,
  clearStatus,
  reduceConsumableDebuff,
  reduceStatus,
  reduceNaturalConsumableDebuff,
  reduceNaturalStatus,
  statusLabel,
  statusStacks,
} from "./status.js";
import { usesC8P1Rules, usesC8P2Rules, ordinaryBossPressure, locksExchangeReplacements, usesC8Rules, usesC7Rhythm, rhythmPressureAtFloor, usesC6CardCycle, usesC6Regular, REGULAR_BOSS_ESCORT_COUNTS, tuningForRun, difficultyForRun, isRebalancedRules, blockDecayForRun, blockDecayExplanation, enemyAttackValue, enemyStatusValue, enemyBlockValue, controlBreakEnabled } from "./difficulties.js";
import { MAX_FLOOR, TIER_SIZE, TRUE_MARTIAL_MAX_FLOOR, TRUE_MARTIAL_TIER_SIZE, DIFFICULTY_BEGINNER, DIFFICULTY_REGULAR } from "./types.js";
import { isBossFloor } from "./nodes.js";
import { usesC8P4Rules, usesC8P5Rules, usesC8P6Rules, usesC8P8Rules } from "./difficulties.js";

const ROUND_DECAY_STATUSES = ["curse", "spirit", "battleIntent", "ward", "stasis", "brittle", "spikes", "blockShield"];
const ROUND_DECAY_CONSUMABLE_DEBUFFS = ["chaos"];

export function startCombat(state) {
  const run = state.run;
  if (!run) return state;

  const enemyStates = createEnemiesForFloor(run);
  const retainedHand = takeRetainedHand(run);
  if (usesC6Regular(run) || usesC7Rhythm(run)) retainedHand.length = 0;
  const retainedUids = new Set(retainedHand.map((card) => card.uid));
  const nodeTitle = run.currentNode?.title ?? `第 ${run.floor} 层`;
  run.combat = {
    turn: 1,
    enemies: enemyStates,
    hand: retainedHand,
    drawPile: shuffle(run, run.deck.filter((card) => !retainedUids.has(card.uid))),
    discardPile: [],
    block: 0,
    log: [`${nodeTitle}，妖气逼近。`],
    flags: {},
  };

  if(usesC9P5Rules(run))run.combat.entryHp=run.hp;

  // V3.0: initialize True Martial formation
  initializeTrueMartialFormation(state);

  state.phase = "combat";
  startPlayerTurn(state);

  // T0B guard: startPlayerTurn may cause death via DOT (poison/bleed/burn),
  // which calls finishDefeat → sets run.combat = null. Guard against null access.
  if (state.phase !== "combat" || !run.combat) {
    return state;
  }

  const combat = run.combat;

  // V3.13M: regular-only physical momentum relief.
  // Visible support for regular physical runs after floor 10.
  // It does not affect beginner or trueMartial, and does not affect non-physical archetypes.
  if (!isRebalancedRules(run) && run.difficulty === DIFFICULTY_REGULAR && !combat.flags.regularPhysicalMomentumApplied) {
    const dom = dominantArchetype(run)?.style ?? null;
    if (dom === "physical" && run.floor >= 10) {
      combat.flags.regularPhysicalMomentumApplied = true;
      const intent = 2;
      const blockGain = run.floor >= 13 ? 3 : 2;
      addStatus(run, "battleIntent", intent);
      combat.block = (combat.block ?? 0) + blockGain;
      combat.log.push(`武道回响稳住攻势，获得 ${intent} 层战意与 ${blockGain} 点格挡。`);
    }
  }

  // V1.3: 行旅符 — beginner mode travel blessing (tuned via difficultyTuning)
  if (run.difficulty === DIFFICULTY_BEGINNER && !combat.flags.travelBlessingApplied) {
    const tune = tuningForRun(run);
    combat.flags.travelBlessingApplied = true;
    combat.block = (combat.block ?? 0) + tune.travelBlock;
    const msgs = [`行旅符微光护身，获得 ${tune.travelBlock} 点格挡`];

    // Archetype bonus (based on deck composition) — reduced from v1.2
    const dom = dominantArchetype(run)?.style ?? null;
    if (dom === "physical") {
      addStatus(run, "battleIntent", 2);  // was 3
      combat.block = (combat.block ?? 0) + 2;  // was 4
      msgs.push("行旅符感应武道，战意初燃");
    } else if (dom === "bleed") {
      for (const enemy of (combat.enemies ?? [])) {
        if (enemy.hp > 0) addStatus(enemy, "bleed", isRebalancedRules(run)?tune.openingBleed:2);
      }
      msgs.push("行旅符感应血路，敌方气血翻涌");
    } else if (dom === "shell") {
      combat.block = (combat.block ?? 0) + 8;  // was 14
      addStatus(run, "spikes", 2);  // was 3
      msgs.push("行旅符感应守御，格挡之势更稳");
    } else if (dom === "spell") {
      combat.flags.travelSpellCharge = isRebalancedRules(run)?tune.openingSpellCharges:2;
      msgs.push("行旅符感应雷法，两缕雷火引随身流转");
    } else if (dom === "poison") {
      for (const enemy of (combat.enemies ?? [])) {
        if (enemy.hp > 0) addStatus(enemy, "poison", isRebalancedRules(run)?tune.openingPoison:1);
      }
      msgs.push("行旅符感应毒瘴，敌方沾染毒息");
    } else if (dom === "control") {
      // No extra draw — beginner control already strong
      msgs.push("行旅符感应心机，心神更稳");
    }
    combat.log.push(msgs.join("，") + "。");
  }

  if (isRebalancedRules(run) && run.difficulty!==DIFFICULTY_BEGINNER && tuningForRun(run).travelBlock>0) {
    const amount=tuningForRun(run).travelBlock;combat.block+=amount;combat.log.push(`稳住气息，获得 ${amount} 点格挡。`);
  }

  if (hasTrueMartialRelic(run, "chaosTreasure") && !combat.flags.chaosTreasureApplied) {
    combat.flags.chaosTreasureApplied = true;
    for (const enemy of (combat.enemies ?? [])) {
      if (enemy.hp > 0) {
        addStatus(enemy, "controlResist", 1);
      }
    }
    combat.log.push("混沌灵宝震动，敌方心神自守，获得定力。");
  }
  if (hasTrueMartialRelic(run, "asuraHeart") && !combat.flags.asuraBleedApplied) {
    combat.flags.asuraBleedApplied = true;
    for (const enemy of (combat.enemies ?? [])) {
      if (enemy.hp > 0) addStatus(enemy, "bleed", 4);
    }
    combat.log.push("修罗心鼓动，敌方气血翻涌。");
  }
  if (hasTrueMartialRelic(run, "turtleShell")) {
    combat.block = (combat.block ?? 0) + 30;
    combat.log.push("玄龟甲护身，开局格挡 +30。");
  }
  if (hasTrueMartialRelic(run, "poJunLing")) {
    combat.block = (combat.block ?? 0) + 22;
    combat.log.push("破军令护体，开局格挡 +22。");
  }
  if (hasTrueMartialRelic(run, "nineSkyTribulation")) {
    for (const enemy of (combat.enemies ?? [])) {
      if (enemy.hp > 0) addStatus(enemy, "thunderMark", 3);
    }
    combat.log.push(usesC8P8Rules(run)
      ? "九天雷劫引动雷云，敌方获得 3 层雷痕。每12层雷痕触发60点天劫；每次若有至少3层灵气，消耗3层提高至120点。"
      : "九天雷劫引动雷云，敌方获得 3 层雷印。天劫总伤 120。");
  }
  if (hasTrueMartialRelic(run, "venomScripture")) {
    const openingTargets=usesC9P1Rules(run)?combat.enemies.filter(e=>e.hp>0).slice(0,1):combat.enemies??[];
    for (const enemy of openingTargets) {
      if (enemy.hp > 0) addStatus(enemy, "poison", 8);
    }
    combat.log.push(usesC9P1Rules(run)?'万毒真经：最前方敌人获得8层毒瘴，其他目标需要卡牌铺毒。':"万毒真经散发，敌人初始中毒。");
  }

  if (run.relics.includes("chaosFragment")) {
    const drawn = drawCards(state, 2);
    const before = run.energy;
    run.energy += 1;
    const gained = run.energy - before;
    run.combat.log.push(`${relics.chaosFragment.name} 震动：抽 ${drawn} 张牌，获得 ${gained} 点能量。`);
  }

  // R6: soulFurnace - +1 energy this combat, lose 8 HP
  if (run.relics.includes("soulFurnace")) {
    combat.flags.soulFurnaceBonus = 1;
    run.hp = Math.max(1, run.hp - 8);
    combat.log.push("魂炉点燃，本场能量上限 +1，但炽焰灼身，失去 8 点生命。");
  }

  // V3.1: infernoLotus — self-inflict burn at combat start
  if (run.relics.includes("infernoLotus") && !combat.flags.infernoLotusApplied) {
    combat.flags.infernoLotusApplied = true;
    addStatus(run, "burn", 3);
    combat.log.push("业火莲反燃自身，获得 3 层灼烧。");
  }

  return state;
}

function takeRetainedHand(run) {
  const handLimit = run.handLimit ?? 5;
  const deckUids = new Set(run.deck.map((card) => card.uid));
  const retained = (run.retainedHand ?? []).filter((card) => deckUids.has(card.uid)).slice(0, handLimit);
  run.retainedHand = [];
  return retained;
}

export function playCard(state, cardUid, targetUid) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat || state.phase !== "combat") return state;
  if (run.pendingChoice) {
    combat.log.push("先完成当前选择。");
    return state;
  }

  const cardIndex = combat.hand.findIndex((card) => card.uid === cardUid);
  const cardInstance = combat.hand[cardIndex];
  if (!cardInstance) return state;

  const card = cards[cardInstance.cardId];
  const costInfo = effectiveCardCost(run, card);
  const cost = costInfo.cost;

  if (card?.id === "meditate" && run.energy >= effectiveMaxEnergy(run)) {
    combat.log.push("能量已满，调息未生效。");
    return state;
  }

  if (run.energy < cost) {
    combat.log.push("能量不足。");
    return state;
  }

  run.energy -= cost;
  commitEffectiveCardCost(run, costInfo);
  combat.hand.splice(cardIndex, 1);
  if (!usesC6CardCycle(run)) combat.discardPile.push(cardInstance);
  combat.log.push(`你打出 ${card.name}。`);
  if (costInfo.firstFree) {
    combat.log.push("洪荒箓印满级：本场首张洪荒牌免费。");
  } else {
    if (costInfo.intrinsicReduced > 0) combat.log.push(`${card.name}轻耗：费用 -${costInfo.intrinsicReduced}。`);
    const masteryReduction = costInfo.reduced - (costInfo.intrinsicReduced ?? 0);
    if (masteryReduction > 0) combat.log.push(`洪荒箓印满级：费用 -${masteryReduction}。`);
  }
  recordMythCardPlay(run, card);
  // Keep the resolving card outside draw/discard until its effects are complete.
  // Commands are atomic; pending discard choices already exclude their source UID.
  applyCardEffects(state, cardInstance, targetUid);
  if (usesC6CardCycle(run) && run.combat === combat) combat.discardPile.push(cardInstance);

  return state;
}

export function endTurn(state) {
  const run = state.run;
  // CQA-P3-001-FIX-B: terminal guard — defeat before enemy turn processing
  if (!run) return state;
  if (run.finished) return state;
  if (state.phase === "gameOver") return state;
  if (run.hp <= 0) {
    finishDefeat(state, "残箓碎裂，山路断绝。");
    return state;
  }
  const combat = run?.combat;
  if (!combat || state.phase !== "combat") return state;
  if (run.pendingChoice) {
    combat.log.push("先完成当前选择。");
    return state;
  }

  if (usesC7Rhythm(run)) prepareRhythmEndTurn(state);
  enemyTurn(state);
  return state;
}

export function discardHandCard(state, cardUid) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat || state.phase !== "combat") return state;
  if (run.pendingChoice) {
    combat.log.push("先完成当前选择。");
    return state;
  }
  if (usesC7Rhythm(run)) {
    const check=canExchangeCard(run,cardUid);
    if (!check.ok) { combat.log.push(check.text); return state; }
  } else if (combat.flags.discardedThisTurn) {
    combat.log.push("本回合已主动弃牌。");
    return state;
  }

  const cardIndex = combat.hand.findIndex((card) => card.uid === cardUid);
  const cardInstance = combat.hand[cardIndex];
  if (!cardInstance) return state;

  combat.hand.splice(cardIndex, 1);
  combat.discardPile.push(cardInstance);
  if (usesC7Rhythm(run)) {
    (combat.flags.exchangedCardUids ??= []).push(cardUid);
    combat.flags.retainedCardUids=(combat.flags.retainedCardUids??[]).filter(uid=>uid!==cardUid);
  } else combat.flags.discardedThisTurn = true;
  const beforeDraw=new Set(combat.hand.map(c=>c.uid));
  const drawn = drawCards(state, 1, {allowReshuffle:!usesC7Rhythm(run)});
  if(locksExchangeReplacements(run))for(const card of combat.hand)if(!beforeDraw.has(card.uid))(combat.flags.exchangeReplacementUids??=[]).push(card.uid);
  combat.log.push(`主动弃置 ${cards[cardInstance.cardId].name}，抽 ${drawn} 张牌。`);
  return state;
}

export function startPlayerTurn(state) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat || state.phase !== "combat") return state;

  if(usesC9P5Rules(run)&&run.floor>=11&&combat.flags.vanguardTurn!==combat.turn){
    combat.flags.vanguardTurn=combat.turn;
    const interval=run.floor>=21?1:run.floor>=16?2:3;
    if((combat.turn-1)%interval===0){
      const attackers=combat.enemies.filter(e=>e.hp>0&&e.intent?.type==='attack');
      const chosen=attackers[Math.floor((combat.turn-1)/interval)%Math.max(1,attackers.length)];
      if(chosen)beginFormationVanguard(state,chosen);
    }
    // Coordinated turns are fixed by floor and turn, visible before input.
    // No replacement attacker is chosen after a kill.
    if(usesC9P6Rules(run)&&run.floor>=16){
      const boss=combat.enemies.some(e=>e.bossFormationRole);
      const coordinated=combat.turn%(boss?3:run.floor>=21?2:3)===0;
      if(coordinated){
        const attackers=combat.enemies.filter(e=>e.hp>0&&e.intent?.type==='attack');
        for(const enemy of attackers.slice(0,2))if(!enemy.controlBreak?.active)beginFormationVanguard(state,enemy);
        if(attackers.length>1)combat.log.push('协同破阵：本回合两名攻击者同时免控；出手前的脆化可用于抢杀，击破一名不会向另一名转移额度。');
      }
    }
  }
  if (usesC6CardCycle(run)) combat.flags.reshufflesThisTurn = 0;
  if (usesC6Regular(run) && combat.turn > 1) {
    combat.discardPile.push(...combat.hand);
    combat.hand = [];
    combat.log.push("回合更新：未打出的牌进入弃牌堆，重新抽取 5 张。");
  }
  if (usesC7Rhythm(run)) beginRhythmTurn(state);
  run.energy = effectiveMaxEnergy(run);
  decayPlayerBlock(combat,run);
  combat.flags.thunderSealUsed = false;
  combat.flags.discardedThisTurn = false;

  tickDamageStatus(state, playerAsFighter(run), "bleed");
  if (state.phase !== "combat") return state;
  tickDamageStatus(state, playerAsFighter(run), "burn");
  if (state.phase !== "combat") return state;
  tickDamageStatus(state, playerAsFighter(run), "poison");
  if (state.phase !== "combat") return state;

  applySpikesReflect(state);
  if (state.phase !== "combat") return state;

  if (run.relics.includes("jadeRuyi")) {
    addStatus(playerAsFighter(run), "spirit", 1);
    combat.log.push(`${relics.jadeRuyi.name} 生辉，获得 灵气 1。`);
  }

  if (combat.turn === 1) {
    applyMythCombatStartBonuses(run);
  }

  const handLimit = run.handLimit ?? 5;
  const turnHand = usesC7Rhythm(run) ? Math.min(6, handLimit) : usesC6Regular(run) ? Math.min(5, handLimit) : handLimit;
  const freeSlots = Math.max(0, turnHand - combat.hand.length);
  const guaranteedCount = drawGuaranteedCards(state, freeSlots);
  drawCards(state, Math.max(0, turnHand - combat.hand.length));

  // R6: cursedMirror extra draw each turn
  if (run.relics.includes("cursedMirror")) {
    drawCards(state, 1);
    combat.log.push("咒镜映照，额外抽取 1 张牌。");
  }

  combat.log.push(`第 ${combat.turn} 回合开始。`);

  return state;
}

function decayPlayerBlock(combat,run) {
  const before = combat.block;
  const amount=blockDecayForRun(run,before);
  combat.block = Math.max(0, combat.block - amount);
  if (before > combat.block) {
    combat.log.push(amount===1?"格挡自然衰减 1。":`格挡余势消散 ${amount}。`);
  }
}

function drawGuaranteedCards(state, maxCount) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat) return 0;

  const queue = run.guaranteedNextHand ?? [];
  if (queue.length === 0) return 0;

  let drawn = 0;
  const remaining = [];

  for (const uid of queue) {
    if (drawn >= maxCount) {
      remaining.push(uid);
      continue;
    }

    const index = combat.drawPile.findIndex((card) => card.uid === uid);
    if (index < 0) continue;

    const [card] = combat.drawPile.splice(index, 1);
    combat.hand.push(card);
    recordHandArrival(state,card.uid);
    drawn += 1;
  }

  run.guaranteedNextHand = remaining;
  if (drawn > 0) {
    combat.log.push(`奖励牌固定进入开局手牌 ${drawn} 张。`);
  }

  return drawn;
}

function enemyTurn(state) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat) return state;

  combat.log.push("敌人行动。");

  // V3.0: apply True Martial formation effects
  applyTrueMartialFormation(state);

  for (const enemy of combat.enemies) {
    if (enemy.hp > 0) {
      tickDamageStatus(state, enemy, "bleed");
      if (enemy.hp > 0) {
        tickDamageStatus(state, enemy, "burn");
      }
    }
  }
  finishCombatIfWon(state);
  if (state.phase !== "combat") return state;

  for (const enemy of combat.enemies) {
    if (enemy.hp <= 0) continue;
    resolveEnemyIntent(state, enemy);
    if (state.phase !== "combat") return state;
  }

  for (const enemy of combat.enemies) {
    if (enemy.hp > 0) {
      tickDamageStatus(state, enemy, "poison");
    }
  }

  // R6: cursedMirror curse at end of turn
  if(usesC8Rules(run)&&['regular','hard'].includes(run.difficulty)&&tuningForRun(run).cleanseInterval&&combat.turn%tuningForRun(run).cleanseInterval===0){
    for(const enemy of combat.enemies.filter(e=>e.hp>0))for(const id of ['bleed','poison'])reduceStatus(enemy,id,Math.ceil(statusStacks(enemy,id)/2));
    combat.log.push('净化波次：敌方行动与毒伤结算完毕，存活敌人的流血、毒瘴层数减半。');
  }

  // R6: cursedMirror curse at end of turn
  if (run.relics.includes("cursedMirror")) {
    addStatus(run, "curse", 2);
    combat.log.push("咒镜反噬，获得 2 层诅咒。");
  }

  // V3.1: inverseScaleArmor — lose HP if block remains at turn end
  if (run.relics.includes("inverseScaleArmor") && (combat.block ?? 0) > 0) {
    run.hp = Math.max(1, run.hp - 3);
    combat.log.push("逆鳞甲反噬，回合结束仍有格挡，失去 3 点生命。");
  }

  decayRoundStatuses(state);
  finishCombatIfWon(state);
  if (state.phase !== "combat") return state;

  for (const enemy of combat.enemies) {
    if (enemy.hp > 0) {
      enemy.intent = rollEnemyIntent(run, enemy.enemyId, enemy);
    }
  }

  if(usesC9P1Rules(run))setC9EncounterIntents(run,combat.enemies,combat.turn+1);

  combat.turn += 1;
  startPlayerTurn(state);
}

function decayRoundStatuses(state) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat) return;

  const player = playerAsFighter(run);
  let changed = decayFighterStatuses(player);
  for (const enemy of combat.enemies) {
    if (enemy.hp > 0) {
      changed = decayFighterStatuses(enemy) || changed;
    }
  }
  if (changed) {
    combat.log.push("临时状态随回合流逝减少。");
  }
}

function decayFighterStatuses(fighter) {
  const before = totalStatusStacks(fighter);
  for (const statusId of ROUND_DECAY_CONSUMABLE_DEBUFFS) {
    reduceNaturalConsumableDebuff(fighter, statusId, 1);
  }
  for (const statusId of ROUND_DECAY_STATUSES) {
    reduceNaturalStatus(fighter, statusId, 1);
  }
  return totalStatusStacks(fighter) !== before;
}

function totalStatusStacks(fighter) {
  return fighter.statuses.reduce((sum, status) => sum + Math.max(0, status.stacks), 0);
}

function resolveEnemyIntent(state, enemy) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat) return;

  const intent = enemy.intent;

  // v0.7.6: controlResist-based anti-control instead of clearMind
  let wasControlled = false;

  if (statusStacks(enemy, "stun") > 0) {
    skipEnemyByStun(combat, enemy);
    gainControlResist(enemy);
    noteControlSkipAndMaybeBreak(state, enemy);
    wasControlled = true;
    return;
  }

  if (statusStacks(enemy, "chaos") > 0) {
    if (intent.type === "attack") {
      if (tryChaosAttack(state, enemy, enemyRawAttackDamage(run, enemy, intent))) {
        gainControlResist(enemy);
        if(tuningForRun(run).friendlyFireCountsForBreak)noteControlSkipAndMaybeBreak(state,enemy);else resetControlSkipStreak(enemy,run);
        wasControlled = true;
        return;
      }
    }

    skipEnemyByChaos(combat, enemy);
    gainControlResist(enemy);
    noteControlSkipAndMaybeBreak(state, enemy);
    wasControlled = true;
    return;
  }

  if (statusStacks(enemy, "bind") > 0) {
    if (intent.type === "attack" || intent.type === "status") {
      skipEnemyByBind(combat, enemy);
      gainControlResist(enemy);
      noteControlSkipAndMaybeBreak(state, enemy);
      wasControlled = true;
      return;
    }

    if (intent.type === "block") {
      // Blocking while still bound is not a return to an uncontrolled action.
      // Preserve the streak without charging another skip for an action taken.
      if (!usesC8P4Rules(run)) resetControlSkipStreak(enemy,run);
      const blockValue = enemyBlockValue(run,(intent.value ?? 0) + enemyIntentBonus(run));
      enemy.block += blockValue;
      reduceStatus(enemy, "bind", 1);
      combat.log.push(`${enemy.name} 被禁锢压住攻势，但仍获得 ${blockValue} 点格挡。`);
      return;
    }
  }

  // Normal action: reduce controlResist by 1
  if (!wasControlled && statusStacks(enemy, "controlResist") > 0) {
    reduceStatus(enemy, "controlResist", 1);
    combat.log.push(`${enemy.name} 定力松动。`);
  }

  resetControlSkipStreak(enemy,run);

  if (intent.type === "attack") {
    combat.log.push(`${enemy.name} 攻击。`);
    const dmg = enemyRawAttackDamage(run, enemy, intent);
    const blockBefore=combat.block;
    applyIncomingDamage(state, dmg);
    if(usesC8P2Rules(run)&&state.phase==='combat'){
      applyReactiveSpikes(state,enemy,Math.max(0,blockBefore-combat.block));
      if(state.phase!=='combat'||enemy.hp<=0)return;
    }
    if (state.phase === "combat" && intent.followup && usesC6Regular(run)) {
      const followup = intent.followup;
      if (followup.type === "block") {
        const amount = enemyBlockValue(run, followup.value + enemyIntentBonus(run));
        enemy.block += amount;
        combat.log.push(`${enemy.name} 连招护身，获得 ${amount} 点格挡。`);
      } else if (followup.type === "status") {
        const amount = enemyStatusValue(run, followup.stacks);
        addStatus(playerAsFighter(run), followup.status, amount);
        combat.log.push(`${enemy.name} 连招施加 ${statusLabel(followup.status)} ${amount}。`);
      }
    }
    recoverControlAfterAction(state,enemy);
    return;
  }

  if (intent.type === "block") {
    const blockValue = enemyBlockValue(run,(intent.value ?? 0) + enemyIntentBonus(run));
    enemy.block += blockValue;
    combat.log.push(`${enemy.name} 获得 ${blockValue} 点格挡。`);
    recoverControlAfterAction(state,enemy);
    return;
  }

  if (intent.type === "status" && intent.status) {
    const amount=enemyStatusValue(run,intent.stacks??0);
    addStatus(playerAsFighter(run), intent.status, amount);
    combat.log.push(`${enemy.name} 施加 ${statusLabel(intent.status)} ${amount}。`);
    recoverControlAfterAction(state,enemy);
  }
}

function recoverControlAfterAction(state,enemy) {
  if(usesC9P4Rules(state.run)&&enemy?.intent?.type==='block')return;
  if (!isRebalancedRules(state.run)||!enemy.controlBreak?.active) return;
  enemy.controlBreak.remainingActions=Math.max(0,(enemy.controlBreak.remainingActions??2)-1);
  if(enemy.controlBreak.remainingActions===0) {enemy.controlBreak.active=false;state.run.combat?.log.push(`${enemy.name} 破控恢复结束，可再次施加控制。`);}
}

function noteControlSkipAndMaybeBreak(state, enemy) {
  const run = state.run;
  if (!controlBreakEnabled(run) || !enemy || enemy.hp <= 0) return;
  enemy.controlSkipStreak = (enemy.controlSkipStreak ?? 0) + 1;
  if (enemy.controlSkipStreak >= controlSkipBreakLimit(run, enemy)) {
    forceControlBreak(state, enemy, "consecutive-skip");
  }
}

function resetControlSkipStreak(enemy,run) {
  // A preparation turn must not reset an attack-control chain.
  if(usesC9P4Rules(run)&&enemy?.intent?.type==='block')return;
  if (!enemy) return;
  enemy.controlSkipStreak = 0;
}

function controlSkipBreakLimit(run, enemy) {
  const type = enemyTypeForControlBreak(run, enemy);
  const configured=tuningForRun(run).controlSkipLimits?.[type];if(configured)return configured;
  if (type === "boss") return 3;
  if (type === "elite") return 5;
  return 6;
}

export function controlBreakWindowInfo(run,enemy) {
  if(!controlBreakEnabled(run)||!tuningForRun(run).controlSkipLimits||!enemy||enemy.hp<=0)return null;
  const limit=controlSkipBreakLimit(run,enemy),used=enemy.controlSkipStreak??0;
  return {limit,used,remaining:Math.max(0,limit-used),recoveryActions:tuningForRun(run).controlRecoveryActions,boundBlockPreservesStreak:usesC8P4Rules(run),...(usesC8P10Rules(run)&&!run.trueMartial?{rank:enemyTypeForControlBreak(run,enemy)}:{})};
}

function enemyTypeForControlBreak(run, enemy) {
  if(usesC8P10Rules(run)&&!run.trueMartial){const rank=ordinaryEnemyControlRank(enemy);if(rank)return rank;}
  // Preserve historical replay rules and the independent True Martial balance.
  const id = enemy?.enemyId || enemy?.id;
  if(!run?.trueMartial&&isBossFloor(run))return "boss";
  if (["deathSentry", "mindEater", "doomPriest", "trueDemon", "voidSovereign"].includes(id)) return "boss";
  if ((run?.floor ?? 0) % 5 === 0) return "boss";
  if ((enemy?.maxHp ?? 0) >= 80) return "elite";
  return "normal";
}

function tryChaosAttack(state, enemy, rawDamage) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat || statusStacks(enemy, "chaos") <= 0) return false;

  const targets = combat.enemies.filter((item) => item.uid !== enemy.uid && item.hp > 0);
  if (targets.length === 0) return false;

  const target = choice(run, targets);
  const reduced = reduceConsumableDebuff(enemy, "chaos", 1);

  const impact = impactBefore(state, target);
  let damage = rawDamage + statusStacks(target, "curse");
  if (statusStacks(target, "brittle") > 0) {
    const before = damage;
    damage = Math.ceil(damage * 1.5);
    combat.log.push(`${target.name} 脆化承伤，伤害 ${before} -> ${damage}。`);
  }
  const blocked = Math.min(target.block, damage);
  target.block -= blocked;
  damage -= blocked;
  target.hp = Math.max(0, target.hp - damage);
  recordImpact(state, target, impact, {damageKind:"physical", sourceCardId:null, reason:"chaosAttack"});

  combat.log.push(`${enemy.name} 受离间影响，转而攻击 ${target.name}，造成 ${damage} 点伤害${reduced ? "。" : "，凝滞保留了离间。"}`);
  if (target.hp <= 0) {
    combat.log.push(`${target.name} 被同伴击败。`);
  }
  finishCombatIfWon(state);
  return true;
}

function skipEnemyByChaos(combat, enemy) {
  const reduced = reduceConsumableDebuff(enemy, "chaos", 1);
  combat.log.push(`${enemy.name} 受到离间影响，空过了这一回合${reduced ? "。" : "，凝滞保留了离间。"}`);
}

function skipEnemyByStun(combat, enemy) {
  reduceStatus(enemy, "stun", 1);
  combat.log.push(`${enemy.name} 被眩晕压制，空过了这一回合。`);
}

function skipEnemyByBind(combat, enemy) {
  reduceStatus(enemy, "bind", 1);
  combat.log.push(`${enemy.name} 被禁锢封住攻击和术法，空过了这一回合。`);
}

function bossForFloor(run) {
  if (heavenlyEncounterFloor(run) !== run.floor) return null;
  const floor = run.floor;
  if (run.trueMartial) {
    if (floor >= difficultyForRun(run).maxFloor) return "voidSovereign";
    if (floor === 5) return "deathSentry";
    if (floor === 10) return "mindEater";
    if (floor === 15) return "doomPriest";
    if (floor === 20) return "trueDemon";
    return null;
  }
  if (floor >= difficultyForRun(run).maxFloor) return "blackMountain";
  if (floor === 3) return "yaoJiang";
  if (floor === 6) return "shanJun";
  if (floor === 9) return "guiJiang";
  if (floor === 12) return "panGuan";
  if (floor === 15) return "moZun";
  return null;
}

function applySpikesReflect(state) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat) return;
  if(usesC8P2Rules(run))return;
  const spikes = statusStacks(playerAsFighter(run), "spikes");
  if (spikes <= 0) return;
  const block = combat.block ?? 0;
  const turtleMult = hasTrueMartialRelic(run, "turtleShell") ? 1.25 : 1;
  const damage = Math.floor(Math.min(block, spikes * 3) * turtleMult);
  if (damage <= 0) return;
  const alive = combat.enemies.filter(e => e.hp > 0);
  if (alive.length === 0) return;
  const target = alive[Math.abs((run.seed * 92821 + combat.turn * 68917) % alive.length)];
  const impact = impactBefore(state, target);
  const blocked = Math.min(target.block, damage);
  target.block -= blocked;
  target.hp = Math.max(0, target.hp - (damage - blocked));
  recordImpact(state, target, impact, {damageKind:"reflect", mode:"trigger", sourceCardId:null, reason:"spikes"});
  combat.log.push(`荆棘反震！${target.name} 受到 ${damage - blocked} 点反射伤害。`);
  if(usesC8P1Rules(run)&&run.trueMartial){reduceStatus(playerAsFighter(run),'spikes',1);combat.log.push('自动反震消耗 1 层荆棘。');}
  if (target.hp <= 0) onEnemyKilled(state, target);
  finishCombatIfWon(state);
}

function applyReactiveSpikes(state,target,spentBlock){
  const run=state.run,combat=run?.combat,spikes=statusStacks(playerAsFighter(run),'spikes');
  if(!combat||run.hp<=0||target.hp<=0||spentBlock<=0||spikes<=0)return;
  const damage=Math.floor(Math.min(spentBlock*C8P2_SPIKE_RETURN_RATIO,spikes*3)*(hasTrueMartialRelic(run,'turtleShell')?1.25:1));
  if(damage<=0)return;
  const impact=impactBefore(state,target),blocked=Math.min(target.block,damage);target.block-=blocked;target.hp=Math.max(0,target.hp-(damage-blocked));
  reduceStatus(playerAsFighter(run),'spikes',1);
  grantPaidSpikeGuard(state,spentBlock);
  recordImpact(state,target,impact,{damageKind:'reflect',mode:'trigger',sourceCardId:null,reason:'spikes'});
  combat.log.push(`荆棘反击：本次消耗 ${spentBlock} 点格挡，向 ${target.name} 反击 ${damage} 点伤害；消耗1层荆棘。`);
  if(target.hp<=0)onEnemyKilled(state,target);
  finishCombatIfWon(state);
}

function createEnemiesForFloor(run) {
  const bossId = bossForFloor(run);
  if (bossId) {
    if(usesC9P3Rules(run)&&run.floor>10){
      const guardId=run.floor===15?'mindEater':run.floor===20?'doomPriest':'trueDemon';
      return configureC9EarlyBoss(run,[makeEnemy(run,bossId),makeEnemy(run,guardId)]);
    }
    if(usesC9P2Rules(run)&&run.floor<=10){
      const guardId=run.floor===5?'lavaWorm':'thunderDragon';
      return configureC9EarlyBoss(run,[makeEnemy(run,bossId),makeEnemy(run,guardId)]);
    }
    if (usesC6Regular(run)) {
      const count = REGULAR_BOSS_ESCORT_COUNTS[Math.min(5, Math.floor(run.floor / 3) - 1)];
      const escorts = ["ironCorpse", "waterGhost", "foxYao", "shanxiao"];
      return [makeEnemy(run, bossId), ...escorts.slice(0, count).map(id => makeEnemy(run, id))];
    }
    return configureC9P3Attacks(run,[makeEnemy(run, bossId)]);
  }

  if(usesC9P1Rules(run))return configureC9Encounter(run,c9EnemyIds(run).map(id=>makeEnemy(run,id)));

  // True martial uses independent enemy pool
  if (run.trueMartial) {
    const floor = run.floor;
    let pool;
    if (floor <= 5) {
      pool = ["bloodShade", "thunderWisp"];
    } else if (floor <= 10) {
      pool = ["bloodShade", "thunderWisp", "deathSentry", "lavaWorm", "venomSerpent"];
    } else if (floor <= 15) {
      pool = ["deathSentry", "lavaWorm", "venomSerpent", "mindEater", "bloodGolem", "thunderDragon"];
    } else if (floor <= 20) {
      pool = ["mindEater", "bloodGolem", "thunderDragon", "doomPriest", "asuraShade"];
    } else {
      pool = ["doomPriest", "asuraShade", "trueDemon"];
    }

    const isSide = run.currentNode?.type === "side";
    const tier = run.currentNode?.tier ?? Math.min(5, Math.ceil(floor / TRUE_MARTIAL_TIER_SIZE));
    const count = isSide
      ? randomInt(run, tier >= 2 ? 2 : 1, tier >= 4 ? 4 : 3)
      : floor >= 20
        ? randomInt(run, 3, 4)
        : floor >= 16
          ? randomInt(run, 2, 3)
          : floor >= 10
            ? randomInt(run, 2, 3) // TM-T2A6-P1: 10-15 2-3 enemies
            : floor >= 6
              ? 2 // TM-T2A6-P1: 6-9 fixed 2 enemies
              : randomInt(run, 1, 2);
    const result = [];
    for (let index = 0; index < count; index += 1) {
      result.push(makeEnemy(run, choice(run, pool)));
    }
    return result;
  }

  const pool = ["littleYao", "shanxiao", "foxYao", "waterGhost", "ironCorpse"];
  const tier = run.currentNode?.tier ?? Math.min(3, Math.ceil(run.floor / TIER_SIZE));
  const isSide = run.currentNode?.type === "side";
  const count = isSide
    ? randomInt(run, tier >= 2 ? 2 : 1, tier >= 3 ? 3 : 2)
    : run.floor >= 14
      ? randomInt(run, 3, 4)
      : run.floor >= 7
        ? randomInt(run, 2, 3)
        : randomInt(run, 1, 2);
  const result = [];

  for (let index = 0; index < count; index += 1) {
    result.push(makeEnemy(run, choice(run, pool)));
  }

  return result;
}

function makeEnemy(run, enemyId) {
  const tune = tuningForRun(run);
  const tmMult = run.trueMartial ? tune.enemyHpMult : tune.enemyHpMult;
  const definition = enemies[enemyId] || trueMartialEnemies[enemyId];
  if (!definition) {
    // Fallback to basic enemy
    const fallback = enemies["littleYao"];
    return {
      uid: nextEnemyUid(run),
      enemyId: "littleYao",
      name: fallback.name,
      hp: fallback.maxHp,
      maxHp: fallback.maxHp,
      block: 0,
      statuses: [],
      intent: rollEnemyIntent(run, "littleYao"),
    };
  }
  const isSide = run.currentNode?.type === "side";
  const isTrueMartial = run.trueMartial;
  const tierSize = isTrueMartial ? TRUE_MARTIAL_TIER_SIZE : TIER_SIZE;
  const tier = run.currentNode?.tier ?? Math.min(isTrueMartial ? 5 : 3, Math.ceil(run.floor / tierSize));
  const floorBonus = (enemyId === "blackMountain" || enemyId === "voidSovereign") ? 0 : Math.max(0, run.floor - 1) * (isSide ? 5 : 4);
  const sideMultiplier = isSide ? 0.95 + tier * 0.12 : 1;
  const maxHp = Math.max(12, Math.round((definition.maxHp + floorBonus) * sideMultiplier * enemyHpMultiplier(run, enemyId) * tmMult));

  return {
    uid: nextEnemyUid(run),
    enemyId,
    name: definition.name,
    hp: maxHp,
    maxHp,
    block: isSide && tier >= 2 ? tier * 3 : 0,
    statuses: [],
    intent: rollEnemyIntent(run, enemyId),
  };
}

function enemyHpMultiplier(run, enemyId) {
  if(usesC7Rhythm(run))return rhythmPressureAtFloor(run.floor,'hp',run.rulesVersion)*(run.floor===25&&enemyId===bossForFloor(run)?tuningForRun(run).finalBossHpMult:1);
  if (isRebalancedRules(run)) {
    const tune=tuningForRun(run);
    if(tune.hpMultiplierByFiveFloors) {
      const floor=Math.max(1,run.floor),stage=Math.min(4,Math.floor((floor-1)/5));
      const factor=tune.hpMultiplierByFiveFloors[stage]+((floor-1)%5)*tune.hpStepWithinStage;
      return factor*(floor===difficultyForRun(run).maxFloor?tune.finalBossHpMult:1);
    }
    const finalBoss = run.floor === difficultyForRun(run).maxFloor && (!usesC6Regular(run) || enemyId === bossForFloor(run));
    return (1+Math.max(0,run.floor-1)*tune.hpGrowthPerFloor)*(finalBoss?(tune.ordinaryFinalBossHpMult??1):1);
  }
  if (run.floor < 8 && !run.trueMartial) return 1;
  if (run.trueMartial && run.floor < 6) return 1;

  const tune = tuningForRun(run);
  const pressure = runPowerPressure(run);

  // TM-T2A6-P1: trueMartial early-mid HP scaling from floor 6
  if (run.trueMartial && run.floor <= 14) {
    const tmFloor = run.floor - 6;
    return (1 + Math.min(0.85, 0.08 + tmFloor * 0.015 + pressure * 0.035)) * tune.lateEnemyPressure;
  }

  const lateFloor = Math.max(0, run.floor - 8);
  return (1 + Math.min(0.85, lateFloor * 0.025 + pressure * 0.035)) * tune.lateEnemyPressure;
}

export function previewEnemyIntent(run, enemy) {
  const intent = enemy?.intent;
  if (!run || !enemy || !intent) return null;

  if (intent.type === "attack") {
    const base = intent.value ?? 0;
    const originalBonus = enemyAttackBonus(run, enemy, { preview: true });
    const bonus = enemyAttackBeforeWeakness(run,enemy,base,originalBonus)-base;
    const poisonWeakness = poisonAttackReduction(enemy,run);
    const curse = statusStacks(playerAsFighter(run), "curse");
    const precedingCurse = previewPrecedingCurse(run, enemy);
    const rawDamage = Math.max(0, base + bonus - poisonWeakness);
    return {
      type: "attack",
      base,
      bonus,
      poisonWeakness,
      curse,
      rawDamage,
      ...(usesC8P2Rules(run)?{pressure:ordinaryBossPressure(run)}:{}),
      expectedDamage: rawDamage + curse + precedingCurse + ordinaryBossPressure(run),
      precedingCurse,
      followup: previewEnemyFollowup(run, enemy),
    };
  }

  if (intent.type === "block") {
    const base = intent.value ?? 0;
    const bonus = enemyIntentBonus(run);
    return {
      type: "block",
      base,
      bonus,
      value: enemyBlockValue(run,base + bonus),
    };
  }

  return {
    type: intent.type,
    stacks: intent.stacks==null?0:enemyStatusValue(run,intent.stacks),
  };
}

export function previewEnemyFollowup(run, enemy) {
  const f = usesC6Regular(run) ? enemy?.intent?.followup : null;
  if (!f) return null;
  return f.type === "block"
    ? { type: "block", value: enemyBlockValue(run, f.value + enemyIntentBonus(run)) }
    : { type: "status", status: f.status, stacks: enemyStatusValue(run, f.stacks) };
}

function previewPrecedingCurse(run, enemy) {
  let amount = 0;
  for (const other of run.combat?.enemies ?? []) {
    if (other.uid === enemy.uid) break;
    if (other.hp <= 0 || ["stun", "chaos", "bind"].some(id => statusStacks(other, id) > 0)) continue;
    const bleed = statusStacks(other, "bleed"), burn = statusStacks(other, "burn");
    const bloodBonus = bleed && (run.mythMastery?.["幽冥"] ?? 0) >= 5 ? 3 : 0;
    const brittle = statusStacks(other, "brittle") > 0;
    const dot = brittle ? Math.ceil((bleed + bloodBonus) * 1.5) + Math.ceil(burn * 1.5) : bleed + bloodBonus + burn;
    if (dot >= other.hp + other.block) continue;
    if (other.intent?.type === "status" && other.intent.status === "curse") {
      amount += enemyStatusValue(run, other.intent.stacks ?? 0);
    }
    const f = previewEnemyFollowup(run, other);
    if (f?.status === "curse") amount += f.stacks;
  }
  return amount;
}

function enemyAttackBeforeWeakness(run,enemy,value,bonus){
  if(usesC9P3Rules(run)&&Number.isFinite(enemy.encounterAttackBase)){
    const base=Math.round(enemy.encounterAttackBase*value/enemy.encounterAttackReference);
    return base+Math.ceil(bonus/enemy.encounterAttackSlots);
  }
  return enemyAttackValue(run,value+bonus);
}

function enemyRawAttackDamage(run, enemy, intent) {
  const iv = intent?.value ?? 0;
  const bonus = enemyAttackBonus(run, enemy);
  const poison = statusStacks(enemy, "poison");
  const red = poisonAttackReductionForStacks(poison);
  const base = Math.max(0, enemyAttackBeforeWeakness(run,enemy,iv,bonus) - red);
  if (enemy.statuses?.some(s => s.id === "chaos" && s._chaosDebuff && s.stacks > 0)) return Math.floor(base * 0.5);
  return base;
}

function poisonAttackReduction(enemy,run) {
  let poison = statusStacks(enemy, "poison");
  const f=run?.combat?.flags?.trueMartialFormation,turn=run?.combat?.turn;
  if(usesC9P1Rules(run)&&f?.stage==='ascend'&&turn%3===0&&!f.triggeredTurns.includes(turn)){
    const strongest=['poison','bleed','thunderMark','burn'].reduce((best,id)=>statusStacks(enemy,id)>statusStacks(enemy,best)?id:best,'poison');
    if(strongest==='poison'&&poison>0)poison-=Math.min(6,Math.max(1,Math.floor(poison*.3)));
  }
  if (poison <= 0) return 0;
  const red = poisonAttackReductionForStacks(poison);
  return red;
}

function projectedTrueMartialFormationAttackBonus(run, enemy) {
  const formation = run?.combat?.flags?.trueMartialFormation;
  if (!run?.trueMartial || !formation || !enemy) return 0;
  if (formation.stage === "break") return trueMartialFormationAttackBonus(run, enemy);
  let projectedPressure = formation.pressure ?? 0;
  const turn = run.combat?.turn ?? 0;
  if (!formation.triggeredTurns?.includes(turn)) {
    if (formation.stage === "trial" && turn >= 3 && projectedPressure < 2) projectedPressure = Math.min(2, projectedPressure + 1);
    else if (formation.stage === "demon") {
      if (turn === 4) projectedPressure = Math.min(5, projectedPressure + 1);
      if (turn === 10) projectedPressure = Math.min(5, projectedPressure + 2);
    } else if (formation.stage === "final") {
      if(usesC9P1Rules(run)&&turn>=5)projectedPressure+=1;
      else if(usesC8Rules(run)&&!usesC9P1Rules(run)&&turn>=8)projectedPressure+=5;
      else if (turn % 3 === 0) projectedPressure = Math.min(6, projectedPressure + 1);
      const sov = run.combat?.enemies?.find(e => e.hp > 0 && e.enemyId === "voidSovereign");
      if (sov) {
        const hpPct = sov.hp / (sov.maxHp || 1);
        if (hpPct <= 0.33) projectedPressure = Math.max(projectedPressure, 4);
        else if (hpPct <= 0.66) projectedPressure = Math.max(projectedPressure, 2);
      }
    }
  }
  return projectedPressure;
}

function enemyAttackBonus(run, enemy, options = {}) {
  const bossBonus = enemy.enemyId === "blackMountain" && enemy.hp <= enemy.maxHp / 2
    ? 2 * (run.combat?.turn ?? 0) : 0;
  const formationBonus = options.preview
    ? projectedTrueMartialFormationAttackBonus(run, enemy)
    : trueMartialFormationAttackBonus(run, enemy);
  const exposedAssault=usesC9P1Rules(run)?Math.max(0,(run.combat?.turn??1)-5)*2:0;
  return bossBonus + formationBonus + (usesC9P3Rules(run)?0:enemyIntentBonus(run)) + exposedAssault;
}

function enemyIntentBonus(run) {
  if(usesC7Rhythm(run))return Math.round(rhythmPressureAtFloor(heavenlyEncounterFloor(run),'bonus'));
  if(isRebalancedRules(run)) {
    const tune=tuningForRun(run);
    return run.trueMartial?tune.tmAttackBonusByFiveFloors[Math.min(4,Math.floor((run.floor-1)/5))]:Math.floor(Math.max(0,run.floor-6)*tune.floorAttackStep);
  }
  // TM-T2A6-P1: trueMartial early intent bonus from floor 6
  if (run.trueMartial) {
    if (run.floor < 6) return 0;
    if (run.floor <= 9) return 1;
  }

  if (run.floor < 10) return 0;

  return Math.min(8, Math.floor(runPowerPressure(run) * 0.35 + Math.max(0, run.floor - 10) * 0.25));
}

function runPowerPressure(run) {
  const deck = run.deck ?? [];
  const advancedCards = deck.reduce((sum, instance) => {
    const card = cards[instance.cardId];
    if (!card) return sum;
    return sum + (card.grade >= 3 ? 1.4 : 0) + (card.cost >= 3 ? 1.2 : 0) + (card.rarity === "legendary" ? 1 : 0);
  }, 0);

  return Math.max(0, advancedCards + Math.max(0, (run.maxEnergy ?? 3) - 3) * 2 + (run.relics?.length ?? 0) * 0.8 - 2);
}

export const bossBlockCadenceApplies = (run, enemy) => usesC8P5Rules(run) && Boolean(run?.trueMartial && enemy && enemy.enemyId === bossForFloor(run));

function rollEnemyIntent(run, enemyId, enemy = null) {
  const definition = enemies[enemyId] || trueMartialEnemies[enemyId];
  if (!definition) return { type: "attack", value: 5, text: "攻击 5" };
  const picked = { ...choice(run, definition.intents) };
  // Resolve the existing preview first; alter only the next displayed intent.
  // A repeated guard opens a basic attack. Curses and burns retain their pressure.
  if (bossBlockCadenceApplies(run, enemy) && enemy.intent?.type === 'block' && picked.type === 'block') {
    const attack = definition.intents.find(intent => intent.type === 'attack');
    if (attack) return { ...attack };
  }
  if (usesC6Regular(run) && picked.type !== "attack") {
    // A defensive or curse stance follows a light attack; its complete sequence is visible.
    const attack = definition.intents.find(intent => intent.type === "attack");
    if (attack) return { ...attack, followup: picked };
  }
  return picked;
}

function nextEnemyUid(run) {
  run.nextUid += 1;
  return `enemy_${run.nextUid}`;
}

// ============ V3.0: True Martial Formation System ============

function hasTrueMartialRelic(run, relicId) {
  return Boolean(run?.trueMartial && run?.relics?.includes(relicId));
}

export function trueMartialFormationStage(run) {
  if (!run?.trueMartial) return null;
  const floor = run.floor ?? 1;
  if (floor <= 5) return "trial";
  if (floor <= 10) return "break";
  if (floor <= 15) return "demon";
  if (floor <= 20) return "ascend";
  return "final";
}

export function initializeTrueMartialFormation(state) {
  const run = state.run;
  if (!run?.trueMartial) return;
  const stage = trueMartialFormationStage(run);
  if (!stage) return;
  const combat = run.combat;
  if (!combat) return;

  const formation = { stage, pressure: 0, anchorUid: null, triggeredTurns: [] };
  let id, name;

  switch (stage) {
    case "trial":
      id = "resonance"; name = "真武共鸣"; break;
    case "break":
      id = "anchor"; name = "阵眼";
      if (combat.enemies.length > 0) {
        formation.anchorUid = combat.enemies[0].uid;
        combat.log.push(`真武阵眼显现：【${combat.enemies[0].name}】成为阵眼。`);
      }
      break;
    case "demon":
      id = "demonize"; name = "魔化倒计时"; break;
    case "ascend":
      id = "counter"; name = "破法轮转"; break;
    case "final":
      id = "voidDomain"; name = "虚渊领域"; break;
  }

  formation.id = id;
  formation.name = name;
  combat.flags.trueMartialFormation = formation;
}

export function trueMartialFormationInfo(run) {
  const combat = run?.combat;
  const formation = combat?.flags?.trueMartialFormation;
  if (!run?.trueMartial || !formation) return null;

  const stageInfo = {
    trial:    { stageLabel: "试锋 1-5层", summary: "敌人会随回合积蓄轻微攻势，拖久会变危险。", tip: "拖久会让敌方攻击提高。" },
    break:    { stageLabel: "破阵 6-10层", summary: "阵眼存活时，其他敌人获得攻防支援。", tip: "优先击破阵眼可削弱联动。" },
    demon:    { stageLabel: "入魔 11-15层", summary: "第4、7、10回合敌方会逐步强化。", tip: "注意第4/7/10回合的强化波次。" },
    ascend:   { stageLabel: "登真 16-20层", summary: "敌方会周期性净化负面状态并加定力。", tip: "中后期敌人会净化部分状态，不要只依赖无限叠层。" },
    final:    { stageLabel: "问武 21-25层", summary: "虚渊领域随回合加压，主宰血量降低后进入危险阶段。", tip: "注意主宰66%和33%的阶段变化。" },
  }[formation.stage] || { stageLabel: "未知", summary: "", tip: "" };
  if(usesC8Rules(run)&&formation.stage==='final'){
    stageInfo.summary='第8回合起，每回合阵势压力增加5，不再封顶；需要在崩解前完成构筑爆发。';
    stageInfo.tip='提前安排输出与防守；单纯叠甲拖延会被不断增强的攻势突破。';
  }

  if(usesC9P1Rules(run)&&formation.stage==='final'){
    stageInfo.summary='第5回合起，每回合阵势压力增加1；主宰转阶段仍会强化。';
    stageInfo.tip='利用轮转空隙完成构筑输出，避免长期消耗。';
  }
  if(usesC9P1Rules(run)&&formation.stage==='ascend'){
    stageInfo.summary='每3回合净化30%的最高负面状态，最多6层，并暴露1回合破绽。';
    stageInfo.tip='净化仍有压力，但叠层不会被整段抹去；抓住破绽爆发。';
  }
  if(usesC9P1Rules(run))stageInfo.summary+=(combat.turn<6?` 强攻倒计时：${6-combat.turn}回合。`:` 敌方强攻中：攻击提高，同时暴露破绽。`);
  if(usesC9P5Rules(run)&&run.floor>=11){
    const cadence=run.floor>=21?'每回合':run.floor>=16?'第1、3、5等奇数回合':'第1、4、7等回合';
    stageInfo.summary+=` 轮值破阵：${cadence}，一名攻击者在你出牌前进入1次行动的破控恢复，并暴露脆化。`;
    stageInfo.tip+=usesC9P6Rules(run)&&run.floor>=16?' 轮值者可用格挡、毒瘴减攻或抢杀应对；协同回合最多两名免控，其他敌人仍可控制。击破不会转移。':' 轮值者可用格挡、毒瘴减攻或抢杀应对；其余敌人仍可控制。击破不会转移。';
    if(usesC9P6Rules(run)&&run.floor>=16){
      const boss=combat.enemies.some(e=>e.bossFormationRole);
      const cadence=boss||run.floor<21?'第3、6、9等回合':'第2、4、6等偶数回合';
      stageInfo.summary+=` 协同破阵：${cadence}，最多两名本轮攻击者同时进入1次行动免控。`;
    }
  }
  const bossGuard=combat.enemies.find(e=>e.bossFormationRole==='guard');
  const coordinatedBoss=usesC9P6Rules(run)&&run.floor>=16&&Boolean(bossGuard);
  if(bossGuard)stageInfo.summary+=coordinatedBoss?' 首领与护卫按三拍循环：首领出手、护卫出手、双方协同。各自单次攻击额度为旧轮值的75%；击破同伴后不补位。':usesC9P4Rules(run)?(bossGuard.hp>0?' 首领奇数回合攻击，护卫偶数回合攻击，另一方整阵。':' 护卫已被击破；偶数回合是首领整阵的空隙。'):(bossGuard.hp>0?' 首领护卫：奇数回合蓄势、偶数回合攻击。':' 护卫已被击破，首领独自进攻。');

  const detailLines = isRebalancedRules(run)?[blockDecayExplanation(run),`心防崩裂后，敌人${usesC9P4Rules(run)?'实际攻击或施法':'正常行动'}${tuningForRun(run).controlRecoveryActions}次即可再次受控。${usesC9P4Rules(run)?'整阵格挡不推进恢复，也不清空连控计数。':''}`]:[];
  const controlLimits=tuningForRun(run).controlSkipLimits;
  if(controlLimits)detailLines.push(`连续受控：首领${controlLimits.boss}次、强敌${controlLimits.elite}次、普通敌人${controlLimits.normal}次后挣脱；离间转攻同伴也计入。恢复期仍可叠毒、雷痕、诅咒。`);
  if (formation.anchorUid) {
    const anchor = combat.enemies.find(e => e.uid === formation.anchorUid);
    if (anchor) detailLines.push(`阵眼：【${anchor.name}】`);
  }
  if (formation.pressure > 0) detailLines.push(`阵势压力：${formation.pressure}`);
  if(bossGuard)detailLines.push(coordinatedBoss?' 三拍合击在出牌前显示：第一拍首领、第二拍护卫、第三拍双方协同免控。提前留牌、积累格挡或击破任一方都能削弱合击；存活者不继承同伴额度。':usesC9P4Rules(run)?'首领在奇数回合攻击、护卫在偶数回合攻击，另一方整阵。每轮仅一方出手；击破同伴不会让存活者补刀或继承攻击额度。':'首领每回合攻击，护卫奇数回合蓄势、偶数回合攻击。先击破护卫可减少合击；敌方本轮意图不会因同伴倒下临时改变。');
  else if(usesC9P1Rules(run)&&combat.enemies.some(e=>e.formationSlot!=null))detailLines.push(usesC9P7Rules(run)&&run.floor>=6&&run.floor<=8?'错峰接阵：第1回合前锋出手，第2回合侧翼出手，第3回合起恢复并攻。可利用两轮意图准备铺毒、格挡或抢杀；已公开的意图不会因同伴倒下而补位。':`轮转敌阵：每回合最多两名敌人攻击，其余蓄势；${usesC9P6Rules(run)?6:11}层起首回合仅前锋攻击。每只敌人的本轮意图已显示。`);
  if(usesC9P3Rules(run))detailLines.push('敌阵合击：各敌人开战时分配固定攻击额度，同伴死亡不转移额度；阵势与第6回合起每回合增加的2点强攻按原攻击席位分摊，不再重复叠乘。强攻仍会暴露破绽，下一回合所受伤害提高50%。当前意图已包含全部攻势。');
  else if(usesC9P1Rules(run))detailLines.push('第6回合起敌方强攻：基础攻击每回合再增加2点，但会暴露破绽，下一回合所受伤害提高50%。倒计时从开战开始，当前意图已包含攻势。');

  let nextTrigger = "";
  switch (formation.stage) {
    case "trial": nextTrigger = "第3回合后逐步增强"; break;
    case "break": nextTrigger = "每3回合给非阵眼敌人格挡"; break;
    case "demon": nextTrigger = "第4/7/10回合触发强化"; break;
    case "ascend": nextTrigger = "每3回合净化部分负面状态"; break;
    case "final": nextTrigger = usesC8Rules(run)?'第8回合起每回合压力+5；主宰66%/33%转阶段':"每3回合加压；主宰66%/33%转阶段"; break;
  }

  if(usesC9P1Rules(run)&&formation.stage==='final')nextTrigger='第5回合起每回合压力+1；主宰66%/33%转阶段';
  if(usesC9P1Rules(run)&&formation.stage==='ascend')nextTrigger='每3回合限量净化并暴露破绽';

  return { id: formation.id, name: formation.name, stage: formation.stage, stageLabel: stageInfo.stageLabel, summary: stageInfo.summary, detailLines, pressure: formation.pressure, anchorName: anchorName(formation, combat), nextTrigger, tip: stageInfo.tip };
}

function anchorName(f, combat) {
  if (!f.anchorUid) return null;
  const e = combat?.enemies?.find(x => x.uid === f.anchorUid);
  return e?.name ?? null;
}

export function trueMartialFormationAttackBonus(run, enemy) {
  const formation = run?.combat?.flags?.trueMartialFormation;
  if (!run?.trueMartial || !formation || !enemy) return 0;
  let bonus = 0;
  if (formation.pressure > 0 && formation.stage !== "break") {
    bonus += formation.pressure;
  }
  if (formation.stage === "break" && formation.anchorUid && enemy.uid !== formation.anchorUid) {
    const anchor = run.combat?.enemies?.find(e => e.uid === formation.anchorUid);
    if (anchor?.hp > 0) {
      bonus += 1; // V3.6: 2→1
    }
  }
  return bonus;
}

function applyTrueMartialFormation(state) {
  const run = state.run;
  if (!run?.trueMartial) return;
  const combat = run.combat;
  const f = combat?.flags?.trueMartialFormation;
  if (!combat || !f) return;

  const turn = combat.turn;
  if (f.triggeredTurns.includes(turn)) return;
  f.triggeredTurns.push(turn);

  if(usesC9P1Rules(run)&&turn>=6){
    for(const enemy of combat.enemies)if(enemy.hp>0)addStatus(enemy,'brittle',2);
    combat.log.push(`敌阵强攻：本轮基础攻击增加${(turn-5)*2}点，暴露破绽；下一回合可趁势爆发。`);
  }

  switch (f.stage) {
    case "trial": {
      if (turn >= 3 && f.pressure < 2) {
        f.pressure = Math.min(2, f.pressure + 1);
        for (const e of combat.enemies) {
          if (e.hp > 0) e.block = (e.block || 0) + 2;
        }
        combat.log.push("真武共鸣涌动，敌方阵势 +1。");
      }
      break;
    }
    case "break": {
      if (f.anchorUid) {
        const anchor = combat.enemies.find(e => e.uid === f.anchorUid);
        if (turn % 3 === 0 && anchor && anchor.hp > 0) {
          for (const e of combat.enemies) {
            if (e.uid !== f.anchorUid && e.hp > 0) e.block = (e.block || 0) + 3; // V3.6: 4→3
          }
          combat.log.push("阵眼牵引，敌方获得护势。");
        }
      }
      break;
    }
    case "demon": {
      if (turn === 4) {
        f.pressure = Math.min(5, f.pressure + 1); // V3.6: 2→1
        combat.log.push("魔气翻涌，敌方攻势增强。");
      }
      if (turn === 7) {
        for (const e of combat.enemies) {
          if (e.hp > 0) addStatus(e, "controlResist", 1);
        }
        combat.log.push("魔心凝定，敌方获得定力。");
      }
      if (turn === 10) {
        f.pressure = Math.min(5, f.pressure + 2); // V3.6: 3→2
        combat.log.push("魔化完成，敌方攻势大幅增强。");
      }
      break;
    }
    case "ascend": {
      if (turn % 3 === 0) {
        for (const e of combat.enemies) {
          if (e.hp <= 0) continue;
          const statusIds = ["poison", "bleed", "thunderMark", "burn"];
          let maxId = statusIds[0], maxVal = 0;
          for (const sid of statusIds) {
            const v = e.statuses?.find(s => s.id === sid)?.stacks ?? 0;
            if (v > maxVal) { maxVal = v; maxId = sid; }
          }
          if (maxVal > 0) {
            const remove = Math.min(usesC9P1Rules(run)?6:Infinity,Math.max(1, Math.floor(maxVal * 0.3)));
            const s = e.statuses.find(s => s.id === maxId);
            if (s) s.stacks = Math.max(0, s.stacks - remove);
          }
          const hasControl = e.statuses?.some(s => (s.id === "chaos" || s.id === "bind" || s.id === "stun") && s.stacks > 0);
          if (hasControl) addStatus(e, "controlResist", 1);
          if(usesC9P1Rules(run))addStatus(e,'brittle',2);
        }
        combat.log.push(usesC9P1Rules(run)?'破法轮转：净化最多6层最高负面状态，敌方暴露破绽。':"破法轮转，敌方化去部分负面状态。");
      }
      break;
    }
    case "final": {
      if(usesC9P1Rules(run)&&turn>=5){
        f.pressure+=1;combat.log.push(`虚渊渐压：第5回合起每回合阵势增加1，当前 ${f.pressure}。`);
      } else if (usesC8Rules(run) && !usesC9P1Rules(run) && turn>=8) {
        f.pressure += 5;
        combat.log.push(`虚渊崩解：第8回合起每回合阵势增加5，当前 ${f.pressure}；不再封顶。`);
      } else if (turn % 3 === 0) {
        f.pressure = Math.min(6, f.pressure + 1);
        combat.log.push("虚渊领域加深，敌方阵势增强。");
      }
      for (const e of combat.enemies) {
        if (e.hp <= 0 || e.enemyId !== "voidSovereign") continue;
        const hpPct = e.hp / (e.maxHp || 1);
        // V3.0.1: use logged flags so phase messages always appear once
        if (hpPct <= 0.33 && !f.phase33Logged) {
          f.phase33Logged = true;
          f.pressure = Math.max(f.pressure, 4);
          combat.log.push("虚渊主宰进入归墟阶段。");
        } else if (hpPct <= 0.66 && !f.phase66Logged) {
          f.phase66Logged = true;
          f.pressure = Math.max(f.pressure, 2);
          combat.log.push("虚渊主宰进入破法阶段。");
        }
      }
      break;
    }
  }
}
