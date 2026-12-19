import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameBudget } from '../src/graphics/FrameBudget.ts';

function sampleWindow(budget, fps, ...spikes) {
  let elapsed = 0, count = 0;
  while (elapsed < 1.5 || count < 10) {
    const dt = spikes[count++] ?? 1 / fps;
    elapsed += dt;
    budget.sample(dt);
  }
}

test('each launch skips one second of startup frames and grades a fresh full window', () => {
  const budget = new FrameBudget(1);
  // Leave a slow window nearly complete before switching missions.
  for (let i = 0; i < 11; i++) budget.sample(.125);
  for (let launch = 0; launch < 2; launch++) {
    budget.beginFlight();
    for (let i = 0; i < 8; i++) assert.equal(budget.sample(.125), false);
    sampleWindow(budget, 60);
    assert.equal(budget.ratio, 1);
    for (let i = 0; i < 11; i++) assert.equal(budget.sample(.125), false);
  }
  assert.equal(budget.sample(.125), true);
  assert.equal(budget.ratio, .75);
});

test('launch preserves existing pressure and fixed graphics but forgets prior recovery credit', () => {
  const budget = new FrameBudget(1);
  // Exhaust the four 1.5 s overload windows and each 2 s cooldown.
  for (let i = 0; i < 4 * (12 + 16); i++) budget.sample(.125);
  const state = () => [budget.ratio, budget.allowBloom, budget.allowShadows, budget.allowEffects];
  assert.deepEqual(state(), [.75, false, false, false]);
  for (let i = 0; i < 7; i++) sampleWindow(budget, 60);
  budget.beginFlight();
  assert.deepEqual(state(), [.75, false, false, false]);
  for (let i = 0; i < 8; i++) budget.sample(.125);
  for (let i = 0; i < 7; i++) sampleWindow(budget, 60);
  assert.deepEqual(state(), [.75, false, false, false]);
  sampleWindow(budget, 60);
  assert.ok(budget.allowEffects);
  budget.configure(false);
  budget.beginFlight();
  for (let i = 0; i < 100; i++) assert.equal(budget.sample(.125), false);
  assert.deepEqual(state(), [1, true, true, true]);
});

test('One slow frame spares a fluid scene without granting recovery credit', () => {
  for (const spike of [.125, .35, .4]) {
    const budget = new FrameBudget(1);
    sampleWindow(budget, 59.94, spike);
    assert.equal(budget.ratio, 1);
  }
  const capped = new FrameBudget(1.75, 3840 * 2160);
  const initial = capped.ratio;
  for (let i = 0; i < 7; i++) sampleWindow(capped, 60);
  sampleWindow(capped, 60, .2);
  assert.equal(capped.ratio, initial);
  for (let i = 0; i < 7; i++) sampleWindow(capped, 60);
  assert.equal(capped.ratio, initial);
  sampleWindow(capped, 60);
  assert.ok(capped.ratio > initial);
});

test('Recurring stutter and sustained slow rendering still reduce resolution', () => {
  const repeated = new FrameBudget(1);
  sampleWindow(repeated, 60, .2);
  sampleWindow(repeated, 60, .2);
  assert.equal(repeated.ratio, .875);
  for (const timings of [[60,.1,.1], [55], [55,.2], [57,.2]]) {
    const budget = new FrameBudget(1);
    sampleWindow(budget, ...timings);
    assert.equal(budget.ratio, .875);
  }
});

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

test('stable flight keeps its sharpness through a brief dip then reacts to sustained pressure',()=>{
  for(const fps of [50,53,55]){
    const b=new FrameBudget(1);
    sampleWindow(b,60);
    sampleWindow(b,60);
    sampleWindow(b,fps);
    assert.equal(b.ratio,1);
    sampleWindow(b,fps);
    assert.equal(b.ratio,.875);
  }
  const b=new FrameBudget(1);
  for(let i=0;i<8;i++)sampleWindow(b,60);
  sampleWindow(b,38);
  assert.equal(b.ratio,.75);
});
