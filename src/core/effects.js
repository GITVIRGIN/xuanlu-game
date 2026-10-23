import {usesC9P8Rules,usesC9P9Rules} from './difficulties.js';
import {poisonGuardPayment} from './poison-guard-payment.js';
import { recordHandArrival } from "./hand-events.js";
import { grantStyleRelicGuard } from "./relic-triggers.js";
import { cardDefinitionForRun } from "./card-definition.js";
import { playerCombatant as playerFighter } from "./player-combatant.js";
import { tribulationThresholdForRun, THUNDER_TRIBULATION_THRESHOLD, THUNDER_TRIBULATION_DAMAGE, CONTROL_BREAK_THRESHOLD, CONTROL_BREAK_MIN_TYPES, CONTROL_BREAK_SINGLE_TYPE_THRESHOLD, BRITTLE_STACKS, BRITTLE_MULTIPLIER, CONTROL_RESIST_MAX, THUNDER_FIRE_MARK_DAMAGE, TRUE_MARTIAL_THUNDER_BONUS } from "./rules.js";
import { cards, relics } from "./data.js";
import { drawCards } from "./card-piles.js";
import { finishCombatIfWon, finishDefeat } from "./combat-settlement.js";
export { finishDefeat } from "./combat-settlement.js";
import { withImpactSource, impactBefore, recordImpact, recordGuardBreak } from "./impact-events.js";
import { onEnemyKilled } from "./combat-events.js";
import { cardMythBoost, consumeMythFirstStrike, mythFirstStrikeDamageBonus, mythStatusDamageBonus } from "./myth.js";
import { addStatus, clearStatus, reduceConsumableDebuff, reduceStatus, statusLabel, statusStacks } from "./status.js";
import { usesC8P8Rules, usesC8P1Rules, usesC8P2Rules, ordinaryBossPressure, tuningForRun, isRebalancedRules, controlBreakEnabled, usesC8Rules } from "./difficulties.js";
import { effectiveMaxEnergy,bleedHitConsumptionForRun,bleedHitSpendsThroughStasisForRun,poisonNaturalConsumptionForRun,venomNaturalFuelForRun } from "./rules.js";

const SPIRIT_BONUS_PER_COST = 4;
const PHYSICAL_INTENT_GAIN = 7;
// Per-card transient ledger, never serialized or shared with another play.
const physicalCardBudgets = new WeakMap();
const CONTROL_STATUS_IDS = new Set(["chaos", "bind", "stun"]);
const CONTROL_RESIST_STATUS = "controlResist";
const CONTROL_BREAK_BLOCKED_STATUSES = ["chaos", "bind", "stun"];
const TRUE_MARTIAL_GU_FORBIDDEN_REPEAT_GUARD_IDS = new Set([
  "guForbiddenArray",
  "guForbiddenDetonation",
  "guForbiddenSovereign",
]);

function applyControlStatus(state, target, statusId, stacks) {
  if (!CONTROL_STATUS_IDS.has(statusId)) return stacks;
  if (!target || target.uid === "player") return stacks;
  if (!target.statuses) target.statuses = [];

  // The control starter relic needs an active defensive payoff, including its
  // resistance windows. A target can grant this only once per player turn.
  if (usesC8Rules(state.run) && state.run.trueMartial && state.run.relics.includes('chaosTreasure') && stacks>0) {
    const combat=state.run.combat,used=combat.flags.controlRelicGuard??={turn:combat.turn,targets:[]};
    if(used.turn!==combat.turn){used.turn=combat.turn;used.targets=[];}
    if(used.targets.length===0){
      used.targets.push(target.uid);combat.block+=8;
      combatLog(state,`混沌灵宝护持：对 ${target.name} 施控，获得 8 点格挡（本回合已触发）。`);
    }
  }

  if (isControlBreakLocked(state, target)) {
    noteControlBreakBlocked(target, statusId, stacks, state.run?.combat?.turn ?? 0);
    combatLog(state, isRebalancedRules(state.run)?`${target.name} 正在破控恢复，暂时抵消${statusLabel(statusId)} ${stacks}。`:`${target.name} control break blocks ${statusLabel(statusId)} ${stacks}.`);
    return 0;
  }

  const resist = statusStacks(target, CONTROL_RESIST_STATUS);
  if (resist <= 0) return stacks;

  const reduced = Math.min(resist, stacks);
  if (reduced > 0) {
    reduceStatus(target, CONTROL_RESIST_STATUS, reduced);
    if (reduced >= stacks) {
      combatLog(state, `${target.name} 凭定力抵消了控制。`);
    } else {
      combatLog(state, `${target.name} 凭定力抵消 ${reduced} 层控制。`);
    }
  }
  return Math.max(0, stacks - reduced);
}

// Track control stacks applied per target within a single card effect batch
const _cardControlTracker = new WeakMap();
export function beginCardControlBatch(state) {
  _cardControlTracker.set(state, new Map());
}
export function endCardControlBatch(state) {
  const map = _cardControlTracker.get(state);
  if (!map) return;
  _cardControlTracker.delete(state);
  for (const [target, stacks] of map) {
    if (stacks > 0) {
      gainControlResist(target, Math.min(CONTROL_RESIST_MAX, stacks));
    }
  }
}
export function trackControlApplied(state, target, stacks) {
  const map = _cardControlTracker.get(state);
  if (!map || !target || target.uid === "player") return;
  const prev = map.get(target) || 0;
  map.set(target, prev + stacks);
}

export function gainControlResist(fighter, amount = 1) {
  if (!fighter || fighter.uid === "player" || fighter.hp <= 0) return;
  if (!fighter.statuses) fighter.statuses = [];
  addStatus(fighter, CONTROL_RESIST_STATUS, amount);
}

export function grantClearMind(fighter) {
  if (!fighter || fighter.uid === "player" || fighter.hp <= 0) return;
  if (!fighter.statuses) fighter.statuses = [];
  addStatus(fighter, "clearMind", 1);
}

export function consumeAndCheckClearMind(state, enemy) {
  if (!enemy || enemy.uid === "player" || enemy.hp <= 0) return false;
  if (!enemy.statuses) return false;
  const cm = enemy.statuses.find(s => s.id === "clearMind");
  if (!cm || cm.stacks <= 0) return false;
  reduceStatus(enemy, "clearMind", 1);
  combatLog(state, `${enemy.name} 凭醒神挣脱控制，强行行动。`);
  return true;
}

function combatLog(state, text) {
  state.run?.combat?.log.push(text);
}

function hasTrueMartialRelic(run, relicId) {
  return Boolean(run?.trueMartial && run?.relics?.includes(relicId));
}

export function applyEffect(state, effect, targetUid) {
  return withImpactSource(state, effect, () => applyEffectResolved(state, effect, targetUid));
}

