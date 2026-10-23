import { createInitialState } from "./state.js";
import { decodeSave, encodeSave, migrateGameState } from "./save-codec.js";
import { validateMeta } from "./save-validation.js";
export { migrateGameState } from "./save-codec.js";

export const SAVE_KEY = "xuanlu-ds-game-state";
export const LAST_GOOD_KEY = `${SAVE_KEY}.last-good`;
export const RECOVERY_PREFIX = `${SAVE_KEY}.recovery.`;
let recovery = null;
let persistenceNotice = "";

function preserveRaw(raw) {
  const base = `${RECOVERY_PREFIX}${Date.now()}`;
  let key = base;
  for (let n = 1; localStorage.getItem(key) !== null; n++) key = `${base}.${n}`;
  localStorage.setItem(key, raw);
  if (localStorage.getItem(key) !== raw) throw new Error("未能验证原始存档备份。");
  return key;
}

function recoverableMeta(raw) {
  try {
    const parsed = JSON.parse(raw);
    validateMeta(parsed.meta);
    return migrateGameState({ ...createInitialState(), meta: structuredClone(parsed.meta) }).meta;
  } catch { return null; }
}

export function loadGame() {
  recovery = null;
  persistenceNotice = "";
  let raw;
  try { raw = localStorage.getItem(SAVE_KEY); }
  catch { persistenceNotice = "浏览器未允许本地存储，本次进度暂时不能保存。"; return createInitialState(); }
  if (!raw) return createInitialState();
  try { return decodeSave(raw); }
  catch (error) {
    recovery = { raw, reason: error.message, backupKey: null, meta: recoverableMeta(raw) };
    try { recovery.backupKey = preserveRaw(raw); }
    catch { persistenceNotice = "原档仍在原存档槽。存储空间不足，暂不能另存备份；请先下载原档。"; }
    return createInitialState();
  }
}

export function saveGame(state) {
  if (recovery) return state;
  try {
    const raw = encodeSave(state);
    localStorage.setItem(SAVE_KEY, raw);
    try { localStorage.setItem(LAST_GOOD_KEY, raw); } catch {}
    persistenceNotice = "";
  } catch (error) {
    persistenceNotice = `存档写入失败：${error.message}`;
    console.warn(persistenceNotice);
  }
  return state;
}

export function getPersistenceNotice() { return persistenceNotice; }
export function getRecoveryRaw() { return recovery?.raw ?? null; }

export function getSaveRecovery() {
  if (!recovery) return null;
  let previousAvailable = false;
  try { previousAvailable = Boolean(decodeSave(localStorage.getItem(LAST_GOOD_KEY))); } catch {}
  return { reason: recovery.reason, backupKey: recovery.backupKey, canPreserveMeta: Boolean(recovery.meta), previousAvailable, notice: persistenceNotice };
}

export function resolveSaveRecovery(choice) {
  if (!recovery) return loadGame();
  try {
    if (!recovery.backupKey) recovery.backupKey = preserveRaw(recovery.raw);
    let next;
    if (choice === "previous") next = decodeSave(localStorage.getItem(LAST_GOOD_KEY));
    else if (choice === "home") {
      next = createInitialState();
      if (recovery.meta) next.meta = structuredClone(recovery.meta);
    } else throw new Error("未知恢复方式。");
    const encoded = encodeSave(next);
    localStorage.setItem(SAVE_KEY, encoded);
    recovery = null;
    persistenceNotice = "";
    return next;
  } catch (error) {
    persistenceNotice = `恢复尚未完成：${error.message}`;
    throw error;
  }
}

export function clearSave() {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) preserveRaw(raw);
  localStorage.removeItem(SAVE_KEY);
  recovery = null;
}
