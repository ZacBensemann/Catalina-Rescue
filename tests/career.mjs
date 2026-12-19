import test from 'node:test';
import assert from 'node:assert/strict';
import { careerRank } from '../src/game/Career.ts';

const empty = {
  flights: 0, seconds: 0, score: 0, kills: 0, assists: 0, deaths: 0, rescued: 0, bestKills: 0,
};

test('Career starts at Cadet and counts cumulative time without rewarding restarts', () => {
  assert.deepEqual(careerRank(empty), {
    title: 'Cadet', xp: 0, nextTitle: 'Pilot', nextXp: 30, progress: 0,
  });
  assert.equal(careerRank({...empty, flights: 500, seconds: 9.9}).xp, 0);
  assert.equal(careerRank({...empty, flights: 2, seconds: 10}).xp, 1);
});

test('A civilian flight can earn every rank, with progress relative to the current rank', () => {
  const at = seconds => careerRank({...empty, flights: 1, seconds});
  for (const xp of [30, 120, 360, 900, 1800, 3600, 7200]) {
    const before = at(xp * 10 - 0.1);
    const promoted = at(xp * 10);
    assert.equal(before.nextXp, xp);
    assert.equal(before.nextTitle, promoted.title);
    assert.ok(before.progress > 0 && before.progress < 1);
    assert.equal(promoted.progress, xp === 7200 ? 1 : 0);
  }
  assert.equal(at(750).progress, 0.5);
  assert.deepEqual(at(80000), {
    title: 'Air Marshal', xp: 8000, nextTitle: null, nextXp: null, progress: 1,
  });
});

test('Rescue, combat and assists earn capped bonuses without double counting points or penalizing deaths', () => {
  const flight = {...empty, seconds: 600, flights: 1};
  const rescue = careerRank({...flight, rescued: 1});
  assert.equal(rescue.xp, 66);
  assert.deepEqual(careerRank({...flight, kills: 2, score: 2000, deaths: 4, bestKills: 2}), rescue);
  assert.deepEqual(careerRank({...flight, assists: 3}), rescue);
  assert.equal(careerRank({...flight, kills: 3, assists: 1, rescued: 2}).xp, 83);
  assert.equal(careerRank({...flight, kills: 20, rescued: 30}).xp, 90);
});