function applyEffectResolved(state, effect, targetUid) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat) return state;

  if (effect.type === "draw") {
    const drawn = drawCards(state, effect.value ?? 0);
    combatLog(state, `抽 ${drawn} 张牌。`);
    return finishCombatIfWon(state);
  }

  if (effect.type === "gainEnergy") {
    const before = run.energy;
    // Opening relics may already grant energy above the ordinary refill cap.
    // A gain effect must not erase that existing bonus.
    run.energy = Math.max(before, Math.min(effectiveMaxEnergy(run), before + (effect.value ?? 0)));
    combatLog(state, `获得 ${run.energy - before} 点能量。`);
    return finishCombatIfWon(state);
  }

  if (effect.type === "recoverDiscard") {
    startDiscardPick(state, effect.value ?? 1, effect.sourceUid, effect);
    return finishCombatIfWon(state);
  }

  const targets = resolveTargets(run, effect.target, targetUid);

  if(effect.type==='intentCleave'){
    const sweeping=statusStacks(run,'battleIntent')>=effect.spend;
    if(sweeping){reduceStatus(run,'battleIntent',effect.spend);const budget=physicalCardBudgets.get(state);if(usesC9P9Rules(run)&&budget)budget.paid+=effect.spend;combatLog(state,`重斩消耗 ${effect.spend} 层战意，横扫敌阵。`);}
    for(const target of sweeping?combat.enemies.filter(x=>x.hp>0):targets)applyCardDamage(state,target,boostedValue(effect),effect.cardCost??2,'physical');
    return finishCombatIfWon(state);
  }

  if (effect.type === "bloodHarvest") {
    const target=targets[0], used=(combat.flags.bloodHarvestTargets ??= []);
    if(target && !used.includes(target.uid) && statusStacks(target,"bleed") >= effect.stacks){
      reduceStatus(target,"bleed",effect.stacks); used.push(target.uid);
      const amount=Math.min(effect.value,run.maxHp-run.hp); run.hp+=amount;
      grantStyleRelicGuard(state,'asuraHeart','修罗汲血护身');
      combatLog(state,`血牙汲取 ${effect.stacks} 层流血，回复 ${amount} 生命；本回合已汲取此目标。`);
    } else combatLog(state,"血牙未汲取：目标流血不足，或本回合已被汲取。");
    return finishCombatIfWon(state);
  }

  if (effect.type === "bleedSiphon") {
    applyBleedSiphon(state, targets, effect);
    return finishCombatIfWon(state);
  }

  if (effect.type === "shellReflect") {
    applyShellReflect(state, targets, effect);
    return finishCombatIfWon(state);
  }

  if (effect.type === "spikeBurst") {
    applySpikeBurst(state, targets);
    return finishCombatIfWon(state);
  }

  if (effect.type === "poisonBurst") {
    if (!consumeTrueMartialPoisonBurstResolve(state, effect, targets)) {
      combatLog(state, "trueMartial poisonBurst already resolved for this source this turn.");
      return finishCombatIfWon(state);
    }
    applyPoisonBurst(state, targets, effect);
    for (const target of targets) {
      if (target.hp <= 0) continue;
      if (effect.cardStyle !== "spell") triggerThunderTribulations(state, target, effect);
      triggerControlBreak(state, target);
    }
    return finishCombatIfWon(state);
  }

  for (const target of targets) {
    if (effect.type === "damage") {
      if (effect.tmExecute) {
        const mult = target.hp <= target.maxHp * 0.5 ? 2 : 1;
        applyCardDamage(state, target, (effect.value ?? 8) * mult + (usesC8P2Rules(run)?(effect.cardMythBonus??0):0), effect.cardCost ?? 1, effect.cardStyle);
      } else {
        const controlled=CONTROL_BREAK_BLOCKED_STATUSES.some(id=>statusStacks(target,id)>0);
        const bonus=controlled?(effect.controlledBonus??0):Math.max(statusStacks(target,"brittle")>0?(effect.brittleBonus??0):0,isControlBreakLocked(state,target)?(effect.breakRecoveryBonus??0):0);
        if(bonus>0)combatLog(state,controlled?`${effect.controlBonusLabel??"控势咒杀"}，追击受控目标额外 ${bonus} 点伤害。`:`${effect.controlBonusLabel??"控势咒杀"}，追击${isControlBreakLocked(state,target)?"破控恢复":"脆化"}目标额外 ${bonus} 点伤害。`);
        applyCardDamage(state, target, boostedValue(effect)+bonus, effect.cardCost ?? 1, effect.cardStyle);
      }
    }

    if (effect.type === "execute") {
      applyExecute(state, target, effect);
    }

    if (effect.type === "block") {
      if(effect.poisonGuard){
        const payment=poisonGuardPayment(combat.enemies.map(e=>({uid:e.uid,hp:e.hp,poison:statusStacks(e,'poison')})),effect.poisonGuard,targetUid);
        if(!payment.funded){
          combatLog(state,'毒瘴不足，本次不换取格挡。');
          if(effect.fallbackPoison>0)applyEffect(state,{...effect,type:'status',target:'enemy',status:'poison',stacks:effect.fallbackPoison,value:undefined,poisonGuard:undefined,fallbackPoison:undefined},targetUid);
          continue;
        }
        for(const p of payment.payments){const e=combat.enemies.find(e=>e.uid===p.uid);reduceStatus(e,'poison',p.spent);combatLog(state,`以毒换盾：消耗${e.name} ${p.spent} 层毒瘴。`);}
      }
      if(effect.requiresPoisonedEnemy&&!combat.enemies.some(e=>e.hp>0&&statusStacks(e,'poison')>0)){combatLog(state,'敌阵尚无毒瘴，软骨烟本次不提供格挡。');continue;}
      if(effect.poisonGuardConsumeRatio>0)for(const enemy of combat.enemies.filter(e=>e.hp>0&&statusStacks(e,'poison')>0)){const spent=Math.ceil(statusStacks(enemy,'poison')*effect.poisonGuardConsumeRatio);reduceStatus(enemy,'poison',spent);combatLog(state,`软骨烟护身，消耗${enemy.name} ${spent} 层毒瘴。`);}
      let amount = boostedValue(effect);
      // V3.1: inverseScaleArmor — first block each turn boosted 50%
      if (target.uid === "player" && run.relics.includes("inverseScaleArmor") && combat.flags.inverseScaleArmorTurn !== combat.turn) {
        const bonus = Math.ceil(amount * 0.5);
        amount += bonus;
        combat.flags.inverseScaleArmorTurn = combat.turn;
        combatLog(state, `逆鳞甲护体，本回合首次格挡额外 +${bonus}。`);
      }
      target.block += amount;
      combatLog(state, `获得 ${amount} 点格挡。`);
    }

    if (effect.type === "doubleBlock") {
      if (run.combat) {
        const before = run.combat.block;
        run.combat.block *= 2;
        combatLog(state, `格挡翻倍：${before} → ${run.combat.block}。`);
      }
    }

    if (effect.type === "heal") {
      const amount = boostedValue(effect);
      target.hp = Math.min(target.maxHp, target.hp + amount);
      combatLog(state, `回复 ${amount} 点生命。`);
    }

    if (effect.type === "loseHp") {
      target.hp = Math.max(0, target.hp - (effect.value ?? 0));
      combatLog(state, `失去 ${effect.value} 点生命。`);
      if (target.uid === "player" && target.hp <= 0) {
        finishDefeat(state, "血誓反噬，残箓染赤。");
        return state;
      }
    }

    if (effect.type === "status" && effect.status) {
      let stacks = boostedStacks(effect);
      // V3.1: infernoLotus — burn applied to enemies boosted 50%
      if (run.relics.includes("infernoLotus") && effect.status === "burn" && target.uid !== "player") {
        const bonus = Math.ceil(stacks * 0.5);
        stacks += bonus;
        combatLog(state, `业火莲助燃，灼烧层数 +${bonus}。`);
      }
      // V3.3: bloodPrisonOath — bleed boosted 50%, lose 2 HP
      if (run.relics.includes("bloodPrisonOath") && effect.status === "bleed" && target.uid !== "player") {
        const bonus = Math.ceil(stacks * 0.5);
        stacks += bonus;
        state.run.hp = Math.max(1, state.run.hp - 2);
        combatLog(state, `血狱誓催发，流血层数 +${bonus}，自身失去 2 点生命。`);
      }
      // V3.3: venomousCauldron — poison boosted 50%, gain 2 poison
      if (run.relics.includes("venomousCauldron") && effect.status === "poison" && target.uid !== "player") {
        const bonus = Math.ceil(stacks * 0.5);
        stacks += bonus;
        addStatus(state.run, "poison", 2);
        combatLog(state, `万蛊盏催毒，毒瘴层数 +${bonus}，自身获得 2 层毒瘴。`);
      }
      stacks = applyControlStatus(state, target, effect.status, stacks);
      // V3.13N-C1B: regular-only playerPoisonApplyMult scales poison applied by player to enemies
      if (stacks > 0 && effect.status === "poison" && target.uid !== "player" && run.difficulty === "regular") {
        stacks = Math.max(1, Math.round(stacks * tuningForRun(run).playerPoisonApplyMult));
      }
      if (stacks > 0) {
        addStatus(target, effect.status, stacks);
        combatLog(state, `${target.uid === "player" ? "你" : target.name} 获得 ${statusLabel(effect.status)} ${stacks}。`);
        if (CONTROL_STATUS_IDS.has(effect.status)) trackControlApplied(state, target, stacks);
        // V3.1: chaosBell — extra damage on control applied
        if (run.relics.includes("chaosBell") && CONTROL_STATUS_IDS.has(effect.status)) {
          const impact = impactBefore(state, target);
          const dmg = applyBlock(target, 4);
          target.hp = Math.max(0, target.hp - dmg);
          recordImpact(state, target, impact, {damageKind:"arcane", mode:"trigger", reason:"chaosBell"});
          addStatus(target, "controlResist", 1);
          combatLog(state, `乱魂铃震响，${target.name} 受到 ${dmg} 点伤害并获得 1 层定力。`);
          if (target.hp <= 0) onEnemyKilled(state, target);
        }
      }
      if (effect.status === "thunderMark" && effect.cardStyle !== "spell") triggerThunderTribulations(state, target, effect);
      triggerControlBreak(state, target);
    }

    if (effect.type === "amplifyDebuffs") {
      const added = amplifyDebuffs(target, effect.statuses, (effect.value ?? 0) + (effect.cardMythStatusBonus ?? 0), run);
      if (added > 0) {
        combatLog(state, `${target.uid === "player" ? "你" : target.name} 的负面状态增长 ${added} 层。`);
      }
      if (effect.cardStyle !== "spell") triggerThunderTribulations(state, target, effect);
      triggerControlBreak(state, target);
    }

    if (effect.type === "thunderMark") {
      applyThunderMark(state, target, effect);
    }

  }

  return finishCombatIfWon(state);
}

