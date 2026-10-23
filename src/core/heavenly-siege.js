import { usesC9P11Rules } from './difficulties.js';

export const HEAVENLY_MIN_BATTLES = 8;

export function awakenHeavenlySiege(run, cardId) {
  if (!usesC9P11Rules(run) || run.heavenlySiege) return;
  run.heavenlySiege = { awakenedAtFloor: run.floor, cardId, battlesWon: 0, wavesWon: 0, minimumBattles: HEAVENLY_MIN_BATTLES };
}

export function recordHeavenlyBattleWin(run) {
  if (!usesC9P11Rules(run) || !run.heavenlySiege) return;
  run.heavenlySiege.battlesWon += 1;
  if (run.currentNode?.type === 'siege') run.heavenlySiege.wavesWon += 1;
}

export function remainingHeavenlyWaves(run) {
  if (!usesC9P11Rules(run) || !run.heavenlySiege || run.floor < 25) return 0;
  // Leave the final battle to the sovereign. Further triple cards never reset this counter.
  return Math.max(0, HEAVENLY_MIN_BATTLES - 1 - run.heavenlySiege.battlesWon);
}

export function heavenlyEncounterFloor(run) {
  if (!usesC9P11Rules(run) || run.currentNode?.type !== 'siege') return run.floor;
  return 21 + ((run.heavenlySiege?.wavesWon ?? 0) % 4);
}

export function heavenlySiegeText(run) {
  if (!usesC9P11Rules(run) || !run.heavenlySiege) return '';
  const remaining = remainingHeavenlyWaves(run);
  return `天尊已临！魔物嗅到危险，疯狂围堵。你已以天尊之力破阵 ${run.heavenlySiege.battlesWon} 场。` +
    (remaining ? `再破 ${remaining} 阵围堵，便可直面虚渊主宰。` : '前路群魔，正待一一荡平。');
}
