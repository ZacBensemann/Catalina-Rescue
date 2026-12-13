import type { CrewRole, Difficulty, WeatherPreset } from '../types';
import type { CoopCrewSystem, CrewStats, Vec3Like } from './CoopCrewSystem';

/**
 * MissionDirector — orchestrates the 3-act WWII Pacific sortie and computes
 * the post-mission medals / crew MVP awards.
 *
 *   Act I   — SEARCH & PATROL      launch from the Seaplane Tender, recon smoke + scouts
 *   Act II  — RESCUE UNDER FIRE    escalation: reinforcements, weather shift
 *   Act III — HOT EXTRACTION       all hands aboard, vector home, Tender AA flak cover
 *
 * Pure TypeScript (no Three.js). Call `update(dt, ctx)` each frame, then drain
 * `consumeEvents()` to apply spawns / weather / flak damage in the game engine.
 */

export type MissionAct = 1 | 2 | 3;

export interface DirectorContext {
  time: number;                 // mission seconds
  pos: Vec3Like;                // Catalina position
  home: Vec3Like;               // Seaplane Tender position
  rescued: number;
  totalRescues: number;
  defused: number;
  totalMines: number;
  enemiesDestroyed: number;
  totalEnemies: number;
  hullRatio: number;
  difficulty: Difficulty;
  weather: WeatherPreset;
  /** Live enemies (used to aim the Tender's AA flak). */
  enemies?: Array<Vec3Like & { id: string }>;
}

export type DirectorEvent =
  | { type: 'act_change'; act: MissionAct; title: string; subtitle: string }
  | { type: 'spawn_reinforcements'; fighters: number; gunboats: number; wave: number }
  | { type: 'weather_shift'; to: WeatherPreset; reason: string }
  | { type: 'aa_cover'; active: boolean }
  | { type: 'flak_burst'; x: number; y: number; z: number; targetId: string; damage: number; hit: boolean }
  | { type: 'extraction_ready' };

export interface AAFlakState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  coverRadius: number;     // metres around the tender in which flak will engage
  engageRadius: number;    // catalina distance (450m) at which cover turns on
  bursts: number;          // total bursts fired
}

export interface ActInfo {
  act: MissionAct;
  title: string;
  subtitle: string;
  objectiveHint: string;
  actProgress: number;     // 0..1 progress toward the next act / completion
  actElapsed: number;      // seconds in the current act
}

export interface DebriefInput {
  victory: boolean;
  missionTime: number;
  difficulty: Difficulty;
  score: number;
  rescued: number;
  totalRescues: number;
  defused: number;
  totalMines: number;
  enemiesDestroyed: number;
  totalEnemies: number;
  hullRatio: number;       // at end
  crew: CrewStats;
}

export type MedalId = 'dfc' | 'lifesaver' | 'butter' | 'iron';
export type MissionGrade = 'S' | 'A' | 'B' | 'C';

export interface Medal {
  id: MedalId;
  name: string;
  citation: string;
}

export interface CrewCallout {
  role: CrewRole;
  title: string;
  text: string;
  mvp: boolean;
  points: number;
}

export interface Debrief {
  grade: MissionGrade;
  gradePoints: number;      // 0..100
  headline: string;
  medals: Medal[];
  callouts: Record<CrewRole, CrewCallout>;
  mvp: CrewRole;
  breakdown: { objectives: number; combat: number; hull: number; synergy: number; airmanship: number; time: number };
}

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

const HOME_AA_RADIUS = 450;

export class MissionDirector {
  private act: MissionAct = 1;
  private actStartTime = 0;
  private events: DirectorEvent[] = [];
  private crew: CoopCrewSystem | null;

  private wavesSpawned = 0;
  private weatherShifted = false;
  private weatherCleared = false;
  private extractionAnnounced = false;
  private extractionReadyFired = false;
  private aaActive = false;
  private aaBursts = 0;
  private aaTimer = 0;
  private launchAnnounced = false;
  private lastNow = 0;
  private lastProgress = 0;
  private rng = 0x2f6e2b1;

