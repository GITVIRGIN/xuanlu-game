// 图集格子表：与 src/ui/uiR5Assets.js 里的切片定义一一对应，像素矩形按图集实际尺寸算。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PAINTED_CARD_ATLASES = [
  ['dragonRain', 'shellTap', 'poisonBurst', 'thunderWarGodSlash', 'breakArmyThunderMomentum', 'thunderLordBreakArmy'],
  ['thunderBloodPulse', 'thunderBloodJudgement', 'thunderBloodExecution', 'thunderBloodSovereign', 'venomBloodPulse', 'rottenBloodVenomTide'],
  ['rottenVenomSiphon', 'bloodVenomBloom', 'rottenBloodSovereign', 'guLockPulse', 'guForbiddenArray', 'guForbiddenDetonation'],
  ['guForbiddenSovereign', 'turtleSealGuard', 'prisonXuanTurtle', 'triggerThunderBloodBreakArmy', 'triggerThreeCalamityTribulation', 'triggerRottenGuPrison'],
  ['triggerXuanGuPrison', 'triggerDemonSuppressArmor', 'triggerXuanThunderArmy', 'thunderBloodBreakArmy', 'threeCalamityBloodVenomTribulation', 'rottenBloodGuPrison'],
  ['xuanGuPrisonSuppress', 'demonSuppressXuanArmor', 'xuanThunderBreakArmy', 'venomIncense', 'discordLoop', 'doomSutra'],
];
const POLISH_ROWS = { thunderCharm: 0, fireRite: 1, bloodOath: 2 };
const TRUE_MARTIAL_IDS = [
  'bloodShade', 'thunderWisp', 'deathSentry', 'lavaWorm',
  'venomSerpent', 'mindEater', 'bloodGolem', 'thunderDragon',
  'doomPriest', 'asuraShade', 'trueDemon', 'voidSovereign',
];

function dims(p) {
  const b = fs.readFileSync(p);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), ct: b[25] };
}

function rect(d, cols, rows, col, row) {
  // 与游戏里分数裁切同口径：边界取 round(frac*dim)，逐格 ±1 像素正好铺满
  const x0 = Math.round((col / cols) * d.w), x1 = Math.round(((col + 1) / cols) * d.w);
  const y0 = Math.round((row / rows) * d.h), y1 = Math.round(((row + 1) / rows) * d.h);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function atlasCells() {
  const cells = [];
  PAINTED_CARD_ATLASES.forEach((ids, atlasIdx) => {
    const file = `assets/refactor-r9/cards/atlas-${String(atlasIdx + 1).padStart(2, '0')}.png`;
    const d = dims(path.join(ROOT, 'public', file));
    ids.forEach((id, cell) => {
      const r = rect(d, 2, 3, cell % 2, Math.floor(cell / 2));
      cells.push({ atlas: file, id, kind: 'card', col: cell % 2, row: Math.floor(cell / 2), ...r, ratio: '16:9' });
    });
  });
  {
    const file = 'assets/refactor-r13p1/cards/core-three-atlas.png';
    const d = dims(path.join(ROOT, 'public', file));
    for (const [id, row] of Object.entries(POLISH_ROWS)) {
      const r = rect(d, 1, 3, 0, row);
      cells.push({ atlas: file, id, kind: 'card', col: 0, row, ...r, ratio: '16:9' });
    }
  }
  {
    const file = 'assets/refactor-r7/enemies/true-martial-atlas.png';
    const d = dims(path.join(ROOT, 'public', file));
    TRUE_MARTIAL_IDS.forEach((id, i) => {
      const r = rect(d, 4, 3, i % 4, Math.floor(i / 4));
      cells.push({ atlas: file, id, kind: 'enemy', col: i % 4, row: Math.floor(i / 4), ...r, ratio: '1:1' });
    });
  }
  return cells;
}
