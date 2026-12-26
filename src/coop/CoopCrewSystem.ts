import type { CrewRole, Difficulty } from '../types';

/**
 * CoopCrewSystem — WWII multi-crew radio chatter, synergy combo, spotter pings
 * and co-op damage control for MAYDAY: PACIFIC.
 *
 * Pure TypeScript, no Three.js dependency. Call `update(dt, ctx)` once per frame
 * and the discrete `on*` event hooks when gameplay events happen.
 */

export type RadioSpeaker = 'PILOT' | 'GUNNER' | 'OPS' | 'TENDER CONTROL';
export type RadioPriority = 'info' | 'warn' | 'alert' | 'success';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface RadioMessage {
  id: number;
  time: number;          // mission seconds when sent
  speaker: RadioSpeaker;
  priority: RadioPriority;
  text: string;          // body only, e.g. "Two Zeros closing, 2 o'clock high!"
  formatted: string;     // "GUNNER: Two Zeros closing, 2 o'clock high!"
}

export interface PingMarker {
  id: number;
  x: number;
  y: number;
  z: number;
  label: string;
  senderRole: CrewRole;
  createdAt: number;     // mission seconds
  expiresAt: number;
  remaining: number;     // seconds left (updated each frame)
  life01: number;        // 1 → 0 over lifetime (for fade / pulse)
}

export interface SynergyState {
  level: number;               // 0..1
  multiplier: number;          // 1.0..1.6
  active: boolean;             // currently gaining
  pilotLevel: boolean;         // wings level (<18 deg bank)
  turretDispersionScale: number; // 1.0 → 0.55 (multiply turret spread by this)
  opsRateScale: number;        // 1.0 → 1.6 (multiply winch / defuse progress rate)
  scoreMultiplier: number;     // 1.0 → 1.6
  tier: 0 | 1 | 2 | 3;         // 0 none, 1 "In Sync", 2 "Tight", 3 "Perfect Crew"
  tierLabel: string;
}

export interface DamageControlState {
  engineFire: boolean;
  fireSeverity: number;        // 0..1
  fireDamagePerSec: number;    // hull dmg/sec the engine should apply while burning
  bilgeWater: number;          // 0..1
  bilgeSpeedPenalty: number;   // 0..0.3 fraction of thrust / water-handling lost
  repairing: boolean;
}

export interface CrewStats {
  banditsSplashed: number;
  rescues: number;
  minesDefused: number;
  hitsTaken: number;
  damageTaken: number;
  firesStarted: number;
  firesExtinguished: number;
  bilgeCleared: number;
  repairsDone: number;
  pingsSent: Record<CrewRole, number>;
  peakSynergy: number;
  avgSynergy: number;
  synergySeconds: number;      // seconds spent with synergy > 0.5
  teamworkSeconds: number;     // seconds of level-flight + action
  levelFlightSeconds: number;
  flightSeconds: number;
  stallSeconds: number;
  stallEvents: number;
  maxG: number;
  waterLandings: number;
  softLandings: number;
  hardLandings: number;
  winchesCompleted: number;
  radioCalls: number;
  gunnerFireSeconds: number;
  opsActionSeconds: number;
  minHullRatio: number;
}

export interface CrewBandit extends Vec3Like {
  id: string;
  kind: 'fighter' | 'gunboat';
}

export interface CrewObjective extends Vec3Like {
  id: string;
  type: 'rescue' | 'mine';
  completed: boolean;
}

export interface CoopFrameContext {
  time: number;                // mission seconds
  /** Aircraft world position. */
  pos: Vec3Like;
  /** Aircraft forward unit vector projected on XZ (any length, will be normalised). */
  forwardX: number;
  forwardZ: number;
  bankDeg: number;
  gForce: number;
  isStalling: boolean;
  isOnWater: boolean;
  verticalSpeedMs: number;
  hullRatio: number;           // 0..1
  maxHull: number;
  gunnerFiring: boolean;
  opsWinching: boolean;
  opsDefusing: boolean;
  opsRepairing: boolean;
  bandits?: CrewBandit[];
  objectives?: CrewObjective[];
}

const LEVEL_BANK_DEG = 18;
const PING_LIFETIME = 10;
const FEED_MAX = 40;

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

export class CoopCrewSystem {
  private feed: RadioMessage[] = [];
  private nextMsgId = 1;
  private lastAnyTime = -999;
  private lastAlertTime = -999;
  private cooldowns = new Map<string, number>();
  private announcedObjectives = new Set<string>();
  private announcedBandits = new Set<string>();