export function applyCardDamage(state, target, baseDamage, cardCost = 1, cardStyle = null) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat || target.hp <= 0) return;

  const player = playerFighter(run);
  const spirit = statusStacks(player, "spirit");
  const physical = cardStyle === "physical";
  const budget = physicalCardBudgets.get(state) ?? {targets:new Set(),bonus:null,paid:0};
  const firstPhysicalHit = !usesC9P8Rules(run) || !budget.targets.has(target.uid);
  if (physical) budget.targets.add(target.uid);
  if (physical && usesC9P9Rules(run) && budget.bonus === null) {
    budget.bonus = statusStacks(player, 'battleIntent');
    if (budget.bonus > 0) {reduceStatus(player, 'battleIntent', budget.bonus);budget.paid += budget.bonus;combatLog(state, '释放 '+budget.bonus+' 层战意，本牌后续连击不重复加成。');}
    if (budget.paid > 0) grantStyleRelicGuard(state, 'poJunLing', '破军蓄势护身');
  }
  const battleIntent = physical && firstPhysicalHit ? (usesC9P9Rules(run) ? budget.bonus : statusStacks(player, 'battleIntent')) : 0;
  const curse = statusStacks(target, "curse");
  const spiritBonus = Math.min(spirit, Math.max(1, cardCost) * SPIRIT_BONUS_PER_COST);
  const firstStrikeBonus = mythFirstStrikeDamageBonus(run, target);
  let damage = baseDamage + spiritBonus + battleIntent + curse + firstStrikeBonus;

  if (battleIntent > 0) {
    combatLog(state, `战意追加 ${battleIntent} 点物理伤害。`);
  }
  if (firstStrikeBonus > 0) {
    consumeMythFirstStrike(run, firstStrikeBonus);
    combatLog(state, `妖箓印满级：首击追加 ${firstStrikeBonus} 点伤害。`);
  }

  const impact = impactBefore(state, target);
  const thunderAdded = run.relics.includes("thunderSeal") && !combat.flags.thunderSealUsed;
  if (run.relics.includes("thunderSeal") && !combat.flags.thunderSealUsed) {
    damage += 4;
    combat.flags.thunderSealUsed = true;
    combatLog(state, `${relics.thunderSeal.name} 追加 4 点雷伤。`);
  }

  // V3.3: berserkBrand — double physical card damage
  if (run.relics.includes("berserkBrand") && cardStyle === "physical") {
    damage *= 2;
    combatLog(state, "狂战烙印爆燃，物理牌伤害翻倍。");
  }

  damage = applyBrittleDamage(state, target, damage);
  damage = applyBlock(target, damage);
  target.hp = Math.max(0, target.hp - damage);
  recordImpact(state, target, impact, {components:thunderAdded ? ["thunder"] : []});
  combatLog(state, `对 ${target.name} 造成 ${damage} 点伤害。`);

  const bleed = statusStacks(target, "bleed");
  if (bleed > 0 && target.hp > 0) {
    const bleedImpact = impactBefore(state, target);
    const bleedBonus = mythStatusDamageBonus(run, target, "bleed");
    const rawBleedDamage = applyBrittleDamage(state, target, bleed + bleedBonus);
    const bleedDamage = applyBlock(target, rawBleedDamage);
    target.hp = Math.max(0, target.hp - bleedDamage);
    recordImpact(state, target, bleedImpact, {damageKind:"blood", mode:"trigger", reason:"bleed"});
    const paid = bleedHitSpendsThroughStasisForRun(run);
    const reduced = paid ? (reduceStatus(target, "bleed", bleedHitConsumptionForRun(run,bleed)),true) : reduceConsumableDebuff(target, "bleed", bleedHitConsumptionForRun(run,bleed));
    combatLog(state, `${target.name} 流血爆开，格挡抵消 ${rawBleedDamage - bleedDamage} 点，额外受到 ${bleedDamage} 点伤害${reduced ? "。" : "，凝滞保留了流血。"}`);
  }

  if (hasTrueMartialRelic(run, "poJunLing") && physical && firstPhysicalHit && (!usesC9P9Rules(run) || budget.paid > 0)) {
    const extraImpact = impactBefore(state, target);
    target.hp = Math.max(0, target.hp - 10);
    recordImpact(state, target, extraImpact, {damageKind:"physical", mode:"trigger", reason:"poJunLing", bypassBlock:true});
    combatLog(state, "破军令追加 10 点真伤。");
    if (target.hp <= 0) onEnemyKilled(state, target);
  }

  if (target.hp <= 0) {
    onEnemyKilled(state, target);
  }
}

