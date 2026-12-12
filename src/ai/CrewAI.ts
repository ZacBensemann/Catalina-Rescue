import * as THREE from 'three';
import { AircraftStats, GunnerInput, OpsInput, PilotInput } from '../types';
import { CatalinaAircraft } from '../entities/Catalina';
import { EnemyUnit, WorldObjective } from '../entities/MissionEntities';
import { PacificWorld } from '../world/PacificWorld';

export class CrewAI {
  public computePilotInput(
    aircraft: CatalinaAircraft,
    objectives: WorldObjective[],
    world: PacificWorld,
    extractionReady: boolean
  ): PilotInput {
    // Choose nearest active objective, or the Seaplane Tender once extraction is ready
    let targetPos = world.tenderPosition.clone();
    let targetAlt = 26;
    let isOrbitingObjective = false;

    if (!extractionReady) {
      let bestDist = Infinity;
      for (const obj of objectives) {
        if (obj.completed) continue;
        const d = aircraft.position.distanceTo(obj.position);
        if (d < bestDist) {
          bestDist = d;
          targetPos = obj.position.clone();
          targetAlt = bestDist < 140 ? 15 : 36;
          isOrbitingObjective = bestDist < 72;
        }
      }
    }

    // If close to an objective, circle slowly around it so Ops can finish winching/defusing
    if (isOrbitingObjective) {
      const angleToShip = Math.atan2(aircraft.position.z - targetPos.z, aircraft.position.x - targetPos.x);
      const tangentAngle = angleToShip + 0.65;
      targetPos.x += Math.cos(tangentAngle) * 48;
      targetPos.z += Math.sin(tangentAngle) * 48;
    }

    // Avoid islands ahead
    const lookAhead = aircraft.position.clone().addScaledVector(aircraft.getForwardVector(), 95);
    const terrainAhead = world.getIslandCollisionHeight(lookAhead.x, lookAhead.z);
    if (terrainAhead > 0) {
      targetAlt = Math.max(targetAlt, terrainAhead + 32);
    }

    const dx = targetPos.x - aircraft.position.x;
    const dz = targetPos.z - aircraft.position.z;
    const desiredYaw = Math.atan2(-dx, -dz);
    const yawErr = Math.atan2(Math.sin(desiredYaw - aircraft.yaw), Math.cos(desiredYaw - aircraft.yaw));

    // Bank right (+) turns yaw negative (-), so roll = -yawErr
    const roll = THREE.MathUtils.clamp(-yawErr * 1.35, -0.85, 0.85);
    const altErr = targetAlt - aircraft.position.y;
    const pitch = THREE.MathUtils.clamp(altErr * 0.035 - aircraft.pitch * 1.4, -0.55, 0.55);
    const throttle = isOrbitingObjective ? 0.34 : 0.72;

    return {
      pitch,
      roll,
      yaw: THREE.MathUtils.clamp(-yawErr * 0.4, -0.4, 0.4),
      throttle,
      throttleDelta: 0,
      useAbsoluteThrottle: true,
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