  private synergyLevel = 0;
  private synergyActive = false;
  private pilotLevel = false;
  private lastTier = 0;
  private synergyIntegral = 0;
  private synergyTime = 0;

  private pings: PingMarker[] = [];
  private nextPingId = 1;

  private fireSeverity = 0;
  private bilge = 0;
  private repairing = false;
  private lastHullRatio = 1;
  private hullHistory: { t: number; r: number }[] = [];

  private wasStalling = false;
  private wasOnWater?:boolean;
  private wasHighG = false;
  private lastVerticalSpeed = 0;
  private time = 0;
  private difficulty: Difficulty;

  private stats: CrewStats = CoopCrewSystem.emptyStats();

  constructor(difficulty: Difficulty = 'veteran') {
    this.difficulty = difficulty;
  }

  private static emptyStats(): CrewStats {
    return {
      banditsSplashed: 0,
      rescues: 0,
      minesDefused: 0,
      hitsTaken: 0,
      damageTaken: 0,
      firesStarted: 0,
      firesExtinguished: 0,
      bilgeCleared: 0,
      repairsDone: 0,
      pingsSent: { pilot: 0, gunner: 0, ops: 0 },
      peakSynergy: 0,
      avgSynergy: 0,
      synergySeconds: 0,
      teamworkSeconds: 0,
      levelFlightSeconds: 0,
      flightSeconds: 0,
      stallSeconds: 0,
      stallEvents: 0,
      maxG: 1,
      waterLandings: 0,
      softLandings: 0,
      hardLandings: 0,
      winchesCompleted: 0,
      radioCalls: 0,
      gunnerFireSeconds: 0,
      opsActionSeconds: 0,
      minHullRatio: 1,
    };
  }

  /** Reset everything for a new sortie. */
  reset(difficulty?: Difficulty): void {
    if (difficulty) this.difficulty = difficulty;
    this.feed = [];
    this.nextMsgId = 1;
    this.lastAnyTime = -999;
    this.lastAlertTime = -999;
    this.cooldowns.clear();
    this.announcedObjectives.clear();
    this.announcedBandits.clear();
    this.synergyLevel = 0;
    this.synergyActive = false;
    this.pilotLevel = false;
    this.lastTier = 0;
    this.synergyIntegral = 0;
    this.synergyTime = 0;
    this.pings = [];
    this.fireSeverity = 0;
    this.bilge = 0;
    this.repairing = false;
    this.lastHullRatio = 1;
    this.hullHistory = [];
    this.wasStalling = false;
    this.wasOnWater = undefined;
    this.wasHighG = false;
    this.lastVerticalSpeed = 0;
    this.time = 0;
    this.stats = CoopCrewSystem.emptyStats();
  }

  // ───────────────────────────── Radio ─────────────────────────────

  /**
   * Post a radio message. Throttled: a global gap between calls (shorter for alerts),
   * plus a per-key cooldown. Returns true if the message was actually broadcast.
   */
  say(
    speaker: RadioSpeaker,
    text: string,
    priority: RadioPriority = 'info',
    key?: string,
    cooldown = 6,
    force = false,
  ): boolean {
    const now = this.time;
    const k = key ?? `${speaker}:${text}`;
    if (!force) {
      const last = this.cooldowns.get(k);
      if (last !== undefined && now - last < cooldown) return false;
      const gap = priority === 'alert' ? 0.7 : priority === 'warn' ? 1.3 : priority === 'success' ? 1.1 : 2.0;
      if (now - this.lastAnyTime < gap) return false;
      // Info chatter never interrupts a fresh alert.
      if (priority === 'info' && now - this.lastAlertTime < 3.0) return false;
    }
    this.cooldowns.set(k, now);
    this.lastAnyTime = now;
    if (priority === 'alert') this.lastAlertTime = now;
    const msg: RadioMessage = {
      id: this.nextMsgId++,
      time: now,
      speaker,
      priority,
      text,
      formatted: `${speaker}: ${text}`,
    };
    this.feed.push(msg);
    if (this.feed.length > FEED_MAX) this.feed.shift();
    this.stats.radioCalls++;
    return true;
  }

  /** Radio feed, oldest → newest. Pass `maxAgeSec` to get only recent messages for the HUD. */
  getRadioFeed(maxAgeSec = Infinity, limit = FEED_MAX): RadioMessage[] {
    const now = this.time;
    const out = maxAgeSec === Infinity ? this.feed : this.feed.filter((m) => now - m.time <= maxAgeSec);
    return limit < out.length ? out.slice(out.length - limit) : out.slice();
  }

