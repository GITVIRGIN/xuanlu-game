// A transient view into the command's owned run. Never store or serialize it.
// HP/statuses belong to run; block belongs to the current combat. Accessors keep
// status-array replacement and nested damage on that one authoritative source.
export function playerCombatant(run) {
  if (!run) throw new TypeError('Player combatant requires a run');
  return {
    uid: 'player',
    get hp() { return run.hp; }, set hp(value) { run.hp = value; },
    get maxHp() { return run.maxHp; }, set maxHp(value) { run.maxHp = value; },
    get block() { return run.combat?.block ?? 0; },
    set block(value) { if (run.combat) run.combat.block = value; },
    get statuses() { return run.statuses; }, set statuses(value) { run.statuses = value; },
  };
}