  constructor(crew: CoopCrewSystem | null = null) {
    this.crew = crew;
  }

  setCrewSystem(crew: CoopCrewSystem | null): void {
    this.crew = crew;
  }

  reset(): void {
    this.act = 1;
    this.actStartTime = 0;
    this.events = [];
    this.wavesSpawned = 0;
    this.weatherShifted = false;
    this.weatherCleared = false;
    this.extractionAnnounced = false;
    this.extractionReadyFired = false;
    this.aaActive = false;
    this.aaBursts = 0;
    this.aaTimer = 0;
    this.launchAnnounced = false;
    this.lastNow = 0;
    this.lastProgress = 0;
  }

  private rand(): number {
    // xorshift32
    let x = this.rng;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rng = x >>> 0;
    return (this.rng & 0xffffff) / 0x1000000;
  }

  private tender(text: string, priority: 'info' | 'warn' | 'alert' | 'success', key: string, cd = 10, force = false): void {
    this.crew?.say('TENDER CONTROL', text, priority, key, cd, force);
  }

  private setAct(act: MissionAct, time: number): void {
    this.act = act;
    this.actStartTime = time;
    const info = MissionDirector.actText(act);
    this.events.push({ type: 'act_change', act, title: info.title, subtitle: info.subtitle });
  }

  private static actText(act: MissionAct): { title: string; subtitle: string; hint: string } {
    switch (act) {
      case 1:
        return {
          title: 'ACT I — SEARCH & PATROL',
          subtitle: 'Golden hour over the archipelago. Find the smoke, watch for scouts.',
          hint: 'Recon the island chain — look for orange smoke plumes and floating mines.',
        };
      case 2:
        return {
          title: 'ACT II — RESCUE UNDER FIRE',
          subtitle: 'The Japanese know you are here. Keep her level and bring them home.',
          hint: 'Land beside rafts, winch survivors, defuse mines — protect the hull.',
        };
      default:
        return {
          title: 'ACT III — HOT EXTRACTION',
          subtitle: 'All hands aboard. Vector home to the Tender.',
          hint: 'Return to the Seaplane Tender — AA batteries cover you inside 450 m.',
        };
    }
  }

  getAct(): MissionAct {
    return this.act;
  }

  getActInfo(ctx?: Pick<DirectorContext, 'rescued' | 'totalRescues' | 'defused' | 'totalMines' | 'time' | 'pos' | 'home'>): ActInfo {
    const t = MissionDirector.actText(this.act);
    let progress = 0;
    if (ctx) {
      const total = ctx.totalRescues + ctx.totalMines;
      const done = ctx.rescued + ctx.defused;
      if (this.act === 3) {
        const d = Math.hypot(ctx.pos.x - ctx.home.x, ctx.pos.z - ctx.home.z);
        progress = clamp(1 - d / 3000, 0, 1);
      } else {
        progress = total > 0 ? clamp(done / total, 0, 1) : 1;
      }
    } else {
      progress = this.lastProgress;
    }
    return {
      act: this.act,
      title: t.title,
      subtitle: t.subtitle,
      objectiveHint: t.hint,
      actProgress: progress,
      actElapsed: Math.max(0, this.lastNow - this.actStartTime),
    };
  }

  getAAFlak(home?: Vec3Like): AAFlakState {
    return {
      active: this.aaActive,
      x: home?.x ?? 0,
      y: home?.y ?? 0,
      z: home?.z ?? 0,
      coverRadius: HOME_AA_RADIUS + 300,
      engageRadius: HOME_AA_RADIUS,
      bursts: this.aaBursts,
    };
  }

  isAAActive(): boolean {
    return this.aaActive;
  }

