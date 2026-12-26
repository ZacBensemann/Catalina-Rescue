import { pacificMaps, type PacificMap } from '../world/PacificMaps.ts';
import { activeProfile, listProfiles, profileKey, profilesSessionOnly } from './Profiles.ts';

const modes = ['orangeSmoke', 'circuit', 'canyon'] as const;
const maps = Object.keys(pacificMaps) as PacificMap[];
type Mode = typeof modes[number];
type MapTimes = Partial<Record<PacificMap, number>>;
// Keep older v1 exports unchanged until this pilot completes a Canyon Run.
export type PersonalBests = {orangeSmoke:MapTimes; circuit:MapTimes; canyon?:MapTimes};

const times = new Map<string, number>();
const sessionOnly = new Set<string>();
const staged = new Map<string, string[]>();

function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function storageKey(mode: Mode, map: PacificMap, id: string) {
  // Lagoon predates the map selector. Keep its original unsuffixed keys.
  return profileKey('mayday.' + mode + '.best' + (map === 'lagoon' && mode!=='canyon' ? '' : '.' + map), id);
}

export function readBest(mode: Mode, map: PacificMap = 'lagoon', id = activeProfile().id): number | undefined {
  if (!modes.includes(mode) || !maps.includes(map)) return;
  const key = storageKey(mode, map, id);
  if (!sessionOnly.has(key)) {
    try {
      const seconds = Number(localStorage.getItem(key));
      if (validTime(seconds)) times.set(key, seconds);
      else times.delete(key);
    } catch { sessionOnly.add(key); }
  }
  return times.get(key);
}

function writeTime(key: string, seconds: number) {
  times.set(key, seconds);
  if (!profilesSessionOnly() && !sessionOnly.has(key)) {
    try {
      localStorage.setItem(key, String(seconds));
      return true;
    } catch { /* Keep the best in this tab. */ }
  }
  sessionOnly.add(key);
  return false;
}

export function recordBest(mode: Mode, map: PacificMap | undefined, seconds: number, id = activeProfile().id) {
  if (map === undefined) map = 'lagoon';
  if (!modes.includes(mode) || !maps.includes(map) || !validTime(seconds)) return;
  const previous = readBest(mode, map, id);
  if (previous !== undefined && previous <= seconds) return { best: previous, improved: false };
  writeTime(storageKey(mode, map, id), seconds);
  return { best: seconds, improved: true };
}

export function exportBests(id = activeProfile().id): PersonalBests {
  const result: PersonalBests = { orangeSmoke: {}, circuit: {} };
  for (const mode of modes) for (const map of maps) {
    const time = readBest(mode, map, id);
    if (time !== undefined) (result[mode] ??= {})[map] = time;
  }
  return result;
}

export function validateBests(data: unknown): PersonalBests {
  const result: PersonalBests = { orangeSmoke: {}, circuit: {} };
  if (data === undefined) return result; // Earlier backups omitted times.
  const invalid = new Error('Invalid personal best times in backup.');
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw invalid;
  for (const [mode, entries] of Object.entries(data)) {
    if (mode !== 'orangeSmoke' && mode !== 'circuit' && mode !== 'canyon') throw invalid;
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw invalid;
    for (const [map, time] of Object.entries(entries)) {
      if (!maps.includes(map as PacificMap) || !validTime(time)) throw invalid;
      (result[mode] ??= {})[map as PacificMap] = time;
    }
  }
  return result;
}

export function bestsSessionOnly(id = activeProfile().id): boolean {
  return modes.some(mode => maps.some(map => sessionOnly.has(storageKey(mode, map, id))));
}

export function importBests(data: unknown, id: string): void {
  const bests = validateBests(data);
  if (id === 'default' || !listProfiles().some(p => p.id === id) || staged.has(id) ||
      modes.some(mode => maps.some(map => readBest(mode, map, id) !== undefined))) {
    throw new Error('Restore personal bests into a new pilot profile.');
  }
  const written: string[] = [];
  staged.set(id, written);
  for (const mode of modes) for (const map of maps) {
    const time = bests[mode]?.[map];
    if (time === undefined) continue;
    const key = storageKey(mode, map, id);
    if (writeTime(key, time)) written.push(key);
  }
  if (bestsSessionOnly(id)) discardStagedBests(id);
}

export function discardStagedBests(id: string): void {
  const written = staged.get(id);
  if (!written) return;
  staged.delete(id);
  for (const key of written) {
    sessionOnly.add(key);
    try { localStorage.removeItem(key); }
    catch { /* Storage may have become unavailable while staging the pilot. */ }
  }
}
