import test from 'node:test';
import assert from 'node:assert/strict';

const key = 'mayday.pilotLog.v1';
const flight = {
  aircraft: 'Catalina', mode: 'Dogfight', seconds: 43.5, score: 1250,
  kills: 1, assists: 1, deaths: 0, rescued: 0, result: 'Victory', at: 1800000000000,
};

// Each new module instance starts with an empty in-memory cache, like a reload.
let instance = 0;
const reload = () => import('../src/game/PilotLog.ts?instance=' + ++instance);

function storage(initial) {
  const rows = new Map();
  if (initial !== undefined) rows.set(key, initial);
  globalThis.localStorage = {
    getItem: k => rows.get(k) ?? null,
    setItem: (k, value) => rows.set(k, String(value)),
  };
  return rows;
}

test('Flight log survives reload, retains the newest 100 flights and stores only flight statistics', async () => {
  const rows = storage();
  const log = await reload();
  for (let i = 0; i < 101; i++) {
    log.recordFlight({...flight, at: flight.at + i, roomCode: '12345'});
  }
  log.recordFlight({...flight, at: flight.at - 1});
  const expected = Array.from({length: 100}, (_, i) => ({...flight, at: flight.at + 100 - i}));
  assert.deepEqual(JSON.parse(rows.get(key)), expected);
  assert.deepEqual((await reload()).readFlights(), expected);
});

test('Malformed storage is recoverable and mixed logs retain valid rows only', async () => {
  const rows = storage('{');
  const log = await reload();
  assert.deepEqual(log.readFlights(), []);
  log.recordFlight(flight);
  assert.deepEqual((await reload()).readFlights(), [flight]);
  rows.set(key, JSON.stringify({unexpected: true}));
  assert.deepEqual(log.readFlights(), []);
  const invalid = [{aircraft: '  '}, {result: 3}, {mode: 'x'.repeat(101)}, {seconds: -1},
    {score: Infinity}, {at: 9e15}, {kills: 1.5}, {assists: -1}, {deaths: '1'}, {rescued: null}]
    .map(fields => ({...flight, ...fields}));
  rows.set(key, JSON.stringify([null, ...invalid, flight]));
  assert.deepEqual(log.readFlights(), [flight]);
  const before = rows.get(key);
  for (const row of invalid) log.recordFlight(row);
  assert.equal(rows.get(key), before);
});

test('Arena reconnect replaces cumulative stats, keeps flight time and isolates rematches and other pilots', async () => {
  storage();
  const log = await reload();
  const match = 'e4d9834b-61d2-49c4-af3b-69c2aed5c780:abcdef123456';
  log.recordFlight({...flight, match, result:'Departed'});
  const other = {...flight, match:match + '000000000000', at:flight.at + 1};
  log.recordFlight(other);
  const restored = await reload();
  const final = {...flight, match, at:flight.at + 2, seconds:15, kills:2, score:2250};
  restored.recordFlight(final);
  restored.recordFlight({...final, result:'Departed'});
  const rematch = {...flight, match:match.replace('e4d9', '1111'), at:flight.at + 3};
  restored.recordFlight(rematch);
  assert.deepEqual(restored.readFlights(), [rematch, {...final, seconds:58.5}, other]);
});

test('The match reference cannot contain a room code or reconnect ticket', async () => {
  storage();
  const log = await reload();
  log.recordFlight({...flight, match:'12345'});
  log.recordFlight({...flight, match:'e4d9834b-61d2-49c4-af3b-69c2aed5c780:' + 'a'.repeat(48)});
  assert.deepEqual(log.readFlights(), [flight, flight]);
});

test('Blocked storage reads preserve cached flights and never overwrite inaccessible data', async () => {
  const rows = storage(JSON.stringify([flight]));
  const log = await reload();
  assert.deepEqual(log.readFlights(), [flight]);
  localStorage.getItem = () => { throw new Error('Storage denied'); };
  const next = {...flight, at: flight.at + 1};
  log.recordFlight(next);
  assert.deepEqual(log.readFlights(), [next, flight]);
  assert.deepEqual(JSON.parse(rows.get(key)), [flight]);
});

test('Quota failure keeps new flights in session memory without allowing callers to mutate them', async () => {
  storage(JSON.stringify([flight]));
  localStorage.setItem = () => { throw new Error('Quota exceeded'); };
  const log = await reload();
  const next = {...flight, at: flight.at + 1};
  const last = {...flight, at: flight.at + 2};
  log.recordFlight(next);
  log.recordFlight(last);
  log.readFlights()[0].score = 0;
  assert.deepEqual(log.readFlights(), [last, next, flight]);
  assert.deepEqual((await reload()).readFlights(), [flight]);
});
