import { cards, enemies, trueMartialEnemies, relics, shopItems, statusInfo } from "./data.js";

import { DIFFICULTY_BY_ID, SUPPORTED_RULES_VERSIONS, isCurrentRules, difficultyForRun } from './difficulties.js';
export const SAVE_SCHEMA = 2;
const phases = new Set(["home", "route", "combat", "reward", "shop", "gameOver", "martialSelect"]);
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);

export class SaveValidationError extends Error {
  constructor(message) { super(message); this.name = "SaveValidationError"; }
}

function requireValue(condition, message) {
  if (!condition) throw new SaveValidationError(message);
}

function number(value, path, minimum = 0) {
  requireValue(typeof value === "number" && Number.isFinite(value) && value >= minimum, `${path} 数值无效。`);
}

function array(value, path) {
  requireValue(Array.isArray(value), `${path} 必须是列表。`);
  return value;
}

function cardInstances(value, path) {
  const seen = new Set();
  for (const item of array(value, path)) {
    requireValue(object(item) && typeof item.uid === "string" && item.uid.length > 0, `${path} 中的卡牌标识无效。`);
    requireValue(Object.hasOwn(cards, item.cardId), `${path} 含当前版本不认识的卡牌：${String(item.cardId)}。`);
    requireValue(!seen.has(item.uid), `${path} 中出现重复卡牌实例。`);
    seen.add(item.uid);
  }
}

function statuses(value, path) {
  for (const item of array(value, path)) {
    requireValue(object(item) && typeof item.id === "string", `${path} 状态标识无效。`);
    number(item.stacks, `${path}.${item.id}`);
  }
}

export function validateMeta(meta) {
  requireValue(object(meta), "修行记录无效。");
  for (const key of ["soul", "totalRuns", "wins", "lossStreak"]) {
    if (meta[key] !== undefined) number(meta[key], `meta.${key}`);
  }
  for (const key of ["talents", "mythMastery", "factionMastery"]) {
    if (meta[key] === undefined) continue;
    requireValue(object(meta[key]), `meta.${key} 必须是记录。`);
    for (const [id, value] of Object.entries(meta[key])) number(value, `meta.${key}.${id}`);
  }
  if (meta.collectedRelics !== undefined) {
    requireValue(array(meta.collectedRelics, "meta.collectedRelics").every(id => typeof id === "string"), "已收集遗物记录无效。");
  }
  return meta;
}

export function assertSaveState(state) {
  requireValue(object(state), "存档根节点无效。");
  requireValue(phases.has(state.phase), "存档阶段无法识别。");
  validateMeta(state.meta);
  if (!state.run) {
    requireValue(state.phase === "home" || state.phase === "martialSelect", "存档缺少当前行旅。");
    return state;
  }
  const run = state.run;
  requireValue(object(run), "行旅记录无效。");
  for (const key of ["seed", "nextUid", "floor", "hp", "gold", "energy"]) number(run[key], `run.${key}`);
  for (const key of ["maxHp", "maxEnergy", "handLimit", "deckLimit"]) number(run[key], `run.${key}`, 1);
  requireValue(Number.isInteger(run.floor) && run.floor >= 1 && run.floor <= 25, "行旅层数无效。");
  requireValue(Object.hasOwn(DIFFICULTY_BY_ID,run.difficulty), "行旅难度无效。");
  requireValue(run.rulesVersion === undefined || SUPPORTED_RULES_VERSIONS.includes(run.rulesVersion), "行旅规则版本暂不支持，请保留原档。");
  requireValue(run.difficulty !== "hard" || isCurrentRules(run), "困难行旅缺少对应规则版本。");
  requireValue(run.floor <= difficultyForRun(run).maxFloor, "行旅层数超出当前难度。");
  cardInstances(run.deck, "run.deck");
  statuses(run.statuses, "run.statuses");
  for (const id of array(run.relics, "run.relics")) requireValue(Object.hasOwn(relics, id), `未知遗物：${String(id)}。`);
  for (const reward of run.rewards ?? []) {
    if (reward.type === "card") requireValue(Object.hasOwn(cards, reward.value), `奖励含未知卡牌：${String(reward.value)}。`);
    if (reward.type === "relic") requireValue(Object.hasOwn(relics, reward.value), `奖励含未知遗物：${String(reward.value)}。`);
  }
  for (const stock of run.shopStock ?? []) requireValue(Object.hasOwn(shopItems, stock.id), `未知商店物品：${String(stock.id)}。`);
  if (run.pendingChoice != null) requireValue(object(run.pendingChoice) && run.pendingChoice.type === "discardPick", "当前待选操作无法识别。");
  if (state.phase === "combat") requireValue(object(run.combat), "战斗存档缺少战斗记录。");
  if (run.combat) {
    const combat = run.combat;
    for (const key of ["hand", "drawPile", "discardPile"]) cardInstances(combat[key], `combat.${key}`);
    for (const enemy of array(combat.enemies, "combat.enemies")) {
      requireValue(object(enemy) && typeof enemy.uid === "string", "敌人实例无效。");
      requireValue(Object.hasOwn(enemies, enemy.enemyId) || Object.hasOwn(trueMartialEnemies, enemy.enemyId), `未知敌人：${String(enemy.enemyId)}。`);
      number(enemy.hp, "enemy.hp"); number(enemy.maxHp, "enemy.maxHp", 1); number(enemy.block, "enemy.block");
      statuses(enemy.statuses, "enemy.statuses");
      requireValue(object(enemy.intent) && ["attack", "block", "status"].includes(enemy.intent.type), "敌人意图无效。");
    }
    requireValue(array(combat.log, "combat.log").every(line => typeof line === "string"), "战斗日志无效。");
    if (combat.flags?.reshufflesThisTurn != null) requireValue([0,1].includes(combat.flags.reshufflesThisTurn), "洗牌计数无效。");
    for (const enemy of combat.enemies) {
      const f = enemy.intent.followup;
      if (f) {
        requireValue(object(f) && ['block','status'].includes(f.type), "连招意图无效。");
        if (f.type==='block') number(f.value,'intent.followup.value');
        else {requireValue(Object.hasOwn(statusInfo,f.status),'连招状态无效。');number(f.stacks,'intent.followup.stacks');}
      }
    }
    number(combat.turn, "combat.turn", 1); number(combat.block, "combat.block");
  }
  return state;
}