  /** Most recent message, or null. */
  getLatestMessage(): RadioMessage | null {
    return this.feed.length ? this.feed[this.feed.length - 1] : null;
  }

  /** Clock-position callout, e.g. "2 o'clock high". */
  static clockCallout(
    from: Vec3Like,
    fwdX: number,
    fwdZ: number,
    target: Vec3Like,
  ): { clock: number; text: string; dist: number; elev: 'high' | 'low' | 'level' } {
    const dx = target.x - from.x;
    const dz = target.z - from.z;
    const dy = target.y - from.y;
    const fl = Math.hypot(fwdX, fwdZ) || 1;
    const fx = fwdX / fl;
    const fz = fwdZ / fl;
    // right = (-fz, fx) for a right-handed, Y-up world.
    const forwardComp = dx * fx + dz * fz;
    const rightComp = dx * -fz + dz * fx;
    let ang = Math.atan2(rightComp, forwardComp); // 0 = dead ahead, + = to the right
    if (ang < 0) ang += Math.PI * 2;
    let clock = Math.round((ang / (Math.PI * 2)) * 12);
    if (clock === 0) clock = 12;
    const horiz = Math.hypot(dx, dz);
    const dist = Math.hypot(horiz, dy);
    const pitch = Math.atan2(dy, Math.max(1, horiz));
    const elev = pitch > 0.12 ? 'high' : pitch < -0.12 ? 'low' : 'level';
    const text = elev === 'level' ? `${clock} o'clock` : `${clock} o'clock ${elev}`;
    return { clock, text, dist, elev };
  }

  // ─────────────────────────── Frame update ───────────────────────────

  update(dt: number, ctx: CoopFrameContext): void {
    dt = clamp(dt, 0, 0.1);
    this.time = ctx.time;
    const s = this.stats;

    s.flightSeconds += dt;
    s.maxG = Math.max(s.maxG, ctx.gForce);
    s.minHullRatio = Math.min(s.minHullRatio, ctx.hullRatio);

    // ── Synergy ──
    this.pilotLevel = Math.abs(ctx.bankDeg) < LEVEL_BANK_DEG && !ctx.isStalling;
    const action = ctx.gunnerFiring || ctx.opsWinching || ctx.opsDefusing;
    if (this.pilotLevel) s.levelFlightSeconds += dt;
    if (ctx.gunnerFiring) s.gunnerFireSeconds += dt;
    if (ctx.opsWinching || ctx.opsDefusing || ctx.opsRepairing) s.opsActionSeconds += dt;
    if (ctx.isStalling) s.stallSeconds += dt;

    this.synergyActive = this.pilotLevel && action;
    if (this.synergyActive) {
      this.synergyLevel += dt * 0.2;
      s.teamworkSeconds += dt;
    } else if (action && !this.pilotLevel) {
      // Crew is working but the pilot is throwing the ship around — synergy bleeds fast.
      this.synergyLevel -= dt * 0.28;
    } else {
      this.synergyLevel -= dt * 0.08;
    }
    this.synergyLevel = clamp(this.synergyLevel, 0, 1);
    this.synergyIntegral += this.synergyLevel * dt;
    this.synergyTime += dt;
    s.avgSynergy = this.synergyTime > 0 ? this.synergyIntegral / this.synergyTime : 0;
    s.peakSynergy = Math.max(s.peakSynergy, this.synergyLevel);
    if (this.synergyLevel > 0.5) s.synergySeconds += dt;

    const tier = this.synergyLevel >= 0.85 ? 3 : this.synergyLevel >= 0.55 ? 2 : this.synergyLevel >= 0.25 ? 1 : 0;
    if (tier > this.lastTier) {
      if (tier === 1) this.say('PILOT', 'Steady as she goes — you boys are in sync!', 'success', 'syn1', 25);
      else if (tier === 2) this.say('GUNNER', "She's rock steady, I can't miss!", 'success', 'syn2', 25);
      else this.say('OPS', 'Perfect crew coordination — keep her level!', 'success', 'syn3', 30);
    }
    this.lastTier = tier;

    // ── Spotter pings expire ──
    for (let i = this.pings.length - 1; i >= 0; i--) {
      const p = this.pings[i];
      p.remaining = p.expiresAt - ctx.time;
      p.life01 = clamp(p.remaining / PING_LIFETIME, 0, 1);
      if (p.remaining <= 0) this.pings.splice(i, 1);
    }

    // ── Damage control ──
    this.updateDamageControl(dt, ctx);

    // ── Flight alerts (stall / high-G / water landing) ──
    this.updateFlightAlerts(ctx);

    // ── Automatic spotting callouts ──
    this.updateSpotting(ctx);

    this.lastVerticalSpeed = ctx.verticalSpeedMs;
  }

