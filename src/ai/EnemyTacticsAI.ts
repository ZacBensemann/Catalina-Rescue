import * as THREE from 'three';
import type { Difficulty, IslandInfo } from '../types';

export type TacticalRole = 'leader' | 'wingman' | 'interceptor';

export type FighterManeuver =
  | 'patrol'
  | 'boom_dive'
  | 'climb_extend'
  | 'break_turn'
  | 'strafe_run'
  | 'spiral_crash';

export interface EnemyTacticalBrain {
  id: string;
  kind: 'fighter' | 'gunboat';
  index: number;
  role: TacticalRole;
  squadronId: number;
  leaderId: string | null;
  /** Local formation offset relative to leader: x = lateral (+right), y = vertical (+up), z = trail (+behind) */
  formationOffset: THREE.Vector3;
  maneuver: FighterManeuver;
  maneuverTimer: number;
  maneuverDuration: number;
  energySpeed: number;
  roll: number;
  burstRemaining: number;
  burstShotTimer: number;
  burstCooldown: number;
  evadeDir: number;
  evadeCooldown: number;
  pursuit?: {tracked:THREE.Vector3, remaining:number, cooldown:number};
  /** Last known kinematic state for wingman cohesion */
  lastPos: THREE.Vector3;
  lastVel: THREE.Vector3;
  lastYaw: number;
  /** Gunboat naval patrol & AA flak state */
  patrolCenter: THREE.Vector3 | null;
  patrolRadius: number;
  patrolAngle: number;
  patrolDir: number;
  flakCooldown: number;
  tracerBurstRemaining: number;
  tracerShotTimer: number;
  /** Crash spiral parameters */
  crashSpinRate: number;
  crashSmokeTimer: number;
}

export interface FighterStateLike {
  id: string;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  fireCooldown: number;
  orbitOffset: number;
}

export interface FighterAIOutput {
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  velocity: THREE.Vector3;
  position: THREE.Vector3;
  maneuver: FighterManeuver;
  role: TacticalRole;
  shouldFire: boolean;
  fireOrigin: THREE.Vector3;
  fireDirection: THREE.Vector3;
  projectileSpeed: number;
  projectileDamage: number;
  fireCooldown: number;
  isEvading: boolean;
  overshooting: boolean;
  emitWingtipContrail: boolean;
}

export interface CrashingFighterState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  spinRate?: number;
  smokeTimer?: number;
}

export interface CrashingFighterOutput {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  spinRate: number;
  smokeTimer: number;
  emitFireTrail: boolean;
  emitSmokeTrail: boolean;
  hitWater: boolean;
}

export interface GunboatStateLike {
  id: string;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  fireCooldown: number;
  orbitOffset: number;
}

export interface GunboatAIOutput {
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  velocity: THREE.Vector3;
  position: THREE.Vector3;
  shouldFireTracer: boolean;
  tracerOrigin: THREE.Vector3;
  tracerDirection: THREE.Vector3;
  tracerSpeed: number;
  tracerDamage: number;
  fireCooldown: number;
  /** World-space detonation point for timed-fuse WWII black AA flak cloud, or null this tick */
  flakBurstPos: THREE.Vector3 | null;
  flakDamage: number;
  flakRadius: number;
  turretYaw: number;
}

interface DifficultyProfile {
  reactionSeconds: number;
  leadAccuracy: number;
  spreadRad: number;
  burstMin: number;
  burstMax: number;
  burstCooldownMult: number;
  fighterDamage: number;
  gunboatTracerDamage: number;
  flakDamage: number;
  flakCooldown: number;
  turnRateMult: number;
  aggressionRange: number;
}

const DIFFICULTY_PROFILES: Record<Difficulty, DifficultyProfile> = {
  cadet: {
    reactionSeconds: 1.2,
    leadAccuracy: 0.52,
    spreadRad: 0.068,
    burstMin: 3,
    burstMax: 4,
    burstCooldownMult: 1.4,
    fighterDamage: 4,
    gunboatTracerDamage: 5,
    flakDamage: 7,
    flakCooldown: 3.4,
    turnRateMult: 0.88,
    aggressionRange: 440,
  },
  veteran: {
    reactionSeconds: 0.7,
    leadAccuracy: 0.78,
    spreadRad: 0.042,
    burstMin: 3,
    burstMax: 5,
    burstCooldownMult: 1.0,
    fighterDamage: 6,
    gunboatTracerDamage: 7,
    flakDamage: 10,
    flakCooldown: 2.35,
    turnRateMult: 1.0,
    aggressionRange: 540,
  },
  ace: {
    reactionSeconds: 0.25,
    leadAccuracy: 0.96,
    spreadRad: 0.022,
    burstMin: 4,
    burstMax: 5,
    burstCooldownMult: 0.72,
    fighterDamage: 8,
    gunboatTracerDamage: 9,
    flakDamage: 13,
    flakCooldown: 1.65,
    turnRateMult: 1.15,
    aggressionRange: 640,
  },
};

function wrapAngle(rad: number): number {
  return Math.atan2(Math.sin(rad), Math.cos(rad));
}

function forwardFromYawPitch(yaw: number, pitch: number, out = new THREE.Vector3()): THREE.Vector3 {
  const cosP = Math.cos(pitch);
  return out.set(-Math.sin(yaw) * cosP, Math.sin(pitch), -Math.cos(yaw) * cosP);
}