function applyExecute(state, target, effect) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat || target.hp <= 0) return;

  const threshold = effect.threshold ?? 35;
  const hpPercent = (target.hp / target.maxHp) * 100;
  if (hpPercent <= threshold) {
    const impact = impactBefore(state, target);
    target.hp = 0;
    recordImpact(state, target, impact, {damageKind:"execute", bypassBlock:true});
    combatLog(state, `${target.name} 血线低于 ${threshold}%，被无视格挡斩杀。`);
    onEnemyKilled(state, target);
    return;
  }

  if(usesC8P2Rules(run)&&effect.fallbackDamage===undefined)return;
  applyCardDamage(state, target, (effect.fallbackDamage ?? 0) + (effect.cardMythBonus ?? 0), effect.cardCost ?? 1, effect.cardStyle);
}

export 
function applySpikeBurst(state, targets) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat || targets.length === 0) return;
  const spikes = statusStacks(playerFighter(run), "spikes");
  const block = combat.block ?? 0;
  const turtleMult = hasTrueMartialRelic(run, "turtleShell") ? 1.25 : 1;
  const raw = Math.floor(Math.min(block, spikes * 3) * turtleMult);
  if (raw <= 0) { combatLog(state, "棘刺无力。"); return; }
  for (const target of targets) {
    if (target.hp <= 0) continue;
    const impact = impactBefore(state, target);
    const blocked = Math.min(target.block, raw);
    target.block -= blocked;
    target.hp = Math.max(0, target.hp - (raw - blocked));
    recordImpact(state, target, impact, {damageKind:"reflect"});
    combatLog(state, `荆棘爆发！${target.name} 受到 ${raw - blocked} 点反射伤害。`);
    if (target.hp <= 0) onEnemyKilled(state, target);
  }
  if(usesC8P2Rules(run)||usesC8P1Rules(run)&&run.trueMartial){const spent=Math.ceil(spikes*.25);reduceStatus(playerFighter(run),'spikes',spent);combatLog(state,`主动荆棘爆发消耗 ${spent} 层荆棘。`);}
}

export function applyIncomingDamage(state, rawDamage) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat) return;

  const player = playerFighter(run);
  let damage = rawDamage + statusStacks(player, "curse") + ordinaryBossPressure(run);

  const ward = statusStacks(player, "ward");
  if (ward > 0) {
    const blockedByWard = Math.min(ward, damage);
    damage -= blockedByWard;
    reduceStatus(player, "ward", blockedByWard);
    combatLog(state, `护体抵消 ${blockedByWard} 点伤害。`);
  }

  const hasBlockShield = player.statuses?.some(s => s.id === "blockShield" && s.stacks > 0);
  if (hasBlockShield) {
    const absorbed = Math.min(player.block, damage);
    damage -= absorbed;
  } else {
    damage = applyBlock(player, damage);
  }
  player.hp = Math.max(0, player.hp - damage);
  combatLog(state, `你受到 ${damage} 点伤害。`);

  if (run.hp <= 0) {
    finishDefeat(state, "你倒在山道上，残箓化作微光。");
  }
}

export function tickDamageStatus(state, fighter, statusId) {
  const run = state?.run;
  const combat = run?.combat;
  // Legacy callers may pass a player-shaped snapshot; the run remains authoritative.
  if (fighter?.uid === "player") fighter = playerFighter(run);
  const stacks = statusStacks(fighter, statusId);
  if (stacks <= 0) return;

  const venomMult = hasTrueMartialRelic(run, "venomScripture") && (!isRebalancedRules(run) || (statusId === "poison" && fighter.uid !== "player")) ? 2 : 1;
  if (venomMult > 1) combatLog(state, "万毒真经生效，毒瘴伤害翻倍。");
  const bonus = mythStatusDamageBonus(state.run, fighter, statusId);
  const impact = impactBefore(state, fighter);
  const rawDamage = applyBrittleDamage(state, fighter, stacks * venomMult + bonus);
  const damage = applyBlock(fighter, rawDamage);
  fighter.hp = Math.max(0, fighter.hp - damage);
  recordImpact(state, fighter, impact, {damageKind:statusId === "bleed" ? "blood" : statusId === "burn" ? "fire" : statusId, mode:"dot", sourceCardId:null, reason:statusId});
  const blocked = rawDamage - damage;
  combatLog(state, `${fighter.uid === "player" ? "你" : fighter.name} 受到 ${statusLabel(statusId)} ${damage} 点伤害${blocked > 0 ? `，格挡抵消 ${blocked} 点` : ""}。`);

  if (["bleed", "poison"].includes(statusId)) {
    const reduced = reduceConsumableDebuff(fighter, statusId, statusId==='poison'?poisonNaturalConsumptionForRun(run,fighter.uid==='player'):1);
    if (!reduced) {
      combatLog(state, `${fighter.uid === "player" ? "你" : fighter.name} 的${statusLabel(statusId)}被凝滞保留。`);
    }
    const fuel=statusId==='poison'?venomNaturalFuelForRun(run,stacks,fighter.uid==='player'):0;
    if(fuel){const spent=Math.min(fuel,statusStacks(fighter,'poison'));reduceStatus(fighter,'poison',spent);combatLog(state,`万毒燃毒：${fighter.name} 的强化自然毒伤额外消耗 ${spent} 层毒瘴，凝滞不免耗。`);}
  }

  if (statusId === "burn") {
    const burnFade = Math.max(1, Math.ceil(stacks / 2));
    reduceStatus(fighter, "burn", burnFade);
    combatLog(state, `${fighter.uid === "player" ? "你" : fighter.name} 的灼烧消退 ${burnFade} 层。`);
  }

  if (fighter.uid === "player") {
    if (state.run.hp <= 0) {
      finishDefeat(state, "毒火入骨，行旅止步。");
    }
  } else if (fighter.hp <= 0) {
    onEnemyKilled(state, fighter);
  }
}

