import { usesC7Rhythm,usesC8P3Rules,usesC8P5Rules,usesC8P6Rules,usesC8P8Rules,usesC9P4Rules } from "./difficulties.js";
// Resolution and explanatory UI share these versioned rules.
export const THUNDER_TRIBULATION_THRESHOLD = 8;
export const THUNDER_TRIBULATION_DAMAGE = 60;
export const THUNDER_FIRE_MARK_DAMAGE = 40;
export const TRUE_MARTIAL_THUNDER_BONUS = 60;
export const CONTROL_BREAK_THRESHOLD = 6;
export const CONTROL_BREAK_MIN_TYPES = 2;
export const CONTROL_BREAK_SINGLE_TYPE_THRESHOLD = 8;
export const BRITTLE_STACKS = 2;
export const BRITTLE_MULTIPLIER = 1.5;
export const CONTROL_RESIST_MAX = 2;
export const POISON_ATTACK_REDUCTION_DIVISOR = 2;
export const POISON_ATTACK_REDUCTION_CAP = 5;
export const C8P2_SPIKE_RETURN_RATIO = .6;
export const C8P3_SHELL_GUARD = 4;
export const C8P3_SHELL_GUARD_SPEND = 12;
export const C8P3_ASURA_SIPHON_CONSUMPTION = .5;
export const bleedHitSpendsThroughStasisForRun = run => usesC8P6Rules(run)&&Boolean(run?.trueMartial);
export const bleedHitConsumptionForRun = (run,stacks=0) => bleedHitSpendsThroughStasisForRun(run)?Math.min(stacks,Math.max(2,Math.ceil(stacks*.25))):usesC8P3Rules(run)&&run?.difficulty!=='beginner'?2:1;
export const poisonNaturalConsumptionForRun = (run,player=false) => usesC8P3Rules(run)&&!player&&['regular','hard'].includes(run?.difficulty)?2:1;
// The doubled natural tick burns fuel as well as applying normal decay. This
// is a relic payment, not decay: stasis cannot make doubled damage free.
export const venomNaturalFuelForRun = (run,stacks,player=false) => usesC9P4Rules(run)&&!player&&run.relics?.includes('venomScripture')?Math.ceil(Math.max(0,stacks)*.25):0;
export const directThunderMasteryCapForRun = run => usesC8P3Rules(run)&&run?.difficulty!=='beginner'?1:Infinity;

export function poisonAttackReductionForStacks(stacks) {
  return Math.min(POISON_ATTACK_REDUCTION_CAP, Math.floor(Math.max(0, stacks) / POISON_ATTACK_REDUCTION_DIVISOR));
}
export function tribulationThresholdForRun(run){return usesC8P5Rules(run)&&run?.trueMartial&&run.relics?.includes('nineSkyTribulation')?12:THUNDER_TRIBULATION_THRESHOLD;}
export function tribulationDamageForRun(run) {
  return THUNDER_TRIBULATION_DAMAGE + (run?.trueMartial && run.relics?.includes('nineSkyTribulation') && (!usesC8P8Rules(run)||(run.statuses??[]).find(s=>s.id==='spirit')?.stacks>=3) ? TRUE_MARTIAL_THUNDER_BONUS : 0);
}

// One cap for turn refill, gain effects, affordability checks and presentation.
export function effectiveMaxEnergy(run) {
  const bonus = run?.combat?.flags?.soulFurnaceBonus ?? 0;
  return (run?.maxEnergy ?? 3) + bonus + (usesC7Rhythm(run) ? (run.combat?.flags?.energyBankBonus ?? 0) : 0);
}
