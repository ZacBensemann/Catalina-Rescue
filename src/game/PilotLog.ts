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
const limit = 100;
let session: FlightRecord[] = [];
let sessionOnly = false;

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

function latest(rows: FlightRecord[]): FlightRecord[] {
  return rows.sort((a, b) => b.at - a.at).slice(0, limit);
}

export function readFlights(): FlightRecord[] {
  if (!sessionOnly) {
    try {
      const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      session = Array.isArray(data) ? latest(data.map(normalize).filter(row => row !== undefined)) : [];
    } catch (error) {
      // Corrupt JSON can be replaced. Never overwrite a log we couldn't access.
      if (error instanceof SyntaxError) session = [];
      else sessionOnly = true;
    }
  }
  return session.map(row => ({ ...row }));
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
  session = latest([flight, ...rows]);
  if (sessionOnly) return;
  try {
    localStorage.setItem(key, JSON.stringify(session));
  } catch {
    sessionOnly = true;
  }
}