export function applyCardEffects(state, cardInstance, targetUid) {
  const card = cards[cardInstance.cardId];
  const mythBoost = cardMythBoost(state.run, card);

  // UI2: use trueMartial-specific effects when in trueMartial mode
  const effectiveCard = cardDefinitionForRun(state.run, card);
  const effects = effectiveCard.effects || card.effects;
  const cardCost = effectiveCard.cost !== undefined ? effectiveCard.cost : card.cost;

  if (!consumeTrueMartialGuForbiddenTrigger(state, card, cardInstance, effects, targetUid)) {
    combatLog(state, "trueMartial guForbidden already triggered for this source this turn.");
    finishCombatIfWon(state);
    return;
  }

  // V3.3: berserkBrand — lose 3 HP when playing a physical card
  if (card.style === "physical" && state.run?.relics?.includes("berserkBrand")) {
    state.run.hp = Math.max(1, state.run.hp - 3);
    combatLog(state, "狂战烙印燃血，打出物理牌失去 3 点生命。");
  }

  const growsBattleIntent = card.style === "physical" && card.effects.some((effect) => ["damage", "execute"].includes(effect.type));
  const paidCleave=effects.some(effect=>effect.type==='intentCleave'&&statusStacks(state.run,'battleIntent')>=effect.spend);
  if(!usesC9P9Rules(state.run)&&growsBattleIntent&&statusStacks(state.run,'battleIntent')>=12)grantStyleRelicGuard(state,'poJunLing','破军战意护身');
  if (mythBoost.active) {
    combatLog(state, `${mythBoost.tag}箓印 ${mythBoost.level} 生效。`);
  }
  if (usesC9P8Rules(state.run)) physicalCardBudgets.set(state, {targets:new Set(),bonus:null,paid:0});
  beginCardControlBatch(state);
  try {
    for (const [effectIndex, effect] of effects.entries()) {
      applyEffect(
        state,
        {
          ...effect,
          sourceUid: cardInstance.uid,
          sourceCardId: card.id,
          sourceEffectIndex: effectIndex,
          cardCost,
          cardStyle: card.style,
          cardMythBonus: mythBoost.numericBonus,
          cardMythStatusBonus: mythBoost.statusBonus,
        },
        targetUid,
      );
      if (state.phase !== "combat") break;
    }

    // v0.7.7: 雷火引 — normal spell travel blessing buff
    const combat = state.run?.combat;
    const charge = combat?.flags?.travelSpellCharge ?? 0;
    if (charge > 0 && state.phase === "combat" && card.style === "spell" && combat) {
      const resolvedTargets = new Set();
      for (const effect of effects) {
        if (effect.type === "damage" || effect.type === "status" || effect.type === "thunderMark" || effect.type === "amplifyDebuffs" || effect.type === "poisonBurst") {
          if (effect.target === "allEnemies") {
            for (const e of (combat.enemies || [])) {
              if (e.hp > 0) resolvedTargets.add(e);
            }
          } else if (effect.target === "enemy") {
            const t = (combat.enemies || []).find(e => e.uid === targetUid && e.hp > 0);
            if (t) resolvedTargets.add(t);
          }
        }
      }
      if (resolvedTargets.size > 0) {
        combat.flags.travelSpellCharge = charge - 1;
        for (const t of resolvedTargets) {
          const tune=tuningForRun(state.run);
          addStatus(t, "burn", isRebalancedRules(state.run)?tune.openingSpellBurn:7);
          addStatus(t, "thunderMark", isRebalancedRules(state.run)?tune.openingSpellMarks:6);
        }
        addStatus(state.run, "spirit", 1);
        combatLog(state, "雷火引发动，法术牵动灼烧、雷痕与灵气。");
      }
    }

    // v0.7.7: Compute affected enemies for this spell card
    const affectedEnemies = new Set();
    if (state.phase === "combat" && card.style === "spell") {
      const combat = state.run?.combat;
      if (combat) {
        for (const effect of effects) {
          if (effect.target === "allEnemies") {
            for (const e of (combat.enemies || [])) {
              if (e.hp > 0) affectedEnemies.add(e);
            }
          } else if (effect.target === "enemy") {
            const t = (combat.enemies || []).find(e => e.uid === targetUid && e.hp > 0);
            if (t) affectedEnemies.add(t);
          }
        }
      }
    }

    // v0.7.7: 雷火共鸣 — spell cards trigger burn+thunderMark → thunderFireMark
    for (const enemy of affectedEnemies) {
      const burnStacks = statusStacks(enemy, "burn");
      const tmStacks = statusStacks(enemy, "thunderMark");
      if (burnStacks >= 4 && tmStacks >= 4) {
        reduceStatus(enemy, "burn", 4);
        // thunderMark is catalyst, not consumed
        addStatus(enemy, "thunderFireMark", 1);
        combatLog(state, "雷火共鸣，灼烧附着雷痕凝成雷火烙印。");
      }
    }
  } finally {
    physicalCardBudgets.delete(state);
    endCardControlBatch(state);
  }

  if (!usesC9P8Rules(state.run) && state.phase === "combat" && growsBattleIntent && (paidCleave || statusStacks(playerFighter(state.run), "battleIntent") > 0)) {
    addStatus({ statuses: state.run.statuses }, "battleIntent", PHYSICAL_INTENT_GAIN);
    combatLog(state, `物理攻势推进，战意 +${PHYSICAL_INTENT_GAIN}。`);
  }

  // v0.7.7: Universal tribulation check for all enemies
  if (state.phase === "combat") {
    const cbt = state.run?.combat;
    if (cbt) {
      for (const enemy of (cbt.enemies || [])) {
        if (enemy.hp > 0) triggerThunderTribulations(state, enemy);
      }
    }
  }
  // UI2-THUNDER-PICKUP-CORE-REPAIR: check combat victory after tribulation damage
  finishCombatIfWon(state);
}

