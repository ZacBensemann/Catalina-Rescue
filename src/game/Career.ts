import type { readCareer } from './PilotLog';

const ranks = [
  [0, 'Cadet'],
  [30, 'Pilot'],
  [120, 'Senior Pilot'],
  [360, 'Flight Lead'],
  [900, 'Squadron Lead'],
  [1800, 'Wing Commander'],
  [3600, 'Group Captain'],
  [7200, 'Air Marshal'],
] as const;

export type CareerRank = {
  title: string;
  xp: number;
  nextTitle: string | null;
  nextXp: number | null;
  progress: number;
};

/** Cosmetic only. Even a pilot who never fires a shot can reach every rank. */
export function careerRank(totals: ReturnType<typeof readCareer>): CareerRank {
  // Aggregate time before rounding so short flights count without rewarding restarts.
  // Match score already includes kills and assists, so don't count it twice.
  const base = Math.floor(totals.seconds / 10);
  const bonus = totals.kills * 3 + totals.assists * 2 + totals.rescued * 6;
  const xp = base + Math.min(bonus, Math.floor(base / 2));
  let index = 0;
  while (index + 1 < ranks.length && xp >= ranks[index + 1][0]) index++;
  const [start, title] = ranks[index];
  const next = ranks[index + 1];
  return {
    title, xp,
    nextTitle: next?.[1] ?? null,
    nextXp: next?.[0] ?? null,
    progress: next ? (xp - start) / (next[0] - start) : 1,
  };
}