  private updateDamageControl(dt: number, ctx: CoopFrameContext): void {
    const s = this.stats;
    this.repairing = ctx.opsRepairing;

    // Hull drop tracking (sharp drop ⇒ engine fire).
    this.hullHistory.push({ t: ctx.time, r: ctx.hullRatio });
    while (this.hullHistory.length && ctx.time - this.hullHistory[0].t > 2.0) this.hullHistory.shift();
    const maxRecent = this.hullHistory.reduce((m, h) => Math.max(m, h.r), 0);
    const sharpDrop = maxRecent - ctx.hullRatio;
    const fireThreshold = this.difficulty === 'cadet' ? 0.2 : this.difficulty === 'veteran' ? 0.14 : 0.1;
    if (sharpDrop >= fireThreshold && ctx.hullRatio < 0.9 && this.fireSeverity <= 0) {
      this.igniteEngine(0.45 + Math.min(0.4, sharpDrop));
      this.hullHistory.length = 0;
    }

    // Burning engine.
    if (this.fireSeverity > 0) {
      this.fireSeverity = clamp(this.fireSeverity + dt * 0.012, 0, 1); // slow flare-up if ignored
      this.say('PILOT', 'Number one engine on fire!', 'alert', 'fire_alert', 7);
      this.say('PILOT', 'Ops — we need that fire out, now!', 'alert', 'fire_help', 12);
    }

    // Ops repair held → extinguish fire & pump bilge.
    if (ctx.opsRepairing) {
      if (this.fireSeverity > 0) {
        this.fireSeverity -= dt * 0.5;
        if (this.fireSeverity <= 0) {
          this.fireSeverity = 0;
          s.firesExtinguished++;
          this.say('OPS', 'Fire\'s out! Port engine secure!', 'success', 'fire_out', 4, true);
        }
      }
      if (this.bilge > 0) {
        this.bilge -= dt * 0.35;
        if (this.bilge <= 0) {
          this.bilge = 0;
          s.bilgeCleared++;
          this.say('OPS', 'Bilge pumped dry — we\'re floating light!', 'success', 'bilge_clear', 4, true);
        }
      }
    }

    // Bilge water slowly accumulates when damaged on the water.
    if (ctx.isOnWater && ctx.hullRatio < 0.75 && this.bilge > 0 && !ctx.opsRepairing) {
      this.bilge = clamp(this.bilge + dt * 0.01, 0, 1);
    }
    if (this.bilge > 0.35) this.say('OPS', "We're taking on water in the bilge!", 'warn', 'bilge_warn', 14);
    if (this.bilge > 0.75) this.say('PILOT', "She's wallowing — pump her out or we're going down!", 'alert', 'bilge_alert', 18);

    this.lastHullRatio = ctx.hullRatio;
  }

  private igniteEngine(sev: number): void {
    if (this.fireSeverity <= 0) this.stats.firesStarted++;
    this.fireSeverity = clamp(Math.max(this.fireSeverity, sev), 0, 1);
  }

  private updateFlightAlerts(ctx: CoopFrameContext): void {
    const s = this.stats;

    if (ctx.isStalling && !this.wasStalling) {
      s.stallEvents++;
      this.say('PILOT', 'Buffeting! Nose down, add power!', 'alert', 'stall', 5);
    } else if (!ctx.isStalling && this.wasStalling) {
      this.say('PILOT', "Got her back — airspeed's coming up.", 'info', 'stall_rec', 10);
    }
    this.wasStalling = ctx.isStalling;

    const highG = ctx.gForce > 4.2 || ctx.gForce < -1.8;
    if (highG && !this.wasHighG) {
      this.say('PILOT', ctx.gForce > 0 ? "Heavy G — she's groaning, easy on the stick!" : 'Negative G! Everything not tied down is floating!', 'warn', 'highg', 9);
    }
    this.wasHighG = highG;

    // Touchdown detection.
    if (ctx.isOnWater && this.wasOnWater===false) {
      s.waterLandings++;
      const sink = Math.abs(Math.min(0, this.lastVerticalSpeed));
      if (sink > 4.5) {
        s.hardLandings++;
        this.say('PILOT', 'Hard touchdown! Check the hull!', 'warn', 'touchdown', 4);
      } else {
        s.softLandings++;
        this.say('PILOT', 'Settling on the swells — reel him in!', 'success', 'touchdown', 4);
      }
    } else if (!ctx.isOnWater && this.wasOnWater) {
      this.say('PILOT', 'Airborne — wheels up, er, hull clear of the swells.', 'info', 'takeoff', 20);
    }
    this.wasOnWater = ctx.isOnWater;

    // Low hull warnings.
    if (ctx.hullRatio < 0.25) this.say('OPS', "Hull's critical! Ops needs time on the patch kit!", 'alert', 'hull_crit', 15);
    else if (ctx.hullRatio < 0.5) this.say('OPS', "We're hit bad — hull at half!", 'warn', 'hull_half', 25);
  }