export function pickDiscardCard(state, cardUid) {
  const run = state.run;
  const combat = run?.combat;
  const choice = run?.pendingChoice;
  if (!run || !combat || choice?.type !== "discardPick") return state;

  const availableCards = recoverableDiscardCards(combat, choice);
  const allowed = availableCards.some((card) => card.uid === cardUid);
  if (!allowed) return state;

  const index = combat.discardPile.findIndex((card) => card.uid === cardUid);
  if (index < 0) return state;

  const [card] = combat.discardPile.splice(index, 1);
  combat.hand.push(card);
  recordHandArrival(state,card.uid);
  combat.log.push(`从弃牌堆取回 ${cards[card.cardId].name}。`);

  choice.count -= 1;
  if (choice.count <= 0 || recoverableDiscardCards(combat, choice).length === 0) {
    run.pendingChoice = null;
  }

  return state;
}

export function cancelDiscardPick(state) {
  const run = state.run;
  if (run?.pendingChoice?.type === "discardPick") {
    run.pendingChoice = null;
    run.combat?.log.push("放弃回收弃牌。");
  }
  return state;
}

function startDiscardPick(state, count, sourceUid, effect = {}) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat) return;

  const choice = {
    type: "discardPick",
    count,
    sourceUid,
    excludeStyles: effect.excludeStyles ?? [],
    title: effect.excludeStyles?.includes("control") ? `从弃牌堆选择 ${count} 张非控制牌加入手牌` : `从弃牌堆选择 ${count} 张牌加入手牌`,
  };

  if (recoverableDiscardCards(combat, choice).length === 0) {
    combat.log.push("弃牌堆没有可回收的牌。");
    return;
  }

  run.pendingChoice = choice;
  combat.log.push(choice.title + "。");
}

function recoverableDiscardCards(combat, choice) {
  const excluded = new Set(choice.excludeStyles ?? []);
  return combat.discardPile.filter((card) => {
    if (card.uid === choice.sourceUid) return false;
    const style = cards[card.cardId]?.style;
    return !style || !excluded.has(style);
  });
}

function resolveTargets(run, targetType, targetUid) {
  const combat = run.combat;
  if (!combat) return [];

  if (targetType === "self") {
    return [playerFighter(run)];
  }

  if (targetType === "allEnemies") {
    return combat.enemies.filter((enemy) => enemy.hp > 0);
  }

  const selected = combat.enemies.find((enemy) => enemy.uid === targetUid && enemy.hp > 0);
  return selected ? [selected] : combat.enemies.filter((enemy) => enemy.hp > 0).slice(0, 1);
}

function trueMartialGuForbiddenTargetGroupKey(run, effects, targetUid) {
  const effect = effects.find((item) => item.type === "poisonBurst")
    || effects.find((item) => item.target === "allEnemies" || item.target === "enemy")
    || { target: "enemy" };
  return resolveTargets(run, effect.target, targetUid)
    .filter((target) => target && target.uid !== "player")
    .map((target) => target.uid)
    .sort()
    .join("|") || "no-valid-target";
}

function consumeTrueMartialGuForbiddenTrigger(state, card, cardInstance, effects, targetUid) {
  const run = state.run;
  const combat = run?.combat;
  if (!run?.trueMartial || !combat || !TRUE_MARTIAL_GU_FORBIDDEN_REPEAT_GUARD_IDS.has(card?.id)) return true;
  const targetGroupKey = trueMartialGuForbiddenTargetGroupKey(run, effects, targetUid);
  const key = [
    run.floor ?? 0,
    combat.turn ?? 0,
    cardInstance.uid,
    card.id,
    "guForbidden",
    targetGroupKey,
  ].join(":");
  const used = run.trueMartialGuForbiddenTriggers ?? {};
  run.trueMartialGuForbiddenTriggers = used;
  const sourceTurnKey = [
    run.floor ?? 0,
    combat.turn ?? 0,
    cardInstance.uid,
    card.id,
    "guForbidden",
  ].join(":");
  if (used[key] || used[sourceTurnKey]) return false;
  used[key] = true;
  used[sourceTurnKey] = true;
  return true;
}

function amplifyDebuffs(target, statuses, value, run) {
  const debuffs = statuses ?? ["burn", "bleed", "poison", "curse", "chaos", "bind", "stun", "stasis", "thunderMark", "brittle"];
  let added = 0;

  for (const statusId of debuffs) {
    const stacks = statusStacks(target, statusId);
    if (stacks > 0) {
      let finalValue = value;
      // V3.13N-C1B: regular-only playerPoisonApplyMult for amplifyDebuffs
      if (statusId === "poison" && target.uid !== "player" && run?.difficulty === "regular") {
        finalValue = Math.max(1, Math.round(value * tuningForRun(run).playerPoisonApplyMult));
      }
      addStatus(target, statusId, finalValue);
      added += finalValue;
    }
  }

  return added;
}

function applyThunderMark(state, target, effect) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat || target.hp <= 0) return;

  const stacks = (effect.stacks ?? effect.value ?? 0) + Math.min(effect.cardMythStatusBonus ?? 0,effect.mythStatusBonusCap ?? Infinity);
  if (stacks <= 0) return;

  addStatus(target, "thunderMark", stacks);
  combatLog(state, `${target.name} 雷痕 +${stacks}。`);
  if (effect.cardStyle !== "spell") triggerThunderTribulations(state, target, effect);
}

function triggerThunderTribulations(state, target, effect = {}) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat || target.hp <= 0) return;

  const threshold = effect.threshold ?? tribulationThresholdForRun(run);
  const baseDamage = effect.damage ?? THUNDER_TRIBULATION_DAMAGE;
  const nineSky = hasTrueMartialRelic(run, "nineSkyTribulation");
  // New runs fund every enhanced burst; old journals retain their exact log sequence.
  const paidNineSky=nineSky&&usesC8P8Rules(run);
  if(nineSky&&!paidNineSky)combatLog(state, "九天雷劫爆发，雷伤 +60。");

  while (target.hp > 0 && statusStacks(target, "thunderMark") >= threshold) {
    const paid=usesC8P8Rules(run)&&nineSky,enhanced=nineSky&&(!paid||statusStacks(run,'spirit')>=3);
    if(enhanced&&paid){reduceStatus(run,'spirit',3);combatLog(state,'九天雷劫：消耗3层灵气，雷伤 +60。');}

    const damage=baseDamage+(enhanced?TRUE_MARTIAL_THUNDER_BONUS:0);
    grantStyleRelicGuard(state,'nineSkyTribulation','天劫护身');
    reduceStatus(target, "thunderMark", threshold);
    // v0.7.7: thunderFireMark bonus damage
    const fireMark = statusStacks(target, "thunderFireMark");
    const fireBonus = fireMark > 0 ? fireMark * THUNDER_FIRE_MARK_DAMAGE : 0;
    if (fireMark > 0) {
      reduceStatus(target, "thunderFireMark", fireMark);
      combatLog(state, `雷火烙印爆发，天劫追加 ${fireBonus} 点雷火伤害。`);
    }
    const impact = impactBefore(state, target);
    const finalDamage = damage + fireBonus + statusStacks(target, "curse");
    target.hp = Math.max(0, target.hp - finalDamage);
    recordImpact(state, target, impact, {damageKind:"thunder", mode:"trigger", bypassBlock:true, components:fireBonus>0 ? ["fire"] : []});
    // v0.7.6: tribulation is pure burst damage, no stun
    combatLog(state, `天劫降下，${target.name} 无视格挡受到 ${finalDamage} 点雷伤。`);
    if (target.hp <= 0) {
      onEnemyKilled(state, target);
    }
  }
}