// Compare the defender's flight path with the one the pursuer was tracking.
// A time-based filter lets a hard pull work at different frame rates.
function pursuitDelay(brain:EnemyTacticalBrain, enemy:FighterStateLike, toTarget:THREE.Vector3,
  range:number, velocity:THREE.Vector3, dt:number, delay:number):boolean {
  const track=brain.pursuit ??= {tracked:velocity.clone(),remaining:0,cooldown:0};
  track.cooldown=Math.max(0,track.cooldown-dt);
  if(track.remaining>1e-6){
    track.remaining-=dt;
    return true;
  }
  const oldSpeed=track.tracked.length();
  const speed=velocity.length();
  // Match the arena's 25° pursuit cone and 60° escape cone.
  if(track.cooldown || range>240 || range<1 || oldSpeed<=25 ||
     track.tracked.dot(toTarget)<=.5*range*oldSpeed || velocity.dot(toTarget)<=.5*range*speed ||
     enemy.velocity.dot(toTarget)<=Math.cos(25*Math.PI/180)*range*enemy.velocity.length()){
    track.tracked.copy(velocity);
    return false;
  }
  const brokeAway=track.tracked.dot(velocity)<Math.cos(Math.PI/12)*oldSpeed*speed;
  if(!brokeAway && oldSpeed-speed<=7){
    track.tracked.lerp(velocity,1-Math.exp(-dt));
    return false;
  }
  track.remaining=delay-dt;
  track.cooldown=delay+1.8;
  brain.burstRemaining=0;
  return true;
}

/**
 * Computes a normalized velocity-lead aim direction from shooter to moving target
 * using an analytic quadratic intercept time with optional lead scaling and gun dispersion.
 */
export function computeLeadDirection(
  shooterPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  targetVel: THREE.Vector3,
  projectileSpeed: number,
  leadAccuracy = 1.0,
  spreadRad = 0
): THREE.Vector3 {
  const relPos = targetPos.clone().sub(shooterPos);
  const dist = relPos.length();
  if (dist < 1e-3) {
    return new THREE.Vector3(0, 0, -1);
  }

  const s = Math.max(10, projectileSpeed);
  const a = targetVel.lengthSq() - s * s;
  const b = 2 * relPos.dot(targetVel);
  const c = relPos.lengthSq();

  let t = dist / s;
  if (Math.abs(a) < 1e-4) {
    if (Math.abs(b) > 1e-4) {
      const candidate = -c / b;
      if (candidate > 0) t = candidate;
    }
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      const t1 = (-b - sqrtDisc) / (2 * a);
      const t2 = (-b + sqrtDisc) / (2 * a);
      const positive = [t1, t2].filter((v) => v > 0);
      if (positive.length > 0) {
        t = Math.min(...positive);
      }
    }
  }

  // Clamp lead horizon so distant shots don't aim wildly off-target
  t = THREE.MathUtils.clamp(t, 0, 3.2) * THREE.MathUtils.clamp(leadAccuracy, 0, 1.25);

  const interceptPos = targetPos.clone().addScaledVector(targetVel, t);
  const dir = interceptPos.sub(shooterPos).normalize();

  if (spreadRad > 0) {
    dir.x += (Math.random() - 0.5) * 2 * spreadRad;
    dir.y += (Math.random() - 0.5) * 2 * spreadRad;
    dir.z += (Math.random() - 0.5) * 2 * spreadRad;
    dir.normalize();
  }

  return dir;
}

// Use the same aim profile for individual fighter rounds as for burst fire.
export function fighterAim(origin:THREE.Vector3, target:THREE.Vector3, velocity:THREE.Vector3, speed:number, difficulty:Difficulty){
  const profile=DIFFICULTY_PROFILES[difficulty];
  return computeLeadDirection(origin,target,velocity,speed,profile.leadAccuracy,profile.spreadRad);
}

/**
 * Steps a fatally damaged WWII fighter in a dramatic flaming death spiral toward the ocean.
 * Returns updated kinematics plus fire/smoke trail emission flags and water impact detection.
 */
export function stepCrashingFighter(
  state: CrashingFighterState,
  dt: number,
  waterHeight = 0
): CrashingFighterOutput {
  const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
  const spinRate = state.spinRate ?? (Math.random() < 0.5 ? -3.4 : 3.4);

  // Nose progressively pitches down into a steep dive while rolling uncontrollably
  const pitch = THREE.MathUtils.clamp(state.pitch - safeDt * 0.55, -1.28, 0.25);
  const roll = state.roll + spinRate * safeDt;
  // Tightening corkscrew yaw coupled to spin direction
  const yaw = wrapAngle(state.yaw + Math.sign(spinRate) * 0.95 * safeDt);

  const currentSpeed = Math.max(36, state.velocity.length());
  // Gravity accelerates the diving airframe up to terminal spiral speed
  const speed = Math.min(92, currentSpeed + safeDt * 18);

  const velocity = forwardFromYawPitch(yaw, pitch).multiplyScalar(speed);
  velocity.y -= 9.8 * safeDt * 1.4;

  const position = state.position.clone().addScaledVector(velocity, safeDt);
  const hitWater = position.y <= waterHeight + 1.2;
  if (hitWater) {
    position.y = waterHeight;
  }

  let smokeTimer = (state.smokeTimer ?? 0) + safeDt;
  let emitSmokeTrail = false;
  let emitFireTrail = false;
  if (smokeTimer >= 0.045) {
    smokeTimer = 0;
    emitSmokeTrail = true;
    emitFireTrail = true;
  }

  return {
    position,
    velocity,
    yaw,
    pitch,
    roll,
    spinRate,
    smokeTimer,
    emitFireTrail,
    emitSmokeTrail,
    hitWater,
  };
}