  private updateSpotting(ctx: CoopFrameContext): void {
    // Bandits.
    if (ctx.bandits && ctx.bandits.length) {
      let nearest: CrewBandit | null = null;
      let nd = Infinity;
      let fighters = 0;
      for (const b of ctx.bandits) {
        const d = Math.hypot(b.x - ctx.pos.x, b.y - ctx.pos.y, b.z - ctx.pos.z);
        if (d < 1100 && b.kind === 'fighter') fighters++;
        if (d < nd) {
          nd = d;
          nearest = b;
        }
      }
      if (nearest && nd < 1100) {
        const c = CoopCrewSystem.clockCallout(ctx.pos, ctx.forwardX, ctx.forwardZ, nearest);
        const isNew = !this.announcedBandits.has(nearest.id);
        if (nearest.kind === 'fighter') {
          const noun = fighters > 1 ? (fighters === 2 ? 'Two Zeros' : `${fighters} Zeros`) : 'Bandit — a Zero';
          const verb = nd < 500 ? 'on our tail' : 'closing';
          const text = `${noun} ${verb}, ${c.text}!`;
          if (this.say('GUNNER', text, nd < 450 ? 'alert' : 'warn', 'bandit_clock', isNew ? 4 : 9)) {
            this.announcedBandits.add(nearest.id);
          }
        } else {
          const text = `Patrol gunboat, ${c.text} — ${Math.round(nd / 10) * 10} meters!`;
          if (this.say('GUNNER', text, 'warn', 'boat_clock', 12)) this.announcedBandits.add(nearest.id);
        }
      }
    }

    // Rescue smoke / mines.
    if (ctx.objectives) {
      for (const o of ctx.objectives) {
        if (o.completed || this.announcedObjectives.has(o.id)) continue;
        const d = Math.hypot(o.x - ctx.pos.x, o.z - ctx.pos.z);
        if (o.type === 'rescue' && d < 1600) {
          const c = CoopCrewSystem.clockCallout(ctx.pos, ctx.forwardX, ctx.forwardZ, o);
          const text = c.clock === 12 || c.clock === 1 || c.clock === 11
            ? 'Orange flare spotted dead ahead — bring us down low!'
            : `Orange flare spotted at ${c.text} — bring us around and down low!`;
          if (this.say('OPS', text, 'success', 'rescue_sighted', 8)) this.announcedObjectives.add(o.id);
        } else if (o.type === 'mine' && d < 900) {
          const c = CoopCrewSystem.clockCallout(ctx.pos, ctx.forwardX, ctx.forwardZ, o);
          if (this.say('OPS', `Contact floating mine, ${c.text} — keep her level for the defuse!`, 'warn', 'mine_sighted', 8)) {
            this.announcedObjectives.add(o.id);
          }
        }
      }
    }
  }

  // ───────────────────────── Gameplay event hooks ─────────────────────────

  /** Enemy destroyed. */
  onBanditSplash(kind: 'fighter' | 'gunboat' = 'fighter'): void {
    this.stats.banditsSplashed++;
    this.say(
      'GUNNER',
      kind === 'fighter' ? 'Splash one bandit! Going down in flames!' : 'Gunboat is burning — she\'s going under!',
      'success',
      'splash',
      1.5,
      true,
    );
  }

