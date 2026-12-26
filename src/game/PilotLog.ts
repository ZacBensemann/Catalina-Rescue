import {activeProfile, listProfiles, profileKey, profilesSessionOnly} from './Profiles.ts';
import {careerRank, type CareerChange} from './Career.ts';
import {mergeService, normalizeService, type ServiceRecord} from './ServiceRecord.ts';

export type FlightRecord = {
  aircraft: string;
  mode: string;
  seconds: number;
  score: number;
  kills: number;
  /** Personal Flag Run captures. Older flights have no capture count. */
  captures?: number;
  assists: number;
  deaths: number;
  rescued: number;
  result: string;
  /** Flight end time in Unix milliseconds. */
  at: number;
  /** Arena UUID and public scoreboard ID. Never store the join code or return ticket. */
  match?: string;
  service?: ServiceRecord;
};

const key = 'mayday.pilotLog.v1';
// Only evicted flights live here. Existing v1 logs count immediately without
// a migration write, and a rejoin can still replace its recent partial result.
const archiveKey = 'mayday.pilotArchive.v1';
const limit = 100;
const empty = { flights: 0, seconds: 0, score: 0, kills: 0, assists: 0, deaths: 0, rescued: 0, bestKills: 0 };
export type Career = typeof empty & {service?: ServiceRecord};
type LogState = {rows: FlightRecord[], archived: Career, sessionOnly: boolean};
const logs = new Map<string, LogState>();
const staged = new Set<string>();

function addFlight(totals: Career, row: FlightRecord): Career {
  const service = mergeService(totals.service, row.service);
  return {
    flights: totals.flights + 1,
    seconds: totals.seconds + row.seconds,
    score: totals.score + row.score,
    kills: totals.kills + row.kills,
    assists: totals.assists + row.assists,
    deaths: totals.deaths + row.deaths,
    rescued: totals.rescued + row.rescued,
    bestKills: Math.max(totals.bestKills, row.kills),
    ...(service && {service}),
  };
}

function readJSON(name: string): unknown {
  const data = localStorage.getItem(name);
  if (!data) return;
  try { return JSON.parse(data); }
  catch { return; }
}

function parseArchive(data: unknown): Career | undefined {
  if (!data || typeof data !== 'object') return;
  const { flights, seconds, score, kills, assists, deaths, rescued, bestKills, service } = data as Career;
  if (![flights, kills, assists, deaths, rescued, bestKills].every(n => Number.isSafeInteger(n) && n >= 0)
    || bestKills > kills || !Number.isFinite(seconds) || seconds < 0 || !Number.isFinite(score)) return;
  if (!flights && (seconds || score || kills || assists || deaths || rescued || service !== undefined)) return;
  const archive: Career = { flights, seconds, score, kills, assists, deaths, rescued, bestKills };
  if (service !== undefined) {
    archive.service = normalizeService(service);
    if (!archive.service) return;
  }
  return archive;
}

function label(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 100 && value.trim().length > 0;
}

function normalize(value: unknown): FlightRecord | undefined {
  if (!value || typeof value !== 'object') return;
  const { aircraft, mode, seconds, score, kills, captures, assists, deaths, rescued, result, at } = value as FlightRecord;
  if (!label(aircraft) || !label(mode) || !label(result)) return;
  if (!Number.isSafeInteger(at) || at < 0 || at > 8.64e15) return;
  if (!Number.isFinite(seconds) || seconds < 0 || !Number.isFinite(score)) return;
  if (![kills, assists, deaths, rescued].every(n => Number.isSafeInteger(n) && n >= 0)) return;
  const flight: FlightRecord = { aircraft, mode, seconds, score, kills, assists, deaths, rescued, result, at };
  const service = (value as FlightRecord).service;
  if (service !== undefined) {
    flight.service = normalizeService(service);
    if (!flight.service) return;
  }
  if (captures !== undefined) {
    if (!Number.isSafeInteger(captures) || captures < 0) return;
    flight.captures = captures;
  }
  const match = (value as FlightRecord).match;
  if (typeof match === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}:(?:[0-9a-f]{12}){1,2}$/.test(match)) {
    flight.match = match;
  }
  return flight;
}

