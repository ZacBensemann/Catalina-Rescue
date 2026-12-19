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
let selected = 'stock';
let sessionOnly = false;

function unlocked(id: string, xp: number) {
  return liveries.find(item => item.id === id && Number.isFinite(xp) && xp >= item.xp);
}

export function getLivery(xp: number): Livery {
  if (!sessionOnly) {
    try { selected = localStorage.getItem(key) ?? 'stock'; }
    catch { sessionOnly = true; }
  }
  return unlocked(selected, xp) ?? liveries[0];
}

export function setLivery(id: string, xp: number): boolean {
  if (!unlocked(id, xp)) return false;
  selected = id;
  if (!sessionOnly) {
    try { localStorage.setItem(key, id); }
    catch { sessionOnly = true; }
  }
  return true;
}