/**
 * WWII Aerial Dogfighting & Naval Tactics AI Controller for MAYDAY: PACIFIC.
 *
 * Implements:
 * - Boom-and-Zoom & Energy Fighting for Pacific fighters (climb for altitude advantage,
 *   high-side slashing dive pass, disciplined 3-5 round tracer bursts with velocity lead,
 *   high-speed extension and climb-out).
 * - Squadron Leader / Wingman pair cohesion with automatic lead promotion if leader falls.
 * - Reactive defensive break turns / jinks when hit (`notifyDamaged`).
 * - Smooth volcanic island terrain avoidance for both aircraft and gunboats.
 * - Naval gunboat patrol steering with broadside/bow AA bearing and timed-fuse black flak bursts.
 */
export class EnemyTacticsAI {
  public readonly brains = new Map<string, EnemyTacticalBrain>();

  private readonly fighterProjectileSpeed = 195;
  private readonly gunboatTracerSpeed = 175;

  public registerEnemy(id: string, kind: 'fighter' | 'gunboat', index: number): EnemyTacticalBrain {
    const existing = this.brains.get(id);
    if (existing) return existing;

    if (kind === 'fighter') {
      const squadronId = Math.floor(index / 2);
      const isLeader = index % 2 === 0;
      let role: TacticalRole = isLeader ? 'leader' : 'wingman';
      let leaderId: string | null = null;

      if (!isLeader) {
        // Find existing squadron leader in the same pair
        for (const b of this.brains.values()) {
          if (b.kind === 'fighter' && b.squadronId === squadronId && b.role === 'leader') {
            leaderId = b.id;
            break;
          }
        }
        if (!leaderId) {
          // Solo fighter acts as high-speed interceptor
          role = 'interceptor';
        }
      }

      const sideSign = squadronId % 2 === 0 ? 1 : -1;
      const formationOffset = isLeader
        ? new THREE.Vector3(0, 0, 0)
        : new THREE.Vector3(sideSign * 34, 11, 28);

      const brain: EnemyTacticalBrain = {
        id,
        kind: 'fighter',
        index,
        role,
        squadronId,
        leaderId,
        formationOffset,
        maneuver: isLeader ? 'climb_extend' : 'patrol',
        maneuverTimer: 0,
        maneuverDuration: 4.5 + (index % 3) * 1.1,
        energySpeed: 56,
        roll: 0,
        burstRemaining: 0,
        burstShotTimer: 0,
        burstCooldown: 1.4 + (index % 4) * 0.45,
        evadeDir: sideSign,
        evadeCooldown: 0,
        lastPos: new THREE.Vector3(),
        lastVel: new THREE.Vector3(0, 0, -52),
        lastYaw: 0,
        patrolCenter: null,
        patrolRadius: 0,
        patrolAngle: 0,
        patrolDir: 1,
        flakCooldown: 0,
        tracerBurstRemaining: 0,
        tracerShotTimer: 0,
        crashSpinRate: (index % 2 === 0 ? 1 : -1) * (3.0 + (index % 3) * 0.55),
        crashSmokeTimer: 0,
      };

      this.brains.set(id, brain);
      return brain;
    }

    // Naval patrol gunboat
    const dir = index % 2 === 0 ? 1 : -1;
    const brain: EnemyTacticalBrain = {
      id,
      kind: 'gunboat',
      index,
      role: 'interceptor',
      squadronId: index,
      leaderId: null,
      formationOffset: new THREE.Vector3(),
      maneuver: 'patrol',
      maneuverTimer: 0,
      maneuverDuration: 10,
      energySpeed: 12,
      roll: 0,
      burstRemaining: 0,
      burstShotTimer: 0,
      burstCooldown: 1.8 + (index % 3) * 0.6,
      evadeDir: dir,
      evadeCooldown: 0,
      lastPos: new THREE.Vector3(),
      lastVel: new THREE.Vector3(),
      lastYaw: 0,
      patrolCenter: null,
      patrolRadius: 125 + (index % 3) * 40,
      patrolAngle: (index * 1.7) % (Math.PI * 2),
      patrolDir: dir,
      flakCooldown: 1.8 + (index % 4) * 0.55,
      tracerBurstRemaining: 0,
      tracerShotTimer: 0,
      crashSpinRate: 0,
      crashSmokeTimer: 0,
    };

    this.brains.set(id, brain);
    return brain;
  }

