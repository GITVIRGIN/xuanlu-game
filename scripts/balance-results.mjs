export const PROFILES = ["physical", "spell", "bleed", "shell", "poison", "control"];
export const MODES = ["normal", "regular", "trueMartial"];
export const TARGETS = {
  normal:{min:15,max:30,warnMax:32,label:"入门"},
  regular:{min:5,max:10,warnMax:12,label:"常规"},
  trueMartial:{min:0,max:2,warnMax:2,label:"真武"},
};

export function parseSimulationResults(text, mode, expectedRuns) {
  if (!MODES.includes(mode)) throw new Error(`Unknown simulation mode: ${mode}`);
  const rows = JSON.parse(text);
  if (!Array.isArray(rows) || rows.length !== PROFILES.length) throw new Error(`${mode}: expected exactly six profiles`);
  const seen = new Set();
  for (const row of rows) {
    if (!PROFILES.includes(row.profile) || seen.has(row.profile) || row.mode !== mode) throw new Error(`${mode}: missing, duplicate or invalid profile`);
    seen.add(row.profile);
    if (!Number.isInteger(row.runs) || row.runs < 1 || row.runs !== expectedRuns) throw new Error(`${mode}/${row.profile}: invalid run count`);
    if (!Number.isInteger(row.effectiveRuns) || !Number.isInteger(row.timeouts) || row.effectiveRuns < 0 || row.timeouts < 0 || row.effectiveRuns + row.timeouts !== row.runs) throw new Error(`${mode}/${row.profile}: incomplete outcomes`);
    if (!Number.isInteger(row.wins) || row.wins < 0 || row.wins > row.effectiveRuns || !Number.isFinite(row.winRate) || row.winRate < 0 || row.winRate > 1) throw new Error(`${mode}/${row.profile}: invalid wins`);
    if (row.effectiveRuns && Math.abs(row.winRate - row.wins / row.effectiveRuns) > 0.0001) throw new Error(`${mode}/${row.profile}: inconsistent win rate`);
    if (!Number.isFinite(row.avgFloor) || row.avgFloor < 0 || (row.errors?.length ?? 0) || (row.simErrors?.length ?? 0)) throw new Error(`${mode}/${row.profile}: simulation errors or invalid floor`);
  }
  return rows;
}

export function assessRow(row) {
  const target = TARGETS[row.mode];
  const winRate = row.winRate * 100;
  const valid = row.timeouts === 0 && row.effectiveRuns > 0;
  const status = !valid || winRate < target.min || winRate > target.warnMax ? "FAIL" : winRate > target.max ? "WARN" : "PASS";
  return { ...row, style:row.profile, winRate, status, target:`${target.min}-${target.max}%` };
}
