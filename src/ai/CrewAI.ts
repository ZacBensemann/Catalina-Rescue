import * as THREE from 'three';
import type { AircraftStats, GunnerInput, OpsInput, PilotInput } from '../types';
import type { CatalinaAircraft } from '../entities/Catalina';
import type { EnemyUnit, WorldObjective } from '../entities/MissionEntities';
import type { PacificWorld } from '../world/PacificWorld';
import type { FlightDynamics } from '../physics/FlightDynamics';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class CrewAI {
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private destination?: WorldObjective;

  // Check the ground track against island silhouettes. Choose an unobstructed
  // heading before applying wind correction, allowing room for roll-in and drift.
  private route(pos: THREE.Vector3, velocity: THREE.Vector3, world: PacificWorld) {
    const dx = this.tmpTarget.x - pos.x;
    const dz = this.tmpTarget.z - pos.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 100) return;
    const course = Math.atan2(dx, -dz);
    const track = Math.atan2(velocity.x, -velocity.z);
    let best = Infinity;
    let heading = course;
    for (let step = 0; step <= 48; step++) {
      const offset = Math.ceil(step / 2) * (step % 2 ? 1 : -1) * Math.PI / 36;
      const candidate = course + offset;
      const x = Math.sin(candidate), z = -Math.cos(candidate);
      let cost = Math.abs(offset) + 0.28 * (1 - Math.cos(candidate - track));
      if (cost > best) continue;
      for (const island of world.islands) {
        const ix = island.x - pos.x, iz = island.z - pos.z;
        const ahead = ix*x + iz*z;
        if (ahead <= 0 || ahead > Math.min(540, distance)) continue;
        const clearance = Math.abs(ix*z - iz*x) - island.radius;
        const margin = Math.min(85, Math.hypot(ix,iz) - island.radius);
        cost += Math.max(0, margin - clearance) * 0.09;
      }
      if (cost < best) {
        best = cost;
        heading = candidate;
      }
      if (step === 0 && cost < 0.6) return;
    }
    this.tmpTarget.set(pos.x + Math.sin(heading)*distance, 0, pos.z - Math.cos(heading)*distance);
  }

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
    let inPickupZone = false;
    let isApproachingObjective = false;

    if (!extractionReady) {
      // Commit until pickup so the target cannot switch halfway through a turn.
      if (!this.destination || this.destination.completed || !objectives.includes(this.destination)) {
        this.destination = undefined;
        let bestCost = Infinity;
        for (const obj of objectives) {
          if (obj.completed) continue;
          const d = pos.distanceTo(obj.position);
          const ahead = ((obj.position.x-pos.x)*fwd.x + (obj.position.z-pos.z)*fwd.z) / Math.max(1,d);
          const cost = d + 230 * (1 - ahead);
          if (cost < bestCost) {
            bestCost = cost;
            this.destination = obj;
          }
        }
      }
      if (this.destination) {
        this.tmpTarget.copy(this.destination.position);
        const d = pos.distanceTo(this.tmpTarget);
        isApproachingObjective = d < 510;
        inPickupZone = d < 70;
        targetAlt = d < 260 ? 28 : 44;
      }
    } else {
      this.destination = undefined;
      const tenderDist = pos.distanceTo(world.tenderPosition);
      isApproachingObjective = tenderDist < 220;
      targetAlt = tenderDist < 180 ? 24 : 38;
    }

    this.route(pos, vel, world);

    // Correct the approach line for crosswind using ground track versus nose direction.
    // A fixed-wing aircraft cannot orbit inside the 70 m hoist radius.
    if (isApproachingObjective && !isOnWater) {
      const drift = vel.x * right.x + vel.z * right.z;
      const leadTime = Math.min(7, pos.distanceTo(this.tmpTarget) / Math.max(25, airspeed));
      this.tmpTarget.x -= right.x * drift * leadTime;
      this.tmpTarget.z -= right.z * drift * leadTime;
    }

    // Protect the current turn, even while the desired course is clear.
    const speed = Math.max(1, Math.hypot(vel.x, vel.z));
    for (let look = 30; look <= 270; look += 30) {
      const ahead = world.getIslandCollisionHeight(pos.x + vel.x*look/speed, pos.z + vel.z*look/speed);
      if (ahead > 0) targetAlt = Math.max(targetAlt, ahead + 44);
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
    if (inPickupZone && targetAlt < 48) yawErr = 0;
    // If the current velocity is already taking us inside a ridge, turn
    // immediately toward its nearer edge instead of tracking the next leg.
    let escape = false;
    for (const island of world.islands) {
      const ix = island.x - pos.x, iz = island.z - pos.z;
      const ahead = (ix * vel.x + iz * vel.z) / speed;
      const side = (iz * vel.x - ix * vel.z) / speed;
      if (ahead > 0 && ahead < island.radius + 130 && Math.abs(side) < island.radius - 15
        && pos.y < island.peakHeight && Math.hypot(ix, iz) < island.radius + 110) {
        yawErr = side > 0 ? 1 : -1;
        escape = true;
        break;
      }
    }
    const maxBankRad = escape ? 0.89 : inPickupZone ? 0.12 : 0.74;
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
    const onFinal = (isApproachingObjective && !extractionReady) || Math.abs(yawErr)>0.5;
    const flaps = onFinal ? 1 : 0;
    const targetSpeed = onFinal ? 34 : 49;
    const speedErr = targetSpeed - airspeed;
    const climbThrottle = Math.max(0, altErr * 0.008);
    const throttle = clamp((onFinal ? 0.49 : 0.52) + speedErr * 0.085 + climbThrottle, 0.05, 0.96);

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