  public unregisterEnemy(id: string): void {
    const removed = this.brains.get(id);
    this.brains.delete(id);

    if (removed && removed.kind === 'fighter' && removed.role === 'leader') {
      // Promote surviving wingman in this squadron to lead!
      for (const b of this.brains.values()) {
        if (b.kind === 'fighter' && b.leaderId === id) {
          b.leaderId = null;
          b.role = 'leader';
          b.formationOffset.set(0, 0, 0);
          if (b.maneuver === 'patrol') {
            b.maneuver = 'climb_extend';
            b.maneuverTimer = 0;
            b.maneuverDuration = 3.5;
          }
        }
      }
    }
  }

  public clear(): void {
    this.brains.clear();
  }

  public getBrain(id: string): EnemyTacticalBrain | undefined {
    return this.brains.get(id);
  }

  /**
   * Triggers an immediate WWII defensive break turn / jink when an enemy takes fire.
   */
  public notifyDamaged(id: string, attackerPos: THREE.Vector3): void {
    const brain = this.brains.get(id);
    if (!brain) return;

    if (brain.kind === 'fighter') {
      if (brain.maneuver === 'spiral_crash') return;
      if (brain.evadeCooldown > 0 && brain.maneuver === 'break_turn') return;

      // Break *into* the threat laterally to spoil gunner lead angle (classic WWII defensive break)
      const forward = forwardFromYawPitch(brain.lastYaw, 0);
      const right = new THREE.Vector3(-forward.z, 0, forward.x);
      const toAttacker = attackerPos.clone().sub(brain.lastPos);
      const side = toAttacker.dot(right);
      brain.evadeDir = side >= 0 ? 1 : -1;

      brain.maneuver = 'break_turn';
      brain.maneuverTimer = 0;
      brain.maneuverDuration = 2.4 + Math.random() * 1.1;
      brain.evadeCooldown = 4.5;
      brain.burstRemaining = 0;
    } else {
      // Gunboat executes hard rudder turn to throw off bombing/strafing runs
      brain.patrolDir *= -1;
      brain.evadeCooldown = 4.0;
    }
  }

  /**
   * Convenience wrapper around standalone `stepCrashingFighter` for callers holding an `EnemyTacticsAI` instance.
   */
  public stepCrashingFighter(
    state: CrashingFighterState,
    dt: number,
    waterHeight = 0
  ): CrashingFighterOutput {
    return stepCrashingFighter(state, dt, waterHeight);
  }

