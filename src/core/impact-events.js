// Optional observation of a single owned transaction. Never part of a save,
// RNG input, card definition, or rule calculation; no UI dependencies.
const traces = new WeakMap();
const statuses = enemy => Object.fromEntries((enemy.statuses ?? []).map(s => [s.id, s.stacks]));

export function beginImpactTrace(state, action) {
  if (!state.run?.combat || !['playCard', 'endTurn'].includes(action.type)) return;
  const card = state.run.combat.hand.find(c => c.uid === action.cardUid);
  traces.set(state, { events: [], combat: state.run.combat,
    source: { sourceCardId: card?.cardId ?? null, sourceEffectIndex: null, actionType: action.type },
    observed: new Map(state.run.combat.enemies.map(e => [e.uid, statuses(e)])) });
}

export function finishImpactTrace(state, commit = true) {
  const trace = traces.get(state);
  if (!trace) return [];
  try { if (commit) collectImpactStatuses(state); return commit ? trace.events : []; }
  finally { traces.delete(state); }
}

export function withImpactSource(state, effect, execute) {
  const trace = traces.get(state);
  if (!trace) return execute();
  const previous = trace.source;
  trace.source = { ...previous, sourceCardId: effect.sourceCardId ?? previous.sourceCardId,
    sourceEffectIndex: effect.sourceEffectIndex ?? null, sourceEffectType: effect.type };
  try { return execute(); }
  finally { collectImpactStatuses(state); trace.source = previous; }
}

export function impactBefore(state, fighter) {
  return traces.has(state) && fighter?.uid !== 'player'
    ? { hp: fighter.hp, block: fighter.block ?? 0 } : null;
}

export function recordImpact(state, fighter, before, detail = {}) {
  const trace = traces.get(state);
  if (!trace || !before || fighter.uid === 'player') return;
  const hpLoss = Math.max(0, before.hp - fighter.hp);
  const absorbed = Math.max(0, before.block - (fighter.block ?? 0));
  if (!hpLoss && !absorbed) return;
  trace.events.push({ type: 'enemyImpact', sequence: trace.events.length,
    targetUid: fighter.uid, targetName: fighter.name, ...trace.source,
    damageKind: 'card', mode: 'hit', hpLoss, absorbed,
    hpBefore: before.hp, hpAfter: fighter.hp, blockBefore: before.block, blockAfter: fighter.block ?? 0,
    killed: before.hp > 0 && fighter.hp <= 0, ...detail });
}

export function recordGuardBreak(state, fighter, before) {
  const trace = traces.get(state);
  if (!trace || before <= (fighter.block ?? 0)) return;
  trace.events.push({ type: 'enemyGuardBreak', sequence: trace.events.length,
    targetUid: fighter.uid, targetName: fighter.name, ...trace.source,
    amount: before - fighter.block });
}

export function collectImpactStatuses(state) {
  const trace = traces.get(state);
  if (!trace) return;
  for (const enemy of trace.combat.enemies) {
    const before = trace.observed.get(enemy.uid) ?? {}, after = statuses(enemy);
    for (const [id, stacks] of Object.entries(after)) {
      const gained = stacks - (before[id] ?? 0);
      if (gained > 0 && enemy.hp > 0) trace.events.push({ type: 'enemyStatusApplied', sequence: trace.events.length,
        targetUid: enemy.uid, targetName: enemy.name, ...trace.source, statusId: id, stacks: gained });
    }
    trace.observed.set(enemy.uid, after);
  }
}