const newestFirst = (a: FlightRecord, b: FlightRecord) => b.at - a.at;

function load(id: string): LogState {
  let log = logs.get(id);
  if (!log) {
    log = {rows: [], archived: empty, sessionOnly: false};
    logs.set(id, log);
  }
  if (!log.sessionOnly) {
    try {
      const data = readJSON(profileKey(key, id));
      const history = parseArchive(readJSON(profileKey(archiveKey, id))) ?? empty;
      log.rows = Array.isArray(data)
        ? data.map(normalize).filter(row => row !== undefined).sort(newestFirst).slice(0, limit)
        : [];
      log.archived = history;
      // A quota failure can block the pilot list while older logs remain
      // readable. Load that history first, then keep edits in this tab.
      log.sessionOnly = profilesSessionOnly();
    } catch {
      // Never overwrite data we couldn't access.
      log.sessionOnly = true;
    }
  }
  return log;
}

// Reads and exports must not expose the in-memory award lists on quota failure.
function copyRecord<T extends {service?: ServiceRecord}>(row: T): T {
  return row.service ? {...row, service: normalizeService(row.service)} : {...row};
}

export function readFlights(id = activeProfile().id): FlightRecord[] {
  return load(id).rows.map(copyRecord);
}

function totals({rows, archived}: Pick<LogState,'rows'|'archived'>): Career {
  // A restored archive can be the entire history. Derive distance awards
  // even when there are no recent flights to fold into it.
  const start = {...archived};
  if (archived.service) start.service = mergeService(archived.service);
  return rows.reduce(addFlight, start);
}

export function readCareer(id = activeProfile().id): Career {
  return totals(load(id));
}

export function logSessionOnly(id = activeProfile().id): boolean {
  return load(id).sessionOnly;
}

type BackupLog = {flights: FlightRecord[], archived: Career};

export function exportLog(id = activeProfile().id): BackupLog {
  const {rows, archived} = load(id);
  // Arena references only support local reconnects. Keep them off portable copies.
  return {flights: rows.map(({match, ...row}) => copyRecord(row)), archived: copyRecord(archived)};
}

export function logCareer(log: BackupLog): Career {
  return totals({rows: log.flights, archived: log.archived});
}

// Local recovery skips damaged rows. A backup, by contrast, must be complete
// and self-consistent before a new profile is created or any data is written.
function parseLog(data: unknown) {
  const invalid = new Error('Choose a valid pilot logbook backup.');
  if (!data || typeof data !== 'object' || Object.keys(data).length !== 2) throw invalid;
  const {flights, archived} = data as BackupLog;
  const history = parseArchive(archived);
  if (!Array.isArray(flights) || flights.length > limit || !history ||
      Object.keys(archived).length !== Object.keys(history).length ||
      history.bestKills * history.flights < history.kills) throw invalid;
  const rows: FlightRecord[] = [];
  const matches = new Set<string>();
  for (const raw of flights) {
    const row = normalize(raw);
    if (!row || Object.keys(raw).length !== Object.keys(row).length ||
        [row.aircraft,row.mode,row.result].some(text => /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(text))) throw invalid;
    if (row.match) {
      if (matches.has(row.match)) throw invalid;
      matches.add(row.match);
      delete row.match;
    }
    rows.push(row);
  }
  const total = rows.reduce(addFlight, history);
  if (!parseArchive(total) || total.seconds > Number.MAX_SAFE_INTEGER ||
      Math.abs(total.score) > Number.MAX_SAFE_INTEGER) throw invalid;
  return {rows: rows.sort(newestFirst), archived: history};
}

export function validateLog(data: unknown): BackupLog {
  const {rows, archived} = parseLog(data);
  return {flights: rows, archived};
}