  public stepFighter(
    enemy: FighterStateLike,
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    difficulty: Difficulty,
    islands: IslandInfo[],
    soloPursuit = false
  ): FighterAIOutput {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    const profile = DIFFICULTY_PROFILES[difficulty];

    let brain = this.brains.get(enemy.id);
    if (!brain) {
      brain = this.registerEnemy(enemy.id, 'fighter', this.brains.size);
    }

    brain.maneuverTimer += safeDt;
    brain.evadeCooldown = Math.max(0, brain.evadeCooldown - safeDt);
    brain.burstCooldown = Math.max(0, brain.burstCooldown - safeDt);

    // Verify wingman's leader is still alive; promote if gone
    let leaderBrain: EnemyTacticalBrain | undefined;
    if (brain.role === 'wingman' && brain.leaderId) {
      leaderBrain = this.brains.get(brain.leaderId);
      if (!leaderBrain) {
        brain.leaderId = null;
        brain.role = 'leader';
      }
    }

    const toPlayer = playerPos.clone().sub(enemy.position);
    const distToPlayer = toPlayer.length();
    const horizDistToPlayer = Math.hypot(toPlayer.x, toPlayer.z);
    const altAdvantage = enemy.position.y - playerPos.y;

    // --- State Machine Transitions (WWII Boom-and-Zoom & Energy Fighting) ---
    if (brain.maneuver === 'break_turn') {
      if (brain.maneuverTimer >= brain.maneuverDuration) {
        // After defensive break, extend & climb to regain energy
        brain.maneuver = 'climb_extend';
        brain.maneuverTimer = 0;
        brain.maneuverDuration = 4.2 + Math.random() * 1.4;
      }
    } else if (brain.role === 'wingman' && leaderBrain && leaderBrain.lastPos.lengthSq() > 1) {
      // Wingman stays in formation unless leader is diving on an attack or close enough to assist
      if (leaderBrain.maneuver === 'boom_dive' || leaderBrain.maneuver === 'strafe_run') {
        if (brain.maneuver !== 'boom_dive' && distToPlayer < profile.aggressionRange * 1.15) {
          brain.maneuver = 'boom_dive';
          brain.maneuverTimer = 0;
          brain.maneuverDuration = 6.0;
        }
      } else if (brain.maneuver !== 'patrol') {
        brain.maneuver = 'patrol';
        brain.maneuverTimer = 0;
        brain.maneuverDuration = 5.0;
      }
    } else {
      // Leader or solo interceptor energy-fighting loop
      switch (brain.maneuver) {
        case 'patrol': {
          if (distToPlayer < profile.aggressionRange) {
            if (altAdvantage >= 32 && horizDistToPlayer > 170) {
              brain.maneuver = 'boom_dive';
              brain.maneuverTimer = 0;
              brain.maneuverDuration = 7.5;
            } else {
              brain.maneuver = 'climb_extend';
              brain.maneuverTimer = 0;
              brain.maneuverDuration = 4.8;
            }
          }
          break;
        }
        case 'climb_extend': {
          // Climb until we have altitude & separation, then roll into a high-side boom dive
          const hasEnergyPerch = altAdvantage >= 44 && horizDistToPlayer >= 185;
          const timedOut = brain.maneuverTimer >= brain.maneuverDuration && horizDistToPlayer >= 150;
          if (hasEnergyPerch || timedOut) {
            brain.maneuver = altAdvantage >= 25 ? 'boom_dive' : 'strafe_run';
            brain.maneuverTimer = 0;
            brain.maneuverDuration = 7.0;
          }
          break;
        }
        case 'boom_dive':
        case 'strafe_run': {
          // Pull out BEFORE ramming the Catalina! Break off into a high-speed zoom climb
          if (distToPlayer < 118 || brain.maneuverTimer >= brain.maneuverDuration) {
            brain.maneuver = 'climb_extend';
            brain.maneuverTimer = 0;
            brain.maneuverDuration = 4.8 + Math.random() * 1.6;
            brain.burstRemaining = 0;
          }
          break;
        }
        default:
          brain.maneuver = 'climb_extend';
          brain.maneuverTimer = 0;
          break;
      }
    }

    // --- Compute Tactical Target Point & Target Airspeed ---
    const targetPoint = new THREE.Vector3();
    let desiredSpeed = 58;
    let maxTurnRate = 1.65 * profile.turnRateMult;
    let maxPitchRate = 2.4;

    if (brain.maneuver === 'break_turn') {
      // Hard 5G defensive turn with vertical jink
      const fwd = forwardFromYawPitch(enemy.yaw, 0);
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const jinkAlt = Math.sin(brain.maneuverTimer * 3.8) * 28;
      targetPoint
        .copy(enemy.position)
        .addScaledVector(right, brain.evadeDir * 140)
        .addScaledVector(fwd, 55);
      targetPoint.y = Math.max(42, enemy.position.y + 14 + jinkAlt);
      desiredSpeed = 62;
      maxTurnRate = 2.45 * profile.turnRateMult;
      maxPitchRate = 3.2;
    } else if (brain.role === 'wingman' && leaderBrain && brain.maneuver === 'patrol') {
      // Fly welded-wing formation offset from leader, covering leader's 6
      const lFwd = forwardFromYawPitch(leaderBrain.lastYaw, 0);
      const lRight = new THREE.Vector3(-lFwd.z, 0, lFwd.x);
      targetPoint
        .copy(leaderBrain.lastPos)
        .addScaledVector(lRight, brain.formationOffset.x)
        .addScaledVector(lFwd, -brain.formationOffset.z);
      targetPoint.y = Math.max(38, leaderBrain.lastPos.y + brain.formationOffset.y);

      const distToSlot = enemy.position.distanceTo(targetPoint);
      desiredSpeed = THREE.MathUtils.clamp(leaderBrain.energySpeed + (distToSlot - 15) * 0.45, 46, 72);
    } else if (brain.maneuver === 'climb_extend') {
      // Extend away at an oblique flank angle while climbing to an energy perch above the Catalina
      const flankAngle = enemy.orbitOffset + time * 0.35 + (brain.index % 2 === 0 ? 0.65 : -0.65);
      const perchRadius = 290 + (brain.squadronId % 3) * 35;
      targetPoint.set(
        playerPos.x + Math.cos(flankAngle) * perchRadius,
        Math.max(85, playerPos.y + 68 + (brain.index % 2) * 14),
        playerPos.z + Math.sin(flankAngle) * perchRadius
      );
      desiredSpeed = 52; // Climbing trades speed for altitude
    } else if (brain.maneuver === 'boom_dive' || brain.maneuver === 'strafe_run') {
      // Aim ahead of the Catalina along a slightly offset slashing pass vector so we don't collide
      const leadTime = THREE.MathUtils.clamp(distToPlayer / this.fighterProjectileSpeed, 0.15, 1.4);
      const slashSide = brain.index % 2 === 0 ? 1 : -1;
      const playerRight = new THREE.Vector3(-playerVel.z, 0, playerVel.x);
      if (playerRight.lengthSq() < 1) {
        playerRight.set(1, 0, 0);
      } else {
        playerRight.normalize();
      }
      // Offset shrinks when far, opens slightly when close to guarantee a clean slashing pass
      const passOffset = distToPlayer < 175 ? 24 * slashSide : 10 * slashSide;
      targetPoint
        .copy(playerPos)
        .addScaledVector(playerVel, leadTime * profile.leadAccuracy)
        .addScaledVector(playerRight, passOffset);
      targetPoint.y = Math.max(30, playerPos.y + (brain.maneuver === 'boom_dive' ? 8 : 2));
      desiredSpeed = brain.maneuver === 'boom_dive' ? 76 : 64;
      maxTurnRate = 1.85 * profile.turnRateMult;
    } else {
      // High-altitude Combat Air Patrol (CAP) racetrack around player theater
      const capAngle = time * 0.32 + enemy.orbitOffset;
      const capRadius = 360 + (brain.index % 3) * 45;
      targetPoint.set(
        playerPos.x + Math.cos(capAngle) * capRadius,
        Math.max(95, playerPos.y + 55),
        playerPos.z + Math.sin(capAngle) * capRadius
      );
      desiredSpeed = 56;
    }

    // Stay on the old heading during a forced overshoot. Defensive breaks,
    // separation at close range and island avoidance always take priority.
    const pursuing=soloPursuit && (brain.maneuver==='boom_dive' || brain.maneuver==='strafe_run');
    if(!pursuing)brain.pursuit=undefined;
    const overshooting=pursuing && pursuitDelay(brain,enemy,toPlayer,distToPlayer,playerVel,safeDt,profile.reactionSeconds);
    if(overshooting){
      forwardFromYawPitch(enemy.yaw,enemy.pitch,targetPoint).multiplyScalar(180).add(enemy.position);
      targetPoint.y=Math.max(30,targetPoint.y);
    }

    // --- Volcanic Island Terrain Avoidance ---
    const avoidance = this.computeFighterIslandAvoidance(enemy.position, enemy.yaw, islands);
    if (avoidance.active) {
      targetPoint.addScaledVector(avoidance.lateralOffset, 150);
      targetPoint.y = Math.max(targetPoint.y, avoidance.minSafeAltitude);
      maxTurnRate *= 1.35;
      maxPitchRate *= 1.35;
    }

    // --- Steering & Energy Physics ---
    const toTarget = targetPoint.clone().sub(enemy.position);
    const desiredYaw = Math.atan2(-toTarget.x, -toTarget.z);
    const yawDiff = wrapAngle(desiredYaw - enemy.yaw);
    const yawStep = THREE.MathUtils.clamp(yawDiff, -maxTurnRate * safeDt, maxTurnRate * safeDt);
    const nextYaw = wrapAngle(enemy.yaw + yawStep);

    const horizDist = Math.hypot(toTarget.x, toTarget.z) + 0.01;
    const desiredPitch = THREE.MathUtils.clamp(Math.atan2(toTarget.y, horizDist), -0.62, 0.52);
    const nextPitch = THREE.MathUtils.lerp(enemy.pitch, desiredPitch, Math.min(1, safeDt * maxPitchRate));

    // Energy conservation: diving builds speed, climbing bleeds speed
    const gravityAccel = -Math.sin(nextPitch) * 26;
    const speedTarget = THREE.MathUtils.clamp(desiredSpeed + gravityAccel * 0.55, 42, 86);
    brain.energySpeed = THREE.MathUtils.lerp(brain.energySpeed, speedTarget, Math.min(1, safeDt * 1.4));

    // Coordinated bank angle (Three.js YXZ with forward = -Z: positive yawRate = left turn = positive roll)
    const yawRate = yawStep / safeDt;
    const targetRoll = THREE.MathUtils.clamp(yawRate * 0.62, -1.18, 1.18);
    brain.roll = THREE.MathUtils.lerp(brain.roll, targetRoll, Math.min(1, safeDt * 5.2));

    const velocity = forwardFromYawPitch(nextYaw, nextPitch).multiplyScalar(brain.energySpeed);
    const position = enemy.position.clone().addScaledVector(velocity, safeDt);

    // Hard terrain & sea floor clearance safety net
    const floorAlt = Math.max(24, this.getTerrainHeightAt(position.x, position.z, islands) + 22);
    if (position.y < floorAlt) {
      position.y = floorAlt;
    }

    // Update cached brain transform for wingman cohesion
    brain.lastPos.copy(position);
    brain.lastVel.copy(velocity);
    brain.lastYaw = nextYaw;

    // --- Disciplined 3-5 Round Tracer Burst Firing Logic ---
    let shouldFire = false;
    const fireOrigin = position.clone();
    let fireDirection = forwardFromYawPitch(nextYaw, nextPitch);

    const forward = forwardFromYawPitch(nextYaw, nextPitch);
    const dirToPlayer = toPlayer.lengthSq() > 1e-4 ? toPlayer.clone().normalize() : forward;
    const alignment = forward.dot(dirToPlayer);
    const inAttackWindow = !overshooting &&
      (brain.maneuver === 'boom_dive' || brain.maneuver === 'strafe_run') &&
      distToPlayer > 75 &&
      distToPlayer < 410 &&
      alignment > 0.82;

    if (brain.burstRemaining > 0) {
      brain.burstShotTimer -= safeDt;
      if (brain.burstShotTimer <= 0) {
        if (alignment > 0.74 && distToPlayer < 430) {
          shouldFire = true;
          fireDirection = computeLeadDirection(
            fireOrigin,
            playerPos,
            playerVel,
            this.fighterProjectileSpeed,
            profile.leadAccuracy,
            profile.spreadRad
          );
          brain.burstRemaining -= 1;
          brain.burstShotTimer = 0.11; // ~9 rounds/sec rapid WWII wing-gun burst
          if (brain.burstRemaining <= 0) {
            brain.burstCooldown = (1.15 + Math.random() * 0.65) * profile.burstCooldownMult;
          }
        } else {
          // Target slid out of gunsight — cease fire and conserve burst
          brain.burstRemaining = 0;
          brain.burstCooldown = 0.65 * profile.burstCooldownMult;
        }
      }
    } else if (inAttackWindow && brain.burstCooldown <= 0) {
      // Begin a fresh 3-5 round disciplined burst
      const burstSpan = profile.burstMax - profile.burstMin + 1;
      brain.burstRemaining = profile.burstMin + Math.floor(Math.random() * burstSpan);
      brain.burstShotTimer = 0;
      shouldFire = true;
      fireDirection = computeLeadDirection(
        fireOrigin,
        playerPos,
        playerVel,
        this.fighterProjectileSpeed,
        profile.leadAccuracy,
        profile.spreadRad
      );
      brain.burstRemaining -= 1;
      brain.burstShotTimer = 0.11;
    }

    const emitWingtipContrail = Math.abs(brain.roll) > 0.72 && brain.energySpeed > 60;

    return {
      yaw: nextYaw,
      pitch: nextPitch,
      roll: brain.roll,
      speed: brain.energySpeed,
      velocity,
      position,
      maneuver: brain.maneuver,
      role: brain.role,
      shouldFire,
      fireOrigin,
      fireDirection,
      projectileSpeed: this.fighterProjectileSpeed,
      projectileDamage: profile.fighterDamage,
      fireCooldown: brain.burstCooldown,
      isEvading: brain.maneuver === 'break_turn',
      overshooting,
      emitWingtipContrail,
    };
  }

