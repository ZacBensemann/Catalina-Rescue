import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameBudget } from '../src/graphics/FrameBudget.ts';

test('Returning to auto on 4K reapplies the initial allocation cap', () => {
  const budget = new FrameBudget(1.75, 3840 * 2160);
  const initial = budget.ratio;
  assert.ok(initial < 1);
  assert.equal(budget.configure(false), true);
  assert.equal(budget.ratio, 1.75);
  for (let i = 0; i < 500; i++) assert.equal(budget.sample(1/25), false);
  assert.equal(budget.configure(true), true);
  assert.equal(budget.ratio, initial);
  assert.equal(budget.configure(true), false);
});

test('Invalid samples cannot reset the cooldown or prevent overload detection', () => {
  const budget = new FrameBudget(1);
  for (let i = 0; i < 40; i++) {
    for (const dt of [NaN, Infinity, -1, 0, 2]) assert.equal(budget.sample(dt), false);
    budget.sample(1/25);
  }
  assert.equal(budget.ratio, .75);
  for (let i = 0; i < 49; i++) assert.equal(budget.sample(1/25), false);
  assert.ok(budget.allowBloom);
});

test('Sustained overload sheds passes in order and never raises resolution', () => {
  const budget = new FrameBudget(.65);
  const changes = [];
  for (let i = 0; i < 1000; i++) {
    const before = budget.ratio;
    if (!budget.sample(1/25)) continue;
    assert.ok(budget.ratio <= before);
    changes.push([budget.ratio, budget.allowBloom, budget.allowShadows, budget.allowEffects]);
  }
  assert.deepEqual(changes, [
    [.55, true, true, true],
    [.55, false, true, true],
    [.55, false, false, true],
    [.55, false, false, false],
    [.5, false, false, false],
  ]);
  budget.configure(false);
  assert.ok(budget.allowBloom && budget.allowShadows && budget.allowEffects);
  assert.equal(budget.ratio, .65);
});
