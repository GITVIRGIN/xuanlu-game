import { DIFFICULTY_BY_ID, SUPPORTED_RULES_VERSIONS } from './difficulties.js';
import { createInitialState } from "./state.js";
import { migrateArchetypes } from "./archetypes.js";
import { createRunGoal, migrateRunGoal } from "./goals.js";
import { DIFFICULTY_TRUE_MARTIAL, ROLL_MAX_TRUE_MARTIAL } from "./types.js";
import { ensureShopTiers, prepareRouteChoice } from "./nodes.js";
import { migrateMeta } from "./progression.js";
import { ensureMythStats, snapshotMythMastery } from "./myth.js";

import { assertSaveState, SAVE_SCHEMA, SaveValidationError } from "./save-validation.js";

function migrateSideTiers(value) {
  if (Array.isArray(value)) {
    const obj = {};
    for (const t of value) obj[t] = 1;
    return obj;
  }
  return value ?? {};
}

export function migrateGameState(state) {
  if (!state) return createInitialState();
  let next = structuredClone(state);
  next.meta = next.meta ?? {};
  next.meta.mythMastery = next.meta.mythMastery ?? {};
  if (next.meta.factionMastery) {
    next.meta.mythMastery = { ...next.meta.mythMastery, ...next.meta.factionMastery };
    delete next.meta.factionMastery;
  }
  next.meta.collectedRelics = next.meta.collectedRelics ?? [];
  next.meta.soul = next.meta.soul ?? 0;
  next.meta.totalRuns = next.meta.totalRuns ?? 0;
  next.meta.wins = next.meta.wins ?? 0;
  next.meta.lossStreak = next.meta.lossStreak ?? 0;
  next.meta.talents = next.meta.talents ?? {};
  // Also call old migrateGame for full run-level migration
  next = migrateGame(next);
  // Ensure latest meta fields survive
  if (next.meta.factionMastery) {
    next.meta.mythMastery = { ...next.meta.mythMastery, ...next.meta.factionMastery };
    delete next.meta.factionMastery;
  }
  return next;
}

function migrateGame(state) {
  state.meta = migrateMeta(state.meta);

  const run = state.run;
  if (!run) return state;
  if (run.rulesVersion !== undefined && !SUPPORTED_RULES_VERSIONS.includes(run.rulesVersion)) throw new SaveValidationError("行旅规则版本暂不支持，请保留原档。");
  if (run.difficulty === "normal" && run.rulesVersion === undefined) run.difficulty = "beginner";
  if (run.difficulty && !Object.hasOwn(DIFFICULTY_BY_ID,run.difficulty)) throw new SaveValidationError("行旅难度暂不支持，请保留原档。");

  run.goal = run.goal ?? createRunGoal(run.seed ?? 0);
  const isTrueMartialRun = Boolean(run.trueMartial || run.difficulty === DIFFICULTY_TRUE_MARTIAL);
  if (isTrueMartialRun) {
    run.trueMartial = true;
    run.difficulty = DIFFICULTY_TRUE_MARTIAL;
    run.rollsMax = ROLL_MAX_TRUE_MARTIAL;
    run.rollsUsed = run.rollsUsed ?? 0;
  }
  // CQA-P3-002: normalize difficulty and rollsMax for all modes
  if (!isTrueMartialRun) {
    const validDifficulties = ["beginner", "regular", "hard"];
    if (!run.difficulty || !validDifficulties.includes(run.difficulty)) {
      run.difficulty = "beginner";
    }
    if (run.difficulty === "regular") {
      run.rollsMax = 3;
    } else {
      run.rollsMax = 3;
    }
    run.rollsUsed = run.rollsUsed ?? 0;
  }
  migrateRunGoal(run);
  run.handLimit = run.handLimit ?? 5;
  run.deckLimit = run.deckLimit ?? 30;
  run.maxEnergy = run.maxEnergy ?? 3;
  run.energy = run.energy ?? run.maxEnergy;
  run.nodeChoices = run.nodeChoices ?? [];
  run.currentNode = run.currentNode ?? null;
  run.lossStreak = run.lossStreak ?? state.meta.lossStreak ?? 0;
  run.completedSideTiers = migrateSideTiers(run.completedSideTiers);
  run.finalSideCompleted = Boolean(run.finalSideCompleted);
  run.visitedShopTiers = run.visitedShopTiers ?? [];
  run.finalShopVisited = Boolean(run.finalShopVisited);
  run.shopStock = run.shopStock ?? [];
  run.pendingChoice = run.pendingChoice ?? null;
  run.guaranteedNextHand = run.guaranteedNextHand ?? [];
  run.retainedHand = run.retainedHand ?? [];
  run.lastGoldDrop = run.lastGoldDrop ?? 0;
  run.mythMastery = run.mythMastery ?? snapshotMythMastery(state.meta);
  ensureMythStats(run);
  migrateArchetypes(run);
  ensureShopTiers(run);

  if (state.phase === "route") {
    const savedMessage = state.message;
    prepareRouteChoice(state);
    // Route migration restores choices, not a new travel event. Keep the
    // already-settled reward text so save/replay fingerprints remain equal.
    if (typeof savedMessage === "string" && savedMessage.length) state.message = savedMessage;
  }

  return state;
}

export function decodeSave(raw) {
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new SaveValidationError("存档根节点无效。");
  const schema = parsed.saveSchema ?? 0;
  if (!Number.isInteger(schema) || schema < 0 || schema > SAVE_SCHEMA) throw new SaveValidationError("此存档来自暂不支持的版本，请保留原档。");
  const migrated = migrateGameState(parsed);
  delete migrated.saveSchema;
  return assertSaveState(migrated);
}

export function encodeSave(state) {
  assertSaveState(state);
  return JSON.stringify({ ...state, saveSchema: SAVE_SCHEMA });
}