  /** Called when the airframe takes a hit (damage in hull units). */
  onHullDamage(amount: number, ctx: { isOnWater: boolean; hullRatio: number; maxHull: number }): void {
    const s = this.stats;
    s.hitsTaken++;
    s.damageTaken += amount;
    if (ctx.isOnWater) this.bilge = clamp(this.bilge + 0.06 + (amount / Math.max(1, ctx.maxHull)) * 0.5, 0, 1);
    if (amount / Math.max(1, ctx.maxHull) >= 0.12 && this.fireSeverity <= 0 && ctx.hullRatio < 0.9) {
      this.igniteEngine(0.4 + Math.min(0.4, amount / ctx.maxHull));
    }
    this.say('GUNNER', "We're hit! Taking fire!", 'alert', 'hit', 4);
  }

  /** Ops completed a repair action (instant patch). Extinguishes fire and clears bilge. */
  onRepair(): void {
    const s = this.stats;
    s.repairsDone++;
    const hadFire = this.fireSeverity > 0;
    const hadBilge = this.bilge > 0;
    if (hadFire) s.firesExtinguished++;
    if (hadBilge) s.bilgeCleared++;
    this.fireSeverity = 0;
    this.bilge = 0;
    this.hullHistory.length = 0;
    this.say('OPS', hadFire ? "Fire's out and the hull's patched — back in action!" : 'Port hull patched — back in action!', 'success', 'repair', 2, true);
  }

  onWinchStart(): void {
    this.say('OPS', "Cable's away, hold her steady!", 'info', 'winch_start', 8);
  }

  onWinchComplete(): void {
    this.stats.winchesCompleted++;
    this.stats.rescues++;
    this.say('OPS', 'Survivor aboard! Get us out of here!', 'success', 'winch_done', 2, true);
  }

  onMineDefused(): void {
    this.stats.minesDefused++;
    this.say('OPS', 'Mine defused — sea lane is clear!', 'success', 'mine_done', 2, true);
  }

  onMineProximity(): void {
    this.say('OPS', 'Mine close aboard — easy now…', 'warn', 'mine_near', 10);
  }

  // ─────────────────────────── Spotter pings ───────────────────────────

  /**
   * Any crew member tags a bandit / raft / mine for teammates for 10 seconds.
   * Only the most recent ping per sender role is kept.
   */
  triggerPing(worldPos: Vec3Like, label: string, senderRole: CrewRole): PingMarker {
    this.pings = this.pings.filter((p) => p.senderRole !== senderRole);
    const ping: PingMarker = {
      id: this.nextPingId++,
      x: worldPos.x,
      y: worldPos.y,
      z: worldPos.z,
      label,
      senderRole,
      createdAt: this.time,
      expiresAt: this.time + PING_LIFETIME,
      remaining: PING_LIFETIME,
      life01: 1,
    };
    this.pings.push(ping);
    this.stats.pingsSent[senderRole]++;
    const speaker: RadioSpeaker = senderRole === 'pilot' ? 'PILOT' : senderRole === 'gunner' ? 'GUNNER' : 'OPS';
    this.say(speaker, `Marking ${label.toLowerCase()} — eyes on it!`, 'info', `ping_${senderRole}`, 3, true);
    return ping;
  }

  /** Most recent active ping (or null). */
  getActivePing(): PingMarker | null {
    return this.pings.length ? this.pings[this.pings.length - 1] : null;
  }

  /** All active pings (up to one per crew role). */
  getActivePings(): PingMarker[] {
    return this.pings.slice();
  }

  // ───────────────────────────── Getters ─────────────────────────────

  getSynergy(): SynergyState {
    const level = this.synergyLevel;
    const mult = 1 + 0.6 * level;
    const tier = this.lastTier as 0 | 1 | 2 | 3;
    return {
      level,
      multiplier: mult,
      active: this.synergyActive,
      pilotLevel: this.pilotLevel,
      turretDispersionScale: 1 - 0.45 * level,
      opsRateScale: mult,
      scoreMultiplier: mult,
      tier,
      tierLabel: tier === 3 ? 'PERFECT CREW' : tier === 2 ? 'TIGHT' : tier === 1 ? 'IN SYNC' : 'UNSYNCED',
    };
  }

  getDamageControlState(): DamageControlState {
    return {
      engineFire: this.fireSeverity > 0,
      fireSeverity: this.fireSeverity,
      fireDamagePerSec: this.fireSeverity > 0 ? 0.6 + this.fireSeverity * 1.6 : 0,
      bilgeWater: this.bilge,
      bilgeSpeedPenalty: this.bilge * 0.3,
      repairing: this.repairing,
    };
  }

  getCrewStats(): CrewStats {
    return { ...this.stats, pingsSent: { ...this.stats.pingsSent } };
  }
}