function applyBleedSiphon(state, targets, effect) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat || targets.length === 0) return;

  const totalBleed = targets.reduce((sum, target) => sum + statusStacks(target, "bleed"), 0);
  if (totalBleed <= 0) {
    combatLog(state, "没有可汲取的流血。");
    return;
  }

  const ratio = Math.max(1, effect.ratio ?? 3);
  let heal = Math.floor(totalBleed / ratio) + (effect.value ?? 0) + (effect.cardMythBonus ?? 0);
  if (hasTrueMartialRelic(run, "asuraHeart")) { heal=usesC8P8Rules(run)?Math.floor(totalBleed/ratio)*2+(effect.value??0)+(effect.cardMythBonus??0):heal*2; combatLog(state, usesC8P8Rules(run)?'修罗心翻涌：流血换取的回复翻倍，箓印固定回复只加一次。':'修罗心翻涌，血魔汲血翻倍。'); }
  if (heal <= 0) {
    combatLog(state, `流血不足 ${ratio} 层，未能回血。`);
    return;
  }

  const before = run.hp;
  run.hp = Math.min(run.maxHp, run.hp + heal);
  if(effect.siphonConsumeRatio>0){for(const target of targets){const spent=Math.ceil(statusStacks(target,'bleed')*effect.siphonConsumeRatio);reduceStatus(target,'bleed',spent);combatLog(state,`汲血消耗 ${target.name} 的 ${spent} 层流血。`);}}
  if(hasTrueMartialRelic(run,'asuraHeart')&&effect.asuraConsumeRatio>0){
    for(const target of targets){const spent=Math.ceil(statusStacks(target,'bleed')*effect.asuraConsumeRatio);reduceStatus(target,'bleed',spent);combatLog(state,`修罗汲血消耗 ${target.name} 的 ${spent} 层流血。`);}
  }
  grantStyleRelicGuard(state,'asuraHeart','修罗汲血护身');
  const actual = run.hp - before;
  const source = targets.length > 1 ? `敌方流血合计 ${totalBleed} 层` : `${targets[0].name} 流血 ${totalBleed} 层`;
  combatLog(state, `血魔汲血：${source}，回复 ${actual} 点生命。`);
}

function applyShellReflect(state, targets, effect) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat || targets.length === 0) return;

  const block = combat.block ?? 0;
  if (block <= 0) {
    combatLog(state, "没有格挡可用于反震。");
    return;
  }

  const ratio = Math.max(0, effect.ratio ?? 0.5);
  const turtleMult = hasTrueMartialRelic(run, "turtleShell") ? 1.25 : 1;
  const paidBlock = effect.spendBlockForDamage ? Math.min(block, Math.ceil(block * Math.max(0,effect.consumeRatio ?? ratio))) : null;
  const rawDamage = paidBlock !== null ? Math.floor(paidBlock * turtleMult) : Math.max(1, Math.floor((Math.floor(block * ratio) + (effect.value ?? 0) + (effect.cardMythBonus ?? 0)) * turtleMult));
  // consumeRatio: 0 means this reflect does not deduct block. It does NOT grant blockShield.
  if (rawDamage <= 0) {
    combatLog(state, "反震力道不足。");
    return;
  }

  for (const target of targets) {
    if (target.hp <= 0) continue;
    const impact = impactBefore(state, target);
    const finalRawDamage = applyBrittleDamage(state, target, rawDamage);
    const damage = applyBlock(target, finalRawDamage);
    target.hp = Math.max(0, target.hp - damage);
    recordImpact(state, target, impact, {damageKind:"reflect"});
    combatLog(state, `以 ${block} 点格挡反震 ${target.name}，造成 ${damage} 点伤害。`);
    if (target.hp <= 0) {
      onEnemyKilled(state, target);
    }
  }

  const consumeRatio = Math.max(0, effect.consumeRatio ?? 0);
  const consumed = paidBlock ?? Math.min(combat.block, Math.ceil(block * consumeRatio));
  if (consumed > 0) {
    combat.block -= consumed;
    combatLog(state, `反震消耗 ${consumed} 点格挡。`);
  }
  
}

function applyBlock(fighter, rawDamage) {
  const blocked = Math.min(fighter.block, rawDamage);
  fighter.block -= blocked;
  return rawDamage - blocked;
}

function boostedValue(effect) {
  return (effect.value ?? 0) + (effect.cardMythBonus ?? 0);
}

function applyPoisonBurst(state, targets, effect) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat) return;

  for (const target of targets) {
    if (!target || target.uid === "player" || target.hp <= 0) continue;

    const poison = statusStacks(target, "poison");
    if (poison <= 0) {
      combatLog(state, `${target.name} 毒瘴不足，毒爆无效。`);
      continue;
    }

    const venomMult = hasTrueMartialRelic(run, "venomScripture") ? 2 : 1;
    if (venomMult > 1) combatLog(state, "万毒真经生效，毒爆伤害翻倍。");

    const impact = impactBefore(state, target);
    const rawDamage = applyBrittleDamage(state, target, poison * venomMult + mythStatusDamageBonus(run, target, "poison"));
    const damage = applyBlock(target, rawDamage);
    target.hp = Math.max(0, target.hp - damage);
    recordImpact(state, target, impact, {damageKind:"poison", mode:"trigger"});
    combatLog(state, `${target.name} 毒瘴爆发，受到 ${damage} 点伤害。`);

    if(effect.consumeRatio>0){
      const consumed=Math.min(poison,Math.ceil(poison*effect.consumeRatio));reduceStatus(target,'poison',consumed);
      combatLog(state,`毒爆消耗 ${consumed} 层毒瘴，剩余 ${statusStacks(target,'poison')} 层。`);
      if(usesC8P1Rules(run)&&run.trueMartial&&consumed>=6)grantStyleRelicGuard(state,'venomScripture','炼毒护身');
    }

    if (target.hp <= 0) onEnemyKilled(state, target);
  }
}

