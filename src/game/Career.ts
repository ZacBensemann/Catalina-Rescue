import type { Career } from './PilotLog';
import type { AwardId } from './ServiceRecord.ts';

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

export type CareerChange = {
  before: CareerRank;
  after: CareerRank;
  sessionOnly: boolean;
  newAwards?: AwardId[];
};

/** Even a pilot who never fires a shot can reach every rank. */
export function careerRank(totals: Career): CareerRank {
  // Round only the cumulative clock to milliseconds. Fractional frame times
  // can otherwise leave a completed 300-second flight just short of Pilot.
  // Match score already includes kills and assists, so don't count it twice.
  const base = Math.floor(Math.round(totals.seconds * 1000) / 10000);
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
