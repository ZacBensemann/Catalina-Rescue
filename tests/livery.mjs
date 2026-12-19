import test from 'node:test';
import assert from 'node:assert/strict';

const key = 'mayday.livery.v1';
let instance = 0;
const reload = () => import('../src/game/Livery.ts?instance=' + ++instance);

function storage() {
  const data = new Map();
  globalThis.localStorage = {
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
  return data;
}

test('Stock is the default and both starter liveries persist by raw ID', async () => {
  const data = storage();
  const log = await reload();
  assert.equal(log.getLivery(0).id, 'stock');
  for (const id of ['rescue', 'stock']) {
    assert.equal(log.setLivery(id, 0), true);
    assert.equal(data.get(key), id);
    assert.equal((await reload()).getLivery(0).id, id);
  }
});

test('Rank paint unlocks at the exact threshold and invalid choices leave the last selection intact', async () => {
  const data = storage();
  const {getLivery, setLivery} = await reload();
  for (const [id, xp] of [['lagoon', 30], ['night', 120]]) {
    setLivery('rescue', 0);
    assert.equal(setLivery(id, xp - 1), false);
    assert.equal(data.get(key), 'rescue');
    assert.equal(setLivery(id, xp), true);
    assert.equal(setLivery('unknown', xp), false);
    assert.equal(getLivery(xp).id, id);
    assert.equal(getLivery(xp - 1).id, 'stock');
    assert.equal(getLivery(Infinity).id, 'stock');
  }
  data.set(key, 'unknown');
  assert.equal(getLivery(7200).id, 'stock');
});

test('Disabled storage and failed writes keep paint available during the session', async () => {
  for (const failRead of [true, false]) {
    const data = storage();
    data.set(key, 'stock');
    if (failRead) globalThis.localStorage.getItem = () => { throw Error('Denied'); };
    globalThis.localStorage.setItem = () => { throw Error('Quota'); };
    const {getLivery, setLivery} = await reload();
    assert.equal(getLivery(120).id, 'stock');
    assert.equal(setLivery('night', 120), true);
    assert.equal(getLivery(120).id, 'night');
    assert.equal(getLivery(0).id, 'stock');
    assert.equal(data.get(key), 'stock');
  }
});