function consumeTrueMartialPoisonBurstResolve(state, effect, targets = []) {
  const run = state.run;
  const combat = run?.combat;
  if (!run?.trueMartial || !combat || !effect?.sourceUid) return true;
  const targetGroupKey = targets
    .filter((target) => target && target.uid !== "player")
    .map((target) => target.uid)
    .sort()
    .join("|") || "no-valid-target";
  const sourceCardId = effect.sourceCardId ?? effect.cardId ?? "unknown-card";
  const effectIndex = effect.sourceEffectIndex ?? 0;
  const key = [
    combat.turn ?? 0,
    effect.sourceUid,
    sourceCardId,
    "poisonBurst",
    effectIndex,
    targetGroupKey,
  ].join(":");
  const used = combat.flags.trueMartialPoisonBurstResolves ?? {};
  combat.flags.trueMartialPoisonBurstResolves = used;
  if (used[key]) return false;
  used[key] = true;
  return true;
}

function boostedStacks(effect) {
  return (effect.stacks ?? 0) + Math.min(effect.cardMythStatusBonus ?? 0,effect.mythStatusBonusCap ?? Infinity);
}

function applyBrittleDamage(state, target, rawDamage) {
  if (rawDamage <= 0 || target.uid === "player" || statusStacks(target, "brittle") <= 0) {
    return rawDamage;
  }

  const amplified = Math.ceil(rawDamage * BRITTLE_MULTIPLIER);
  combatLog(state, `${target.name} 脆化承伤，伤害 ${rawDamage} -> ${amplified}。`);
  return amplified;
}

function controlStacks(target) {
  return {
    chaos: statusStacks(target, "chaos"),
    bind: statusStacks(target, "bind"),
    stun: statusStacks(target, "stun"),
  };
}

function controlTypeCount(stacks) {
  return Object.values(stacks).filter(v => v > 0).length;
}

function shouldTriggerControlBreak(target) {
  const stacks = controlStacks(target);
  const total = stacks.chaos + stacks.bind + stacks.stun;
  const typeCount = controlTypeCount(stacks);
  const maxSingle = Math.max(stacks.chaos, stacks.bind, stacks.stun);
  return (
    (typeCount >= CONTROL_BREAK_MIN_TYPES && total >= CONTROL_BREAK_THRESHOLD) ||
    (typeCount === 1 && maxSingle >= CONTROL_BREAK_SINGLE_TYPE_THRESHOLD)
  );
}

function isControlBreakLocked(state, target) {
  return Boolean(controlBreakEnabled(state.run) && target?.controlBreak?.active);
}

function noteControlBreakBlocked(target, statusId, stacks, turn) {
  const lock = target.controlBreak ?? {};
  target.controlBreak = {
    ...lock,
    active: true,
    blockedStatuses: lock.blockedStatuses ?? [...CONTROL_BREAK_BLOCKED_STATUSES],
    blockedApplications: (lock.blockedApplications ?? 0) + 1,
    blockedStacks: (lock.blockedStacks ?? 0) + Math.max(0, stacks ?? 0),
    lastBlockedStatus: statusId,
    lastBlockedTurn: turn,
  };
}

function activateControlBreakLock(state, target, reason = "control-pressure") {
  if (!controlBreakEnabled(state.run)) return;
  const combat = state.run?.combat;
  const lock = target.controlBreak ?? {};
  target.controlBreak = {
    ...lock,
    active: true,
    triggeredCount: (lock.triggeredCount ?? 0) + 1,
    triggeredTurn: combat?.turn ?? 0,
    ...(isRebalancedRules(state.run)?{remainingActions:tuningForRun(state.run).controlRecoveryActions}:{}),
    reason,
    blockedStatuses: [...CONTROL_BREAK_BLOCKED_STATUSES],
  };
}

function clearControlBreakActionLocks(target) {
  let cleared = 0;
  for (const statusId of CONTROL_BREAK_BLOCKED_STATUSES) {
    cleared += statusStacks(target, statusId);
    clearStatus(target, statusId);
  }
  return cleared;
}

// Revealed before the player acts. Only one scheduled attacker is protected;
// killing it does not transfer this window, and poison/block remain valid answers.
export function beginFormationVanguard(state,target){
  const cleared=clearControlBreakActionLocks(target);
  if(!target.controlBreak?.active){
    activateControlBreakLock(state,target,'formation-vanguard');
    target.controlBreak.remainingActions=1;
  }
  addStatus(target,'brittle',1);
  combatLog(state,`${target.name} 轮值破阵：清除 ${cleared} 层控制，本次出手前免疫控制，同时获得1层脆化。可用格挡承接、铺毒削弱或抢杀；击杀后不会转移。`);
}

export function forceControlBreak(state, target, reason = "control-skip-loop") {
  if (!controlBreakEnabled(state.run) || !target || target.uid === "player" || target.hp <= 0) return false;
  if (target.controlBreak?.active) return false;
  const clearedControl = clearControlBreakActionLocks(target);
  activateControlBreakLock(state, target, reason);
  combatLog(state, isRebalancedRules(state.run)?`${target.name} 挣脱控制，清除 ${clearedControl} 层控制；正常行动 ${target.controlBreak.remainingActions} 次后可再次受控。`:`${target.name} control break activates (${reason}), clearing ${clearedControl} action-control stacks.`);
  return true;
}

function controlBreakConsumeAmount(target) {
  const stacks = controlStacks(target);
  return controlTypeCount(stacks) >= CONTROL_BREAK_MIN_TYPES
    ? CONTROL_BREAK_THRESHOLD
    : CONTROL_BREAK_SINGLE_TYPE_THRESHOLD;
}

function triggerControlBreak(state, target) {
  const combat = state.run?.combat;
  if (!combat || target.uid === "player" || target.hp <= 0) return;

  while (shouldTriggerControlBreak(target)) {
    const amount = controlBreakConsumeAmount(target);
    consumeControlPressure(target, amount);
    if (controlBreakEnabled(state.run)) {
      const clearedControl = clearControlBreakActionLocks(target);
      activateControlBreakLock(state, target);
      if (clearedControl > 0) {
        combatLog(state, isRebalancedRules(state.run)?`${target.name} 破控，清除 ${clearedControl} 层控制。`:`${target.name} control break clears ${clearedControl} action-control stacks.`);
      }
    }
    const clearedBlock = target.block ?? 0;
    target.block = 0;
    recordGuardBreak(state, target, clearedBlock);
    addStatus(target, "brittle", BRITTLE_STACKS);
    combatLog(state, `${target.name} 心防崩裂，清空 ${clearedBlock} 点格挡，获得脆化 ${BRITTLE_STACKS}。`);
  }
}

function consumeControlPressure(target, amount) {
  let remaining = amount;
  for (const statusId of ["chaos", "bind", "stun"]) {
    if (remaining <= 0) return;
    const stacks = statusStacks(target, statusId);
    const spent = Math.min(stacks, remaining);
    if (spent > 0) {
      reduceStatus(target, statusId, spent);
      remaining -= spent;
    }
  }
}



