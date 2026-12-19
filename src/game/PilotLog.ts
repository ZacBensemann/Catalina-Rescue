export type FlightRecord = {
  aircraft: string;
  mode: string;
  seconds: number;
  score: number;
  kills: number;
  assists: number;
  deaths: number;
  rescued: number;
  result: string;
  /** Flight end time in Unix milliseconds. */
  at: number;
  /** Arena UUID and public scoreboard ID. Never store the join code or return ticket. */
  match?: string;
};

const key = 'mayday.pilotLog.v1';
// Only evicted flights live here. Existing v1 logs count immediately without
// a migration write, and a rejoin can still replace its recent partial result.
const archiveKey = 'mayday.pilotArchive.v1';
const limit = 100;
let session: FlightRecord[] = [];
let sessionOnly = false;
const empty = { flights: 0, seconds: 0, score: 0, kills: 0, assists: 0, deaths: 0, rescued: 0, bestKills: 0 };
export type Career = typeof empty;
let archived = empty;

function addFlight(totals: Career, row: FlightRecord): Career {
  return {
    flights: totals.flights + 1,
    seconds: totals.seconds + row.seconds,
    score: totals.score + row.score,
    kills: totals.kills + row.kills,
    assists: totals.assists + row.assists,
    deaths: totals.deaths + row.deaths,
    rescued: totals.rescued + row.rescued,
    bestKills: Math.max(totals.bestKills, row.kills),
  };
}

function readJSON(name: string): unknown {
  const data = localStorage.getItem(name);
  if (!data) return;
  try { return JSON.parse(data); }
  catch { return; }
}

function readArchive(): Career {
  const data = readJSON(archiveKey);
  if (!data || typeof data !== 'object') return empty;
  const { flights, seconds, score, kills, assists, deaths, rescued, bestKills } = data as Career;
  if (![flights, kills, assists, deaths, rescued, bestKills].every(n => Number.isSafeInteger(n) && n >= 0)
    || !flights || bestKills > kills || !Number.isFinite(seconds) || seconds < 0 || !Number.isFinite(score)) return empty;
  return { flights, seconds, score, kills, assists, deaths, rescued, bestKills };
}

function label(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 100 && value.trim().length > 0;
}

function normalize(value: unknown): FlightRecord | undefined {
  if (!value || typeof value !== 'object') return;
  const { aircraft, mode, seconds, score, kills, assists, deaths, rescued, result, at } = value as FlightRecord;
  if (!label(aircraft) || !label(mode) || !label(result)) return;
  if (!Number.isSafeInteger(at) || at < 0 || at > 8.64e15) return;
  if (!Number.isFinite(seconds) || seconds < 0 || !Number.isFinite(score)) return;
  if (![kills, assists, deaths, rescued].every(n => Number.isSafeInteger(n) && n >= 0)) return;
  const flight: FlightRecord = { aircraft, mode, seconds, score, kills, assists, deaths, rescued, result, at };
  const match = (value as FlightRecord).match;
  if (typeof match === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}:(?:[0-9a-f]{12}){1,2}$/.test(match)) {
    flight.match = match;
  }
  return flight;
}

const newestFirst = (a: FlightRecord, b: FlightRecord) => b.at - a.at;

export function readFlights(): FlightRecord[] {
  if (!sessionOnly) {
    try {
      const data = readJSON(key);
      const history = readArchive();
      session = Array.isArray(data)
        ? data.map(normalize).filter(row => row !== undefined).sort(newestFirst).slice(0, limit)
        : [];
      archived = history;
    } catch {
      // Never overwrite data we couldn't access.
      sessionOnly = true;
    }
  }
  return session.map(row => ({ ...row }));
}

export function readCareer(): Career {
  const rows = readFlights();
  return rows.reduce(addFlight, { ...archived });
}

export function recordFlight(row: FlightRecord): void {
  const flight = normalize(row);
  if (!flight) return;
  const rows = readFlights();
  if (flight.match) {
    const index = rows.findIndex(r => r.match === flight.match);
    if (index !== -1) {
      // The relay restores cumulative stats. Only local time is per connection.
      if (rows[index].result !== 'Departed') return;
      flight.seconds += rows[index].seconds;
      rows.splice(index, 1);
    }
  }
  const previous = session;
  session = [flight, ...rows].sort(newestFirst);
  // A delayed result can itself be the evicted row.
  const evicted = session.length > limit ? session.pop() : undefined;
  if (evicted) archived = addFlight(archived, evicted);
  if (sessionOnly) return;
  try {
    localStorage.setItem(key, JSON.stringify(session));
    if (evicted) {
      try { localStorage.setItem(archiveKey, JSON.stringify(archived)); }
      catch {
        // Storage may fill between writes. Keep the original history on
        // disk and this flight in memory, as for a failed first write.
        sessionOnly = true;
        localStorage.setItem(key, JSON.stringify(previous));
      }
    }
  } catch {
    sessionOnly = true;
  }
}
