import { recordHeavenlyBattleWin } from './heavenly-siege.js';
import { usesC9P5Rules, usesC7Rhythm } from "./difficulties.js";
import { generateRewards, rollRelicReward } from "./rewards.js";
import { grantGoldDrop } from "./economy.js";
import { completeRunVictory } from "./goals.js";
import { clearStatus } from "./status.js";
import { MAX_FLOOR, TRUE_MARTIAL_MAX_FLOOR } from "./types.js";
import { awardMythMasteryForRunEnd, mythAwardText } from "./myth.js";

// Sole owner of combat win/loss settlement. Effects and turn orchestration call
// this boundary; neither module imports the other to complete a battle.
export function finishCombatIfWon(state) {
  const run = state.run;
  const combat = run?.combat;
  if (!run || !combat || state.phase !== "combat") return state;

  const hasAliveEnemy = combat.enemies.some((enemy) => enemy.hp > 0);
  if (hasAliveEnemy) return state;

  recordHeavenlyBattleWin(run);

  if (isFinalBossCombat(run)) {
    const bossRelic = grantFinalBossRelic(run, combat);
    const relicMessage = bossRelic ? `终局遗物：${bossRelic.name}。` : "你已集齐所有遗物。";
    const victoryMsg = run.trueMartial
      ? `虚渊归寂，真武问道功成。你击败了虚渊主宰。${relicMessage}`
      : `黑山崩裂，残箓归一。你击败了关底 Boss。${relicMessage}`;
    return completeRunVictory(state, "boss", victoryMsg);
  }

  retainCombatHand(run, combat);
  clearEndOfCombatStatuses(run);
  grantGoldDrop(state);

  // R6: bloodContract heal on victory
  if (run.relics.includes("bloodContract")) {
    const limit=usesC9P5Rules(run)?Math.max(run.hp,Math.min(run.maxHp,combat.entryHp??run.hp)):run.maxHp;
    const healed=Math.max(0,Math.min(15,limit-run.hp));
    run.hp+=healed;
    combat.log.push(usesC9P5Rules(run)?`血契回护，回复 ${healed} 点生命，最多恢复至本战入场生命；不修复旧伤。`:"血契生效，回复 15 点生命。");
  }

  run.rewards = generateRewards(state);
  run.pendingChoice = null;  // UI2: clear discard pick when combat ends
  run.combat = null;
  state.phase = "reward";
  state.message = "战斗胜利，择一份机缘。";
  return state;
}

function isFinalBossCombat(run) {
  const maxFloor = run.trueMartial ? TRUE_MARTIAL_MAX_FLOOR : MAX_FLOOR;
  return run.floor >= maxFloor && run.currentNode?.type === "main";
}

function grantFinalBossRelic(run, combat) {
  const relic = rollRelicReward(run);
  if (!relic) return null;

  run.relics.push(relic.id);
  combat.log.push(`关底 Boss 掉落遗物：${relic.name}。`);
  return relic;
}

function retainCombatHand(run, combat) {
  const handLimit = run.handLimit ?? 5;
  run.retainedHand = usesC7Rhythm(run) ? [] : combat.hand.slice(0, handLimit);
}

function clearEndOfCombatStatuses(run) {
  clearStatus(run, "spirit");
  clearStatus(run, "spikes");
    clearStatus(run, "battleIntent");
}

export function finishDefeat(state, message) {
  const run = state.run;
  if (!run || run.finished) return;

  const mythAward = awardMythMasteryForRunEnd(state, "defeat");
  // CQA-P3-001: clean up transient state on defeat
  run.combat = null;
  run.rewards = [];
  run.pendingPurge = null;
  run.pendingChoice = null;
  run.finished = true;
  state.phase = "gameOver";
  state.message = mythAward ? `${message} ${mythAwardText(mythAward)}` : message;
  state.meta.soul += Math.max(3, run.floor * 2);
  state.meta.lossStreak = (state.meta.lossStreak ?? 0) + 1;
}