  public stepGunboat(
    enemy: GunboatStateLike,
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    difficulty: Difficulty,
    islands: IslandInfo[]
  ): GunboatAIOutput {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    const profile = DIFFICULTY_PROFILES[difficulty];

    let brain = this.brains.get(enemy.id);
    if (!brain) {
      brain = this.registerEnemy(enemy.id, 'gunboat', this.brains.size);
    }

    if (!brain.patrolCenter) {
      brain.patrolCenter = enemy.position.clone();
      brain.patrolCenter.y = 0;
    }

    brain.evadeCooldown = Math.max(0, brain.evadeCooldown - safeDt);
    brain.flakCooldown = Math.max(0, brain.flakCooldown - safeDt);
    brain.burstCooldown = Math.max(0, brain.burstCooldown - safeDt);

    // Advance patrol waypoint along naval orbit
    brain.patrolAngle += brain.patrolDir * safeDt * 0.11;
    const patrolTarget = new THREE.Vector3(
      brain.patrolCenter.x + Math.cos(brain.patrolAngle) * brain.patrolRadius,
      0,
      brain.patrolCenter.z + Math.sin(brain.patrolAngle) * brain.patrolRadius
    );

    const toPlayer = playerPos.clone().sub(enemy.position);
    const distToPlayer = toPlayer.length();
    const horizToPlayer = new THREE.Vector3(toPlayer.x, 0, toPlayer.z);
    const horizDist = horizToPlayer.length();

    // Desired heading: blend naval patrol course with angling hull broadside (~70 deg) to keep AA deck guns bearing
    let desiredDir = patrolTarget.clone().sub(enemy.position);
    desiredDir.y = 0;
    if (desiredDir.lengthSq() < 1) {
      desiredDir.set(-Math.sin(enemy.yaw), 0, -Math.cos(enemy.yaw));
    } else {
      desiredDir.normalize();
    }

    if (horizDist < 520 && horizDist > 20) {
      const toPlayerNorm = horizToPlayer.clone().normalize();
      // Broadside tangent vector so deck guns have unobstructed arcs
      const broadside = new THREE.Vector3(
        -toPlayerNorm.z * brain.patrolDir,
        0,
        toPlayerNorm.x * brain.patrolDir
      );
      desiredDir.lerp(broadside, 0.58).normalize();
    }

    // Island shoreline repulsion for naval vessels
    const shoreAvoid = this.computeGunboatIslandAvoidance(enemy.position, islands);
    if (shoreAvoid.lengthSq() > 0.001) {
      desiredDir.addScaledVector(shoreAvoid, 2.2).normalize();
    }

    const desiredYaw = Math.atan2(-desiredDir.x, -desiredDir.z);
    const yawDiff = wrapAngle(desiredYaw - enemy.yaw);
    const maxRudderRate = brain.evadeCooldown > 0 ? 0.52 : 0.34;
    const yawStep = THREE.MathUtils.clamp(yawDiff, -maxRudderRate * safeDt, maxRudderRate * safeDt);
    const nextYaw = wrapAngle(enemy.yaw + yawStep);

    const speed = brain.evadeCooldown > 0 ? 14.5 : 11.5;
    const velocity = new THREE.Vector3(-Math.sin(nextYaw) * speed, 0, -Math.cos(nextYaw) * speed);
    const position = enemy.position.clone().addScaledVector(velocity, safeDt);

    // Gentle hull roll in turns + ocean swell
    const roll = THREE.MathUtils.clamp((yawStep / safeDt) * 0.22, -0.14, 0.14) +
      Math.sin(time * 1.8 + enemy.orbitOffset) * 0.045;

    brain.lastPos.copy(position);
    brain.lastVel.copy(velocity);
    brain.lastYaw = nextYaw;

    // Deck AA turret bearing toward the Catalina
    const turretYaw = Math.atan2(-toPlayer.x, -toPlayer.z);
    const tracerOrigin = position.clone().add(new THREE.Vector3(0, 4.6, 0));

    // --- Direct AA Tracer Volley (2-3 round bursts) ---
    let shouldFireTracer = false;
    let tracerDirection = new THREE.Vector3(0, 1, 0);

    if (brain.tracerBurstRemaining > 0) {
      brain.tracerShotTimer -= safeDt;
      if (brain.tracerShotTimer <= 0 && distToPlayer < 480) {
        shouldFireTracer = true;
        tracerDirection = computeLeadDirection(
          tracerOrigin,
          playerPos,
          playerVel,
          this.gunboatTracerSpeed,
          profile.leadAccuracy * 0.9,
          profile.spreadRad * 1.25
        );
        brain.tracerBurstRemaining -= 1;
        brain.tracerShotTimer = 0.18;
        if (brain.tracerBurstRemaining <= 0) {
          brain.burstCooldown = (1.65 + Math.random() * 0.7) * profile.burstCooldownMult;
        }
      }
    } else if (distToPlayer < 460 && brain.burstCooldown <= 0) {
      brain.tracerBurstRemaining = difficulty === 'ace' ? 3 : 2;
      brain.tracerShotTimer = 0;
      shouldFireTracer = true;
      tracerDirection = computeLeadDirection(
        tracerOrigin,
        playerPos,
        playerVel,
        this.gunboatTracerSpeed,
        profile.leadAccuracy * 0.9,
        profile.spreadRad * 1.25
      );
      brain.tracerBurstRemaining -= 1;
      brain.tracerShotTimer = 0.18;
    }

    // --- Timed-Fuse WWII Black AA Flak Bursts ---
    // Detonates slightly ahead of the Catalina's flight path to fill the sky with dramatic flak clouds!
    let flakBurstPos: THREE.Vector3 | null = null;
    if (distToPlayer > 75 && distToPlayer < 560 && playerPos.y > 14 && brain.flakCooldown <= 0) {
      const leadSeconds = 0.65 + Math.random() * 0.65;
      const scatter = difficulty === 'ace' ? 14 : difficulty === 'veteran' ? 22 : 30;
      flakBurstPos = playerPos
        .clone()
        .addScaledVector(playerVel, leadSeconds)
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 2 * scatter,
            (Math.random() - 0.35) * scatter * 0.7,
            (Math.random() - 0.5) * 2 * scatter
          )
        );
      flakBurstPos.y = Math.max(18, flakBurstPos.y);
      brain.flakCooldown = profile.flakCooldown * (0.8 + Math.random() * 0.45);
    }

    return {
      yaw: nextYaw,
      pitch: 0,
      roll,
      speed,
      velocity,
      position,
      shouldFireTracer,
      tracerOrigin,
      tracerDirection,
      tracerSpeed: this.gunboatTracerSpeed,
      tracerDamage: profile.gunboatTracerDamage,
      fireCooldown: brain.burstCooldown,
      flakBurstPos,
      flakDamage: profile.flakDamage,
      flakRadius: 22,
      turretYaw,
    };
  }

  private getTerrainHeightAt(x: number, z: number, islands: IslandInfo[]): number {
    let maxH = 0;
    for (const isl of islands) {
      const dist = Math.hypot(x - isl.x, z - isl.z);
      if (dist < isl.radius) {
        const t = 1 - dist / isl.radius;
        const h = Math.pow(t, 1.35) * isl.peakHeight * 0.92;
        if (h > maxH) maxH = h;
      }
    }
    return maxH;
  }

  private computeFighterIslandAvoidance(
    pos: THREE.Vector3,
    yaw: number,
    islands: IslandInfo[]
  ): { active: boolean; lateralOffset: THREE.Vector3; minSafeAltitude: number } {
    const fwd = forwardFromYawPitch(yaw, 0);
    const lookAhead = pos.clone().addScaledVector(fwd, 130);
    const lateralOffset = new THREE.Vector3();
    let active = false;
    let minSafeAltitude = 28;

    for (const isl of islands) {
      const safeRadius = isl.radius + 55;
      const dNow = Math.hypot(pos.x - isl.x, pos.z - isl.z);
      const dAhead = Math.hypot(lookAhead.x - isl.x, lookAhead.z - isl.z);

      if (dNow < safeRadius || dAhead < safeRadius) {
        const clearance = isl.peakHeight + 30;
        if (pos.y < clearance) {
          active = true;
          minSafeAltitude = Math.max(minSafeAltitude, clearance);
          const awayX = pos.x - isl.x;
          const awayZ = pos.z - isl.z;
          const len = Math.hypot(awayX, awayZ) || 1;
          const weight = 1 - Math.min(dNow, dAhead) / safeRadius;
          lateralOffset.x += (awayX / len) * (0.6 + weight);
          lateralOffset.z += (awayZ / len) * (0.6 + weight);
        }
      }
    }

    if (active && lateralOffset.lengthSq() > 1e-4) {
      lateralOffset.normalize();
    }

    return { active, lateralOffset, minSafeAltitude };
  }

  private computeGunboatIslandAvoidance(pos: THREE.Vector3, islands: IslandInfo[]): THREE.Vector3 {
    const steer = new THREE.Vector3();
    for (const isl of islands) {
      const safeRadius = isl.radius + 68;
      const dx = pos.x - isl.x;
      const dz = pos.z - isl.z;
      const dist = Math.hypot(dx, dz);
      if (dist < safeRadius && dist > 0.01) {
        const urgency = Math.pow(1 - dist / safeRadius, 1.3);
        steer.x += (dx / dist) * urgency;
        steer.z += (dz / dist) * urgency;
      }
    }
    return steer;
  }
}