  /** Drain and return pending events. */
  consumeEvents(): DirectorEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  update(dt: number, ctx: DirectorContext): void {
    dt = clamp(dt, 0, 0.1);
    this.lastNow = ctx.time;

    const totalObj = ctx.totalRescues + ctx.totalMines;
    const doneObj = ctx.rescued + ctx.defused;
    const allClear = doneObj >= totalObj && (totalObj > 0 || ctx.time > 20);
    const progress = totalObj > 0 ? doneObj / totalObj : 1;
    this.lastProgress = progress;

    // ── Act I launch call ──
    if (!this.launchAnnounced) {
      this.launchAnnounced = true;
      this.events.push({ type: 'act_change', act: 1, ...pick(MissionDirector.actText(1)) });
      this.tender('Catalina, clear to launch. Golden hour — good hunting, and bring them home.', 'info', 'launch', 999, true);
    }

    // ── Act I → II ──
    if (this.act === 1 && !allClear) {
      const underway = doneObj >= 1 || ctx.enemiesDestroyed >= 1 || ctx.time > 150;
      if (underway) {
        this.setAct(2, ctx.time);
        this.tender('Contact reports are pouring in — expect company. Stay sharp out there.', 'warn', 'act2', 999, true);
      }
    }

    // ── Act II escalation ──
    if (this.act === 2) {
      if (ctx.difficulty !== 'cadet') {
        const waveGate = ctx.difficulty === 'ace' ? [0.34, 0.7] : [0.5];
        while (this.wavesSpawned < waveGate.length && progress >= waveGate[this.wavesSpawned] && progress < 1) {
          this.wavesSpawned++;
          const ace = ctx.difficulty === 'ace';
          const fighters = (ace ? 2 : 1) + (this.wavesSpawned > 1 ? 1 : 0);
          const gunboats = ace && this.wavesSpawned === 1 ? 1 : 0;
          this.events.push({ type: 'spawn_reinforcements', fighters, gunboats, wave: this.wavesSpawned });
          this.tender(
            `Radar shows a fresh patrol — ${fighters} fighter${fighters > 1 ? 's' : ''} inbound from the north! Weapons free.`,
            'alert',
            `wave${this.wavesSpawned}`,
            999,
            true,
          );
        }
      }
      if (ctx.weather === 'dynamic' && !this.weatherShifted && progress >= 0.4) {
        this.weatherShifted = true;
        this.events.push({ type: 'weather_shift', to: 'tropical_squall', reason: 'Squall line rolling in from the east' });
        this.tender('Weather watch: squall line building to the east. Visibility will drop — watch your altitude.', 'warn', 'squall', 999, true);
      }
    }

    // ── Act II → III ──
    if (this.act !== 3 && allClear) {
      this.setAct(3, ctx.time);
      this.extractionAnnounced = true;
      this.tender('All hands aboard! Vectoring home — Tender AA batteries hot!', 'success', 'act3', 999, true);
      this.events.push({ type: 'extraction_ready' });
      this.extractionReadyFired = true;
      if (this.weatherShifted && !this.weatherCleared && ctx.weather === 'dynamic') {
        this.weatherCleared = true;
        this.events.push({ type: 'weather_shift', to: 'golden_clear', reason: 'Squall breaking up over the Tender' });
      }
    }

    // ── Act III: Tender AA flak cover ──
    if (this.act === 3) {
      const dHome = Math.hypot(ctx.pos.x - ctx.home.x, ctx.pos.y - ctx.home.y, ctx.pos.z - ctx.home.z);
      if (!this.aaActive && dHome <= HOME_AA_RADIUS) {
        this.aaActive = true;
        this.events.push({ type: 'aa_cover', active: true });
        this.tender('Tender AA is open — flak cover is live. Come on home, Catalina!', 'success', 'aa_on', 999, true);
      } else if (this.aaActive && dHome > HOME_AA_RADIUS * 1.5) {
        this.aaActive = false;
        this.events.push({ type: 'aa_cover', active: false });
      }

      if (this.aaActive && ctx.enemies && ctx.enemies.length) {
        this.aaTimer -= dt;
        if (this.aaTimer <= 0) {
          this.aaTimer = 0.9 + this.rand() * 0.5;
          // Nearest enemy to the Catalina inside the cover bubble around the tender.
          let best: (Vec3Like & { id: string }) | null = null;
          let bd = Infinity;
          for (const e of ctx.enemies) {
            const dTender = Math.hypot(e.x - ctx.home.x, e.z - ctx.home.z);
            if (dTender > HOME_AA_RADIUS + 300) continue;
            const dPlayer = Math.hypot(e.x - ctx.pos.x, e.y - ctx.pos.y, e.z - ctx.pos.z);
            if (dPlayer < bd) {
              bd = dPlayer;
              best = e;
            }
          }
          if (best) {
            const hitChance = ctx.difficulty === 'cadet' ? 0.6 : ctx.difficulty === 'veteran' ? 0.45 : 0.35;
            const hit = this.rand() < hitChance;
            this.aaBursts++;
            this.events.push({
              type: 'flak_burst',
              x: best.x + (hit ? 0 : (this.rand() - 0.5) * 30),
              y: best.y + (hit ? 0 : (this.rand() - 0.5) * 20),
              z: best.z + (hit ? 0 : (this.rand() - 0.5) * 30),
              targetId: best.id,
              damage: hit ? 22 : 0,
              hit,
            });
          }
        }
      }

      if (dHome < 120 && ctx.hullRatio > 0) {
        this.tender('Welcome home, Catalina. Deck crews standing by!', 'success', 'home', 999);
      }
    }
  }

