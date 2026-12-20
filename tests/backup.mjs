import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBackup} from '../server/backup.mjs';

// Generate the wire format through the same code as the browser download.
// Install fake storage before Profiles.ts reads the active pilot at import time.
const rows = new Map();
Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
  getItem: key => rows.get(key) ?? null,
  setItem: (key, value) => rows.set(key, String(value)),
  removeItem: key => rows.delete(key),
}});
const {serializeProfile, restoreProfile} = await import('../src/game/ProfileBackup.ts');
const {createProfile} = await import('../src/game/Profiles.ts');
const {readPilotKit, savePilotKit} = await import('../src/game/PilotKit.ts');
const {recordFlight, readCareer} = await import('../src/game/PilotLog.ts');
const {recordBest, exportBests} = await import('../src/game/PersonalBests.ts');
const {getLivery, setLivery} = await import('../src/game/Livery.ts');
const {careerRank} = await import('../src/game/Career.ts');

const flight = {
  aircraft:'PBY Catalina', mode:'Team Deathmatch', at:1800000000000, result:'Victory',
  seconds:10.5, score:1250, kills:1, assists:1, deaths:0, rescued:0,
};
const match = 'e4d9834b-61d2-49c4-af3b-69c2aed5c780:abcdef123456';
const empty = JSON.parse(serializeProfile());

test('current browser saves survive server validation and restore with career, paint and map times', () => {
  const pilot = createProfile('Élan Pacific');
  for (let i=0; i<100; i++) recordFlight({...flight, at:flight.at+i});
  recordFlight({...flight, at:flight.at+100, match});
  recordBest('orangeSmoke','lagoon',17.625);
  recordBest('circuit','coral',82.75);
  recordBest('orangeSmoke','fjord',69.5);
  recordBest('circuit','rift',101.75);
  const career = readCareer();
  const {xp} = careerRank(career);
  assert.equal(setLivery('night', xp), true);
  const raw = serializeProfile();
  assert.ok(!raw.includes(pilot.id) && !raw.includes(match));
  const save = JSON.parse(raw);
  assert.equal(save.log.flights.length, 100);
  assert.equal(save.log.archived.flights, 1);
  assert.deepEqual(save.bests, {orangeSmoke:{lagoon:17.625,fjord:69.5}, circuit:{coral:82.75,rift:101.75}});
  const clean = validateBackup(save);
  assert.deepEqual(clean, save);
  const copy = restoreProfile(JSON.stringify(clean));
  assert.notEqual(copy.id, pilot.id);
  assert.deepEqual(readCareer(), career);
  assert.deepEqual(exportBests(), save.bests);
  assert.equal(getLivery(xp).id, 'night');
});

test('legacy v1 saves without bests and partial times remain restorable', () => {
  assert.equal(Object.hasOwn(empty,'kit'), false);
  assert.deepEqual(validateBackup(empty), empty);
  const legacy = {format:'mayday.pilot', version:1, name:'First Flight', livery:'rescue',
    log:{archived:empty.log.archived, flights:[{...flight, score:-5}]}};
  const clean = validateBackup(legacy);
  assert.deepEqual(clean, legacy);
  restoreProfile(JSON.stringify(clean));
  assert.deepEqual(JSON.parse(serializeProfile()), legacy);
  const partial = validateBackup({...legacy, bests:{circuit:{reach:61}}});
  assert.deepEqual(partial.bests, {orangeSmoke:{}, circuit:{reach:61}});
});