export function importLog(data: unknown, id: string): void {
  const parsed = parseLog(data);
  const existing = logs.get(id);
  const occupied = new Error('Import into a new pilot profile to preserve existing flights.');
  if (id === 'default' || !listProfiles().some(p => p.id === id) ||
      existing?.rows.length || existing?.archived.flights) throw occupied;
  const logKey = profileKey(key, id), totalsKey = profileKey(archiveKey, id);
  let sessionOnly = profilesSessionOnly() || !!existing?.sessionOnly;
  let saved = false;
  try {
    saved = localStorage.getItem(logKey) !== null || localStorage.getItem(totalsKey) !== null;
  } catch { sessionOnly = true; }
  if (saved) throw occupied;
  if (!sessionOnly) {
    try {
      localStorage.setItem(logKey, JSON.stringify(parsed.rows));
      if (parsed.archived.flights) {
        try { localStorage.setItem(totalsKey, JSON.stringify(parsed.archived)); }
        catch {
          // Never leave a partial career on disk after a quota failure.
          sessionOnly = true;
          localStorage.removeItem(logKey);
        }
      }
    } catch { sessionOnly = true; }
  }
  logs.set(id, {...parsed, sessionOnly});
  // Only a synchronous backup restore can roll back these just-written keys.
  if (!sessionOnly) {
    staged.add(id);
    queueMicrotask(() => staged.delete(id));
  }
}

export function discardStagedLog(id: string): void {
  if (!staged.delete(id)) return;
  const log = logs.get(id)!;
  log.sessionOnly = true;
  try {
    localStorage.removeItem(profileKey(key, id));
    if (log.archived.flights) localStorage.removeItem(profileKey(archiveKey, id));
  } catch { /* Storage became unavailable. Keep the imported career in this tab. */ }
}

export function recordFlight(row: FlightRecord, id = activeProfile().id): CareerChange | undefined {
  const flight = normalize(row);
  if (!flight) return;
  const log = load(id);
  const rows = log.rows.slice();
  if (flight.match) {
    const index = rows.findIndex(r => r.match === flight.match);
    if (index !== -1) {
      // Combat stats come from the cumulative scoreboard. Flight time and
      // locally observed service metrics cover only this connection.
      const prior = rows[index];
      if (prior.result !== 'Departed' || (flight.result === 'Departed' && flight.at <= prior.at)) return;
      flight.seconds += prior.seconds;
      const service = mergeService(prior.service, flight.service);
      if (service) flight.service = service;
      rows.splice(index, 1);
    }
  }
  // Compare the same log before and after the merge. A resumed flight may
  // already have earned part of its XP from a previous connection.
  const before = totals(log);
  const previous = log.rows;
  log.rows = [flight, ...rows].sort(newestFirst);
  // A delayed result can itself be the evicted row.
  const evicted = log.rows.length > limit ? log.rows.pop() : undefined;
  if (evicted) log.archived = addFlight(log.archived, evicted);
  persistFlight(log, id, previous, evicted);
  const after = totals(log);
  const change: CareerChange = {before: careerRank(before), after: careerRank(after), sessionOnly: log.sessionOnly};
  const earned = after.service?.awards?.filter(id => !before.service?.awards?.includes(id));
  if (earned?.length) change.newAwards = earned;
  return change;
}

function persistFlight(log: LogState, id: string, previous: FlightRecord[], evicted?: FlightRecord): void {
  if (log.sessionOnly) return;
  const storageKey = profileKey(key, id);
  try {
    localStorage.setItem(storageKey, JSON.stringify(log.rows));
    if (evicted) {
      try { localStorage.setItem(profileKey(archiveKey, id), JSON.stringify(log.archived)); }
      catch {
        // Storage may fill between writes. Keep the original history on
        // disk and this flight in memory, as for a failed first write.
        log.sessionOnly = true;
        localStorage.setItem(storageKey, JSON.stringify(previous));
      }
    }
  } catch {
    log.sessionOnly = true;
  }
}
