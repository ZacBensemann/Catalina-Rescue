import {profileKey, profilesSessionOnly} from './Profiles.ts';

export type Livery = {
  id: string;
  name: string;
  xp: number;
  primary: number;
  accent: number;
};

// Stock leaves each aircraft's original paint intact. Its colours are for the swatch.
export const liveries: Livery[] = [
  {id: 'stock',  name: 'Stock',  xp: 0,   primary: 0x667686, accent: 0xdce2e6},
  {id: 'rescue', name: 'Rescue', xp: 0,   primary: 0xf45c18, accent: 0xfff4d6},
  {id: 'lagoon', name: 'Lagoon', xp: 30,  primary: 0x075b62, accent: 0xffc143},
  {id: 'night',  name: 'Night',  xp: 120, primary: 0x132348, accent: 0xf23936},
];

const key = 'mayday.livery.v1';
const selections = new Map<string, string>();
const sessionOnly = new Set<string>();

export function liverySessionOnly(pilotId?: string): boolean {
  return sessionOnly.has(profileKey(key, pilotId));
}

// A new import may have saved paint before the rest of its data failed.
// Keep its in-memory selection, but never remove the original pilot's key.
export function discardStagedLivery(pilotId:string):void {
  if (!pilotId || pilotId === 'default') return;
  const storageKey = profileKey(key, pilotId);
  sessionOnly.add(storageKey);
  try { localStorage.removeItem(storageKey); }
  catch { /* Storage may have been disabled during import. */ }
}

function unlocked(id: string, xp: number) {
  return liveries.find(item => item.id === id && Number.isFinite(xp) && xp >= item.xp);
}

export function getLivery(xp: number, pilotId?: string): Livery {
  const storageKey = profileKey(key, pilotId);
  if (!sessionOnly.has(storageKey)) {
    try { selections.set(storageKey, localStorage.getItem(storageKey) ?? 'stock'); }
    catch { sessionOnly.add(storageKey); }
  }
  return unlocked(selections.get(storageKey) ?? 'stock', xp) ?? liveries[0];
}

export function setLivery(id: string, xp: number, pilotId?: string): boolean {
  if (!unlocked(id, xp)) return false;
  const storageKey = profileKey(key, pilotId);
  selections.set(storageKey, id);
  if (profilesSessionOnly()) sessionOnly.add(storageKey);
  if (!sessionOnly.has(storageKey)) {
    try { localStorage.setItem(storageKey, id); }
    catch { sessionOnly.add(storageKey); }
  }
  return true;
}
