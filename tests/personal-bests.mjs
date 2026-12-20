import {after, test} from 'node:test';
import assert from 'node:assert/strict';

const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const rows = new Map([
  ['mayday.orangeSmoke.best', '65.75'],
  ['mayday.circuit.best.spires', '110.5'],
]);
Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
  getItem: key => rows.get(key) ?? null,
  setItem: (key, value) => rows.set(key, String(value)),
  removeItem: key => rows.delete(key),
}});
after(() => {
  if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
  else delete globalThis.localStorage;
});

const {activeProfile, createProfile, listProfiles, renameProfile, selectProfile} =
  await import('../src/game/Profiles.ts');
const {readBest, recordBest, exportBests, validateBests, importBests, bestsSessionOnly} =
  await import('../src/game/PersonalBests.ts');
const {serializeProfile, restoreProfile} = await import('../src/game/ProfileBackup.ts');

test('Rescue and circuit times stay separate by map and by pilot, including legacy saves', () => {
  selectProfile('default');
  assert.equal(readBest('orangeSmoke', undefined), 65.75);
  assert.equal(readBest('orangeSmoke', 'lagoon'), 65.75);
  assert.equal(readBest('circuit', 'spires'), 110.5);
  assert.equal(readBest('circuit', 'lagoon'), undefined);
  const pilot = createProfile('Tui');
  assert.equal(readBest('circuit', 'spires'), undefined);
  assert.deepEqual(recordBest('circuit', 'spires', 120), {best:120, improved:true});
  assert.deepEqual(recordBest('circuit', 'spires', 121), {best:120, improved:false});
  assert.deepEqual(recordBest('circuit', 'spires', 120), {best:120, improved:false});
  assert.deepEqual(recordBest('circuit', 'spires', 109.5), {best:109.5, improved:true});
  recordBest('orangeSmoke', 'spires', 74);
  recordBest('circuit', 'coral', 81);
  renameProfile('Pipit');
  assert.equal(readBest('orangeSmoke', 'spires'), 74);
  selectProfile('default');
  // Completing a run started by another pilot must use the launch identity.
  recordBest('circuit', 'reach', 95, pilot.id);
  assert.equal(readBest('circuit', 'reach'), undefined);
  assert.equal(readBest('circuit', 'spires'), 110.5);
  assert.deepEqual(exportBests(pilot.id), {
    orangeSmoke:{spires:74}, circuit:{spires:109.5, coral:81, reach:95},
  });
});

test('Backup restores both courses to a new pilot without sharing future improvements', () => {
  const original = createProfile('Skylark');
  recordBest('circuit', undefined, 101);
  recordBest('orangeSmoke', 'coral', 57.5);
  recordBest('circuit', 'fjord', 112);
  recordBest('circuit', 'rift', 93.5);
  const raw = serializeProfile();
  const backup = JSON.parse(raw);
  const expected = {orangeSmoke:{coral:57.5}, circuit:{lagoon:101,fjord:112,rift:93.5}};
  assert.deepEqual(backup.bests, expected);
  const copy = restoreProfile(raw);
  assert.notEqual(copy.id, original.id);
  assert.deepEqual(exportBests(), expected);
  recordBest('circuit', 'lagoon', 93);
  assert.equal(readBest('circuit', 'lagoon', original.id), 101);
  assert.equal(readBest('circuit', undefined, copy.id), 93);
  delete backup.bests;
  restoreProfile(JSON.stringify(backup));
  assert.deepEqual(exportBests(), {orangeSmoke:{}, circuit:{}});
});

test('Invalid times, courses and malformed backups leave existing pilots and records unchanged', () => {
  const pilot = createProfile('Kea');
  recordBest('circuit', 'lagoon', 120);
  const before = new Map(rows);
  const roster = listProfiles();
  const backup = JSON.parse(serializeProfile());
  for (const id of ['default', pilot.id, 'missing']) {
    assert.throws(() => importBests({circuit:{lagoon:1}}, id), /new pilot/);
  }
  for (const time of [0, -1, NaN, Infinity, '39', null]) {
    assert.equal(recordBest('circuit', 'lagoon', time), undefined);
    assert.throws(() => validateBests({circuit:{lagoon:time}}));
  }
  assert.equal(recordBest('unknown', 'lagoon', 1), undefined);
  assert.equal(recordBest('circuit', 'unknown', 1), undefined);
  for (const bests of [null, [], 'bad', {other:{}}, {circuit:[]}, {circuit:'bad'},
    {circuit:{lagoon:0}}, {orangeSmoke:{unknown:20}}, {orangeSmoke:{reach:-1}}]) {
    assert.throws(() => restoreProfile(JSON.stringify({...backup, bests})), /Invalid personal best/);
  }
  assert.deepEqual(activeProfile(), pilot);
  assert.deepEqual(listProfiles(), roster);
  assert.deepEqual(rows, before);
  assert.equal(readBest('circuit', 'lagoon'), 120);
});

test('A partial backup write keeps all times in memory and leaves no orphaned records', t => {
  createProfile('Gull');
  recordBest('orangeSmoke', 'lagoon', 53);
  recordBest('circuit', 'reach', 91);
  const raw = serializeProfile();
  const before = new Map(rows);
  const save = localStorage.setItem;
  t.after(() => { localStorage.setItem = save; });
  localStorage.setItem = (key, value) => {
    if (key.startsWith('mayday.circuit.best.reach.')) throw Error('Quota exceeded');
    save(key, value);
  };
  const restored = restoreProfile(raw);
  assert.equal(bestsSessionOnly(restored.id), true);
  assert.deepEqual(exportBests(restored.id), {orangeSmoke:{lagoon:53}, circuit:{reach:91}});
  assert.deepEqual(rows, before);
});