  // ───────────────────────── Medals & Debrief ─────────────────────────

  computeDebrief(input: DebriefInput): Debrief {
    const c = input.crew;
    const objTotal = input.totalRescues + input.totalMines;
    const objDone = input.rescued + input.defused;
    const objFrac = objTotal > 0 ? objDone / objTotal : 1;
    const killFrac = input.totalEnemies > 0 ? Math.min(1, input.enemiesDestroyed / input.totalEnemies) : 1;
    const levelRatio = c.flightSeconds > 0 ? c.levelFlightSeconds / c.flightSeconds : 0;
    const diffBonus = input.difficulty === 'ace' ? 1.0 : input.difficulty === 'veteran' ? 0.5 : 0;

    const breakdown = {
      objectives: Math.round(objFrac * 45),
      combat: Math.round(killFrac * 14),
      hull: Math.round(clamp(input.hullRatio, 0, 1) * 10),
      synergy: Math.round(clamp(c.avgSynergy * 2.0 + c.peakSynergy * 0.4, 0, 1) * 14),
      airmanship: Math.round(
        clamp(levelRatio * 0.6 + 0.4 - c.stallEvents * 0.06 - c.hardLandings * 0.1 - Math.max(0, c.maxG - 4.5) * 0.08, 0, 1) * 9,
      ),
      time: input.victory ? Math.round(clamp(1 - (input.missionTime - 300) / 600, 0, 1) * 5) : 0,
    };
    let gradePoints = Object.values(breakdown).reduce((a, b) => a + b, 0) + Math.round(diffBonus * 3);
    gradePoints = clamp(gradePoints, 0, 100);

    let grade: MissionGrade = gradePoints >= 88 ? 'S' : gradePoints >= 72 ? 'A' : gradePoints >= 52 ? 'B' : 'C';
    if (!input.victory) grade = 'C';
    else if (grade === 'S' && (objFrac < 1 || input.hullRatio < 0.3)) grade = 'A';

    // Medals.
    const medals: Medal[] = [];
    if (input.victory && objFrac >= 1 && killFrac >= 0.7 && input.hullRatio > 0.15) {
      medals.push({
        id: 'dfc',
        name: 'Distinguished Flying Cross',
        citation: 'For extraordinary achievement while flying a hazardous rescue sortie under enemy fire.',
      });
    }
    if (input.totalRescues > 0 && input.rescued >= input.totalRescues) {
      medals.push({
        id: 'lifesaver',
        name: 'Pacific Lifesaver',
        citation: `${input.rescued} airmen plucked from the sea — every man brought home.`,
      });
    }
    if (input.victory && c.hardLandings === 0 && c.stallEvents <= 1 && c.maxG < 4.5 && levelRatio >= 0.5) {
      medals.push({
        id: 'butter',
        name: 'Butter Pilot',
        citation: 'Smooth as butter — wings level, soft touchdowns, not a rivet strained.',
      });
    }
    if (input.victory && (c.hitsTaken >= 6 || c.minHullRatio < 0.35 || c.firesExtinguished >= 1)) {
      medals.push({
        id: 'iron',
        name: 'Iron Catalina',
        citation: 'Took everything the enemy threw at her and still brought the crew home.',
      });
    }

    // Crew callouts.
    const rolePoints: Record<CrewRole, number> = {
      pilot: Math.round(levelRatio * 40 + (c.softLandings * 8) - c.stallEvents * 4 - c.hardLandings * 6 + c.synergySeconds * 0.15),
      gunner: Math.round(c.banditsSplashed * 12 + c.gunnerFireSeconds * 0.2 + c.pingsSent.gunner * 2),
      ops: Math.round(c.rescues * 14 + c.minesDefused * 10 + c.firesExtinguished * 10 + c.bilgeCleared * 6 + c.repairsDone * 5 + c.pingsSent.ops * 2),
    };
    const roles: CrewRole[] = ['pilot', 'gunner', 'ops'];
    let mvp: CrewRole = 'pilot';
    for (const r of roles) if (rolePoints[r] > rolePoints[mvp]) mvp = r;

    const pilotText = levelRatio >= 0.6
      ? `Held wings level ${Math.round(levelRatio * 100)}% of the flight${c.hardLandings === 0 && c.waterLandings > 0 ? ' with ' + c.softLandings + ' smooth touchdown' + (c.softLandings === 1 ? '' : 's') : ''}.`
      : c.stallEvents > 2
        ? `Stalled ${c.stallEvents} times — the Catalina forgives, but only so much.`
        : 'Flew a busy, aggressive sortie. Peak load ' + c.maxG.toFixed(1) + 'G.';
    const gunnerText = c.banditsSplashed > 0
      ? `Splashed ${c.banditsSplashed} bandit${c.banditsSplashed === 1 ? '' : 's'} and kept the skies clear of Zeros.`
      : 'Kept the guns warm; the bandits kept their distance.';
    const opsParts: string[] = [];
    if (c.rescues > 0) opsParts.push(`hoisted ${c.rescues} survivor${c.rescues === 1 ? '' : 's'}`);
    if (c.minesDefused > 0) opsParts.push(`defused ${c.minesDefused} mine${c.minesDefused === 1 ? '' : 's'}`);
    if (c.firesExtinguished > 0) opsParts.push(`put out ${c.firesExtinguished} engine fire${c.firesExtinguished === 1 ? '' : 's'}`);
    if (c.bilgeCleared > 0) opsParts.push('pumped the bilge dry');
    const opsText = opsParts.length ? `Ops ${opsParts.join(', ')}.` : 'Ops stood by with the patch kit and the winch ready.';

    const titles: Record<CrewRole, [string, string]> = {
      pilot: ['Steady Hands', 'Skipper'],
      gunner: ['Eagle Eye', 'Top Gun'],
      ops: ['Guardian Angel', 'Lifeline'],
    };
    const mk = (role: CrewRole, text: string): CrewCallout => ({
      role,
      title: role === mvp ? `CREW MVP — ${titles[role][0]}` : titles[role][1],
      text,
      mvp: role === mvp,
      points: rolePoints[role],
    });

    const headline = !input.victory
      ? 'Catalina lost — the Pacific keeps her secrets.'
      : grade === 'S'
        ? 'Flawless sortie — the Tender is still talking about it.'
        : grade === 'A'
          ? 'Textbook rescue. The Navy is proud.'
          : grade === 'B'
            ? 'Mission accomplished — rough around the edges.'
            : 'Home, but only just. Debrief will be long.';

    return {
      grade,
      gradePoints,
      headline,
      medals,
      callouts: {
        pilot: mk('pilot', pilotText),
        gunner: mk('gunner', gunnerText),
        ops: mk('ops', opsText),
      },
      mvp,
      breakdown,
    };
  }
}

function pick(t: { title: string; subtitle: string }): { title: string; subtitle: string } {
  return { title: t.title, subtitle: t.subtitle };
}