test('v1 transfers only the selected aircraft and weapon, omitting the stock pair', () => {
  createProfile('Pacific Flight');
  for (const model of ['catalina','spitfire','zero','corsair','mustang','mitchell']) {
    for (const weapon of ['fifty_cal','autocannon','heavy']) {
      const kit = {model, weapon};
      const stock = model === 'catalina' && weapon === 'fifty_cal';
      savePilotKit(model, weapon);
      const exported = JSON.parse(serializeProfile());
      assert.equal(Object.hasOwn(exported,'kit'), !stock);
      if (!stock) assert.deepEqual(exported.kit, kit);
      const extra = {...exported, kit:{...kit, localBoost:true, room:'private'}};
      assert.deepEqual(validateBackup(extra), exported);
    }
  }
  const saved = validateBackup(JSON.parse(serializeProfile()));
  savePilotKit('catalina','fifty_cal');
  restoreProfile(JSON.stringify(saved));
  assert.deepEqual(readPilotKit(), {model:'mitchell', weapon:'heavy'});
  restoreProfile(JSON.stringify({...saved, kit:{model:'zero', weapon:'heavy', localBoost:true}}));
  assert.deepEqual(JSON.parse(serializeProfile()).kit, {model:'zero', weapon:'heavy'});
  restoreProfile(JSON.stringify(empty));
  assert.deepEqual(readPilotKit(), {model:'catalina', weapon:'fifty_cal'});
  assert.equal(Object.hasOwn(JSON.parse(serializeProfile()),'kit'), false);
});

test('malformed v1 kits fail on server and client before creating a pilot', () => {
  const before = new Map(rows);
  for (const kit of [null, [], 'spitfire', {}, {weapon:'heavy'}, {model:'zero'},
    {model:'cessna',weapon:'heavy'}, {model:'mitchell',weapon:'flak'},
    {model:['mustang'],weapon:'heavy'}, {model:'zero',weapon:['heavy']},
    {model:'constructor',weapon:'heavy'}, {model:'catalina',weapon:'constructor'}]) {
    const invalid = {...empty, kit};
    assert.throws(()=>validateBackup(invalid), /Invalid pilot backup/);
    assert.throws(()=>restoreProfile(JSON.stringify(invalid)));
    assert.deepEqual(rows, before);
  }
});

test('only portable fields survive at every level, with normalized text and newest flight first', () => {
  const latest = {...flight, at:flight.at+1};
  const input = {...empty, name:'   E\u0301lan   Pacific ', id:'local', network:{room:'sample'},
    log:{profileId:'local', archived:{...empty.log.archived, account:'local'},
      flights:[{...flight, match, mode:'Team   Deathmatch'}, {...latest, ticket:'sample'}]}};
  assert.deepEqual(validateBackup(input), {...empty, name:'Élan Pacific',
    log:{archived:empty.log.archived, flights:[latest, flight]}});
});

test('invalid saves are rejected before storage', () => {
  const history = {...empty.log.archived, flights:1, kills:1, bestKills:1};
  const log = {...empty.log, flights:[flight]};
  const invalid = [
    null, [], {...empty, format:'other'}, {...empty, version:2}, {...empty, log:null},
    ...['', 'a'.repeat(25), 'Pilot\nTwo', '\u202ePilot'].map(name=>({...empty, name})),
    ...['unknown', 'lagoon', 'night'].map(livery=>({...empty, livery})),
    ...[null, {race:{}}, {circuit:{other:2}}, {orangeSmoke:{lagoon:0}}, {circuit:{reach:'2'}}]
      .map(bests=>({...empty, bests})),
    {...empty, log:{...log, flights:Array(101).fill(flight)}},
    ...[{seconds:-1}, {score:Infinity}, {at:8.64e15+1}, {kills:0.5}, {deaths:-1}, {result:' '}]
      .map(fields=>({...empty, log:{...log, flights:[{...flight, ...fields}]}})),
    ...[{flights:0}, {bestKills:2}, {bestKills:0}, {flights:Number.MAX_SAFE_INTEGER},
      {seconds:Number.MAX_SAFE_INTEGER}, {score:Number.MAX_SAFE_INTEGER}]
      .map(fields=>({...empty, log:{...log, archived:{...history, ...fields}}})),
  ];
  for (const [i, data] of invalid.entries()) {
    assert.throws(()=>validateBackup(data), /Invalid pilot backup/, 'case '+i);
  }
});
