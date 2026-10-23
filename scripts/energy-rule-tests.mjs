import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEffect } from '../src/core/effects.js';
import { effectiveMaxEnergy } from '../src/core/combat.js';
import { executeGameCommand } from '../src/core/reducer.js';
import { cardContractSetup } from './fixtures/card-contract-setup.mjs';

function energyState(energy, bonus = 0) {
  const { state, action } = cardContractSetup('meditate', true, false);
  state.run.maxEnergy = 3;
  state.run.energy = energy;
  state.run.combat.flags.soulFurnaceBonus = bonus;
  return { state, action };
}

test('energy gain respects the ordinary maximum and cannot overfill it', () => {
  const { state } = energyState(2);
  applyEffect(state, { type: 'gainEnergy', value: 9 });
  assert.equal(state.run.energy, 3);
  assert.equal(state.run.combat.log.at(-1), '获得 1 点能量。');
});

test('meditation fills the visible Soul Furnace energy slot through a legal command', () => {
  const { state, action } = energyState(3, 1);
  assert.equal(effectiveMaxEnergy(state.run), 4);
  const result = executeGameCommand(state, action);
  assert.equal(result.accepted, true);
  assert.equal(result.state.run.energy, 4);
  assert.equal(state.run.energy, 3, 'transaction leaves its input intact');
  assert.ok(result.state.run.combat.log.includes('获得 1 点能量。'));
});

test('a gain effect at the temporary maximum never removes existing energy', () => {
  const { state } = energyState(4, 1);
  applyEffect(state, { type: 'gainEnergy', value: 1 });
  assert.equal(state.run.energy, 4);
  assert.equal(state.run.combat.log.at(-1), '获得 0 点能量。');
});

test('gain effects preserve surplus energy granted by an opening relic', () => {
  const { state } = energyState(4);
  state.run.relics = ['chaosFragment'];
  applyEffect(state, { type: 'gainEnergy', value: 2 });
  assert.equal(state.run.energy, 4);
  assert.equal(state.run.combat.log.at(-1), '获得 0 点能量。');
});

test('meditation is rejected only at the effective maximum without spending the card', () => {
  const { state, action } = energyState(5, 2);
  const before = structuredClone(state);
  const result = executeGameCommand(state, action);
  assert.equal(result.accepted, false);
  assert.deepEqual(state, before);
  assert.equal(result.state.run.energy, 5);
  assert.deepEqual(result.state.run.combat.hand, before.run.combat.hand);
});

test('the maximum follows combat flags and returns to the base outside combat', () => {
  const { state } = energyState(3, 2);
  assert.equal(effectiveMaxEnergy(state.run), 5);
  state.run.combat = null;
  assert.equal(effectiveMaxEnergy(state.run), 3);
});
