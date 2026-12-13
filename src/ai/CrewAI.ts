import * as THREE from 'three';
import { AircraftStats, GunnerInput, OpsInput, PilotInput } from '../types';
import { CatalinaAircraft } from '../entities/Catalina';
import { EnemyUnit, WorldObjective } from '../entities/MissionEntities';
import { PacificWorld } from '../world/PacificWorld';
import { FlightDynamics } from '../physics/FlightDynamics';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class CrewAI {
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly tmpProbe = new THREE.Vector3();

  /**
   * Computes authentic 6-DOF quaternion pilot inputs for the AI copilot.
   * Works seamlessly with either `FlightDynamics` directly or `CatalinaAircraft`'s quaternion transform,
   * auto-deploying takeoff/approach flaps, preventing stalls, recovering from unusual attitudes,
   * and banking smoothly around volcanic islands.
   */
  public computePilotInput(
    aircraft: CatalinaAircraft,
    objectives: WorldObjective[],
    world: PacificWorld,
    extractionReady: boolean,
    flight?: FlightDynamics
  ): PilotInput {
    // 1. Read quaternion basis vectors & attitude (gimbal-lock free!)
    const pos = flight ? flight.position : aircraft.position;
    const vel = flight ? flight.velocity : aircraft.velocity;
    const fwd = flight ? flight.getForwardVector(this.tmpFwd) : aircraft.getForwardVector(this.tmpFwd);
    const right = flight ? flight.getRightVector(this.tmpRight) : aircraft.getRightVector(this.tmpRight);
    const up = flight
      ? flight.getUpVector(this.tmpUp)
      : this.tmpUp.set(0, 1, 0).applyQuaternion(aircraft.root.quaternion).normalize();

    const curHeading = flight ? flight.getHeadingRad() : Math.atan2(-fwd.x, -fwd.z);
    const curPitch = Math.asin(clamp(fwd.y, -1, 1));
    const curBank = Math.atan2(-right.y, up.y); // + = bank right (-PI..PI)
    const airspeed = flight ? flight.telemetry.airspeedMs : vel.length();
    const isStalling = flight ? flight.telemetry.isStalling : aircraft.isStalling;
    const stallMargin = flight ? flight.telemetry.stallMargin : isStalling ? 0 : 1;
    const isOnWater = flight ? flight.telemetry.isOnWater : aircraft.isOnWater;
    const angVel = flight ? flight.angularVelocity : null;

    // 2. Select nearest active objective, or Seaplane Tender when extraction is ready
    this.tmpTarget.copy(world.tenderPosition);
    let targetAlt = 34;
    let isOrbitingObjective = false;
    let isApproachingObjective = false;

    if (!extractionReady) {
      let bestDist = Infinity;
      for (const obj of objectives) {
        if (obj.completed) continue;
        const d = pos.distanceTo(obj.position);
        if (d < bestDist) {
          bestDist = d;
          this.tmpTarget.copy(obj.position);
          isApproachingObjective = bestDist < 190;
          isOrbitingObjective = bestDist < 84;
          targetAlt = bestDist < 140 ? 22 : 40;
        }
      }
    } else {
      const tenderDist = pos.distanceTo(world.tenderPosition);
      isApproachingObjective = tenderDist < 220;
      targetAlt = tenderDist < 180 ? 24 : 38;
    }

    // Orbit steadily around active rescue raft / mine so Ops can finish winching/defusing
    if (isOrbitingObjective) {
      const angleFromObj = Math.atan2(pos.z - this.tmpTarget.z, pos.x - this.tmpTarget.x);
      const tangentAngle = angleFromObj + 0.62;
      this.tmpTarget.x += Math.cos(tangentAngle) * 56;
      this.tmpTarget.z += Math.sin(tangentAngle) * 56;
    }

    // 3. Multi-distance volcanic island terrain avoidance (climb + lateral deflection)
    let islandSteerBias = 0;
    const horizFwdX = Math.hypot(fwd.x, fwd.z) > 0.05 ? fwd.x / Math.hypot(fwd.x, fwd.z) : -Math.sin(curHeading);
    const horizFwdZ = Math.hypot(fwd.x, fwd.z) > 0.05 ? fwd.z / Math.hypot(fwd.x, fwd.z) : -Math.cos(curHeading);

    for (const lookDist of [80, 155, 230]) {
      this.tmpProbe.set(pos.x + horizFwdX * lookDist, pos.y, pos.z + horizFwdZ * lookDist);
      const hAhead = world.getIslandCollisionHeight(this.tmpProbe.x, this.tmpProbe.z);
      if (hAhead > 0) {
        targetAlt = Math.max(targetAlt, hAhead + 42);
      }
    }

    // Lateral steering around steep volcanic peaks if flying below their crest
    for (const isl of world.islands) {
      const dx = isl.x - pos.x;
      const dz = isl.z - pos.z;
      const dist = Math.hypot(dx, dz);
      const avoidR = isl.radius + 115;
      if (dist < avoidR && pos.y < isl.peakHeight + 25) {
        const aheadDot = (dx * horizFwdX + dz * horizFwdZ) / Math.max(1, dist);
        if (aheadDot > 0.25) {
          // Determine whether island center is to our right or left and bank away
          const rightDot = (dx * right.x + dz * right.z) / Math.max(1, dist);
          const urgency = (1 - dist / avoidR) * aheadDot;
          islandSteerBias += (rightDot >= 0 ? -1 : 1) * urgency * 1.1;
          targetAlt = Math.max(targetAlt, isl.peakHeight + 36);
        }
      }
    }

    // 4. Water takeoff mode: wings level, takeoff flaps, full power, smooth rotation on the step
    if (isOnWater) {
      const dx = this.tmpTarget.x - pos.x;
      const dz = this.tmpTarget.z - pos.z;
      const desiredHeading = Math.atan2(-dx, -dz);
      const yawErr = Math.atan2(Math.sin(desiredHeading - curHeading), Math.cos(desiredHeading - curHeading));
      const rotatePitch = airspeed > 23 ? 0.45 : 0.12;
      const rollCmd = clamp(-curBank * 1.6, -0.6, 0.6);
      return {
        pitch: clamp(rotatePitch - curPitch * 1.2, -0.3, 0.65),
        roll: rollCmd,
        yaw: clamp(-yawErr * 0.7, -0.65, 0.65),
        throttle: 1.0,
        throttleDelta: 0,
        useAbsoluteThrottle: true,
        flaps: 0.5,
        trimPitch: 0.04,
      };
    }

    // 5. Unusual-attitude (inverted) & stall recovery protection
    if (up.y < 0.15) {
      const rollRighting = curBank >= 0 ? -0.95 : 0.95;
      return {
        pitch: -0.15,
        roll: rollRighting,
        yaw: 0,
        throttle: 0.95,
        throttleDelta: 0,
        useAbsoluteThrottle: true,
        flaps: 0,
        trimPitch: 0,
      };
    }

    if (isStalling || stallMargin < 0.28 || airspeed < 29) {
      const rollDamp = angVel ? angVel.z * 0.35 : 0;
      return {
        pitch: clamp((-0.14 - curPitch) * 1.6, -0.65, 0.2),
        roll: clamp(-curBank * 1.2 + rollDamp, -0.75, 0.75),
        yaw: clamp(-curBank * 0.35, -0.45, 0.45),
        throttle: 1.0,
        throttleDelta: 0,
        useAbsoluteThrottle: true,
        flaps: airspeed < 34 ? 0.5 : 0,
        trimPitch: 0,
      };
    }

    // 6. Coordinated 6-DOF bank-to-turn navigation & altitude hold
    const dx = this.tmpTarget.x - pos.x;
    const dz = this.tmpTarget.z - pos.z;
    const desiredHeading = Math.atan2(-dx, -dz);
    let yawErr = Math.atan2(Math.sin(desiredHeading - curHeading), Math.cos(desiredHeading - curHeading));
    // Apply lateral island avoidance bias (yawErr > 0 = turn left, < 0 = turn right)
    yawErr = clamp(yawErr - islandSteerBias, -Math.PI, Math.PI);

    // Bank right (+) turns heading right (-yawErr)
    const maxBankRad = isOrbitingObjective ? 0.56 : 0.74; // ~32 deg orbit, ~42 deg transit
    const desiredBank = clamp(-yawErr * 1.15, -maxBankRad, maxBankRad);
    const bankErr = desiredBank - curBank;
    // Note: body angularVelocity.z is negative for banking right, so damping adds +angVel.z
    const rollRateDamp = angVel ? angVel.z * 0.32 : 0;
    const roll = clamp(bankErr * 1.65 + rollRateDamp, -0.85, 0.85);

    // Altitude hold with vertical-speed damping + turn lift compensation
    const altErr = targetAlt - pos.y;
    const desiredPitch = clamp(altErr * 0.015 - vel.y * 0.022, -0.24, 0.3);
    const turnLiftComp = Math.abs(Math.sin(curBank)) * 0.16;
    const pitchRateDamp = angVel ? -angVel.x * 0.38 : 0;
    const pitch = clamp((desiredPitch - curPitch) * 2.1 + turnLiftComp + pitchRateDamp, -0.58, 0.62);

    // Coordinated rudder input into turn
    const yaw = clamp(desiredBank * 0.28 - yawErr * 0.18, -0.42, 0.42);

    // Smart flap & throttle scheduling for safe approach & cruise
    let flaps = 0;
    let targetSpeed = 54;
    if (isOrbitingObjective) {
      flaps = airspeed < 48 ? 1.0 : 0.5;
      targetSpeed = 35;
    } else if (isApproachingObjective) {
      flaps = airspeed < 52 ? 0.5 : 0;
      targetSpeed = 42;
    }

    const speedErr = targetSpeed - airspeed;
    const climbThrottle = Math.max(0, altErr * 0.008);
    const throttle = clamp(0.62 + speedErr * 0.028 + climbThrottle, 0.32, 0.96);

    return {
      pitch,
      roll,
      yaw,
      throttle,
      throttleDelta: 0,
      useAbsoluteThrottle: true,
      flaps,
      trimPitch: 0,
    };
  }

  public computeGunnerAimAndFire(
    aircraft: CatalinaAircraft,
    enemies: EnemyUnit[],
    stats: AircraftStats,
    camera: THREE.PerspectiveCamera
  ): { input: GunnerInput; worldTargetDir: THREE.Vector3 | null } {
    let bestEnemy: EnemyUnit | null = null;
    let bestDist = 480;

    for (const enemy of enemies) {
      const d = aircraft.position.distanceTo(enemy.position);
      if (d < bestDist) {
        bestDist = d;
        bestEnemy = enemy;
      }
    }

    if (!bestEnemy) {
      return {
        input: { aimX: 0, aimY: 0, fire: false, altFire: false },
        worldTargetDir: null,
      };
    }

    // Compute velocity-lead point
    const travelTime = bestDist / stats.bulletSpeed;
    const leadPos = bestEnemy.position.clone().addScaledVector(bestEnemy.velocity, travelTime * 0.85);
    const worldDir = leadPos.clone().sub(aircraft.position).normalize();

    // Project lead point to screen coords for HUD reticle visualization
    const proj = leadPos.clone().project(camera);
    const aimX = THREE.MathUtils.clamp(proj.x, -0.85, 0.85);
    const aimY = THREE.MathUtils.clamp(proj.y, -0.85, 0.85);

    return {
      input: {
        aimX,
        aimY,
        fire: bestDist < 430,
        altFire: false,
      },
      worldTargetDir: worldDir,
    };
  }

  public computeOpsInput(
    aircraft: CatalinaAircraft,
    objectives: WorldObjective[],
    repairCooldown: number
  ): OpsInput {
    let nearObjective = false;
    for (const obj of objectives) {
      if (obj.completed) continue;
      const horizDist = Math.hypot(aircraft.position.x - obj.position.x, aircraft.position.z - obj.position.z);
      if (horizDist < 74 && aircraft.position.y < 52) {
        nearObjective = true;
        break;
      }
    }

    const needRepair = aircraft.hull / aircraft.maxHull < 0.65 && repairCooldown <= 0;
    return {
      interact: nearObjective,
      repair: needRepair,
      flare: false,
    };
  }
}
