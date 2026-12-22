import * as THREE from 'three';
import type { ObjectiveType } from '../types';

export type WinchMode = 'air_winch' | 'water_rescue' | 'idle';

export type LandingGrade =
  | 'BUTTER TOUCHDOWN (+150)'
  | 'SOLID LANDING (+75)'
  | 'HARD SPLASHDOWN'
  | 'STEEP IMPACT';

export interface WinchObjectiveInput {
  id: string;
  type: ObjectiveType;
  position: THREE.Vector3;
  progress: number;
  completed: boolean;
  ring?: THREE.Mesh;
}

export interface WinchCallbacks {
  onRescueComplete?: (objectiveId: string, mode: 'air_winch' | 'water_rescue', bonusScore: number, position: THREE.Vector3) => void;
  onTouchdownGrade?: (grade: LandingGrade, bonusScore: number, sinkRateMs: number, bankDeg: number) => void;
  onWarning?: (message: string) => void;
}

export interface WinchUpdateContext {
  gradeLanding?: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  isOnWater: boolean;
  airspeedKnots: number;
  verticalSpeedMs: number;
  altitudeMeters: number;
  bankDeg: number;
  gForce: number;
  interact: boolean;
  winchSpeed: number;
  opsRateScale?: number;
  windVector?: THREE.Vector3;
  waveHeight?: number;
  objectives: WinchObjectiveInput[];
  tenderPosition?: THREE.Vector3;
  extractionReady?: boolean;
  time: number;
}

export interface WinchState {
  active: boolean;
  mode: WinchMode;
  targetId: string | null;
  cableLength: number;
  cableExtension01: number;
  basketPos: THREE.Vector3;
  swayMeters: number;
  progress: number;
  statusText: string;
  warningText: string;
  lastLandingGrade: LandingGrade | null;
  landingGradeTimer: number;
  completedObjectiveId: string | null;
  bonusScore: number;
}

const CABLE_SEGMENTS = 12;
const MAX_CABLE_LENGTH = 45;
export const AIR_WINCH_RANGE = 70;
const AIR_WINCH_MAX_ALT = 48;
const AIR_WINCH_IDEAL_KT = 58;
const AIR_WINCH_MAX_NORMAL_KT = 75;
const AIR_WINCH_OFFTARGET_KT = 95;
const AIR_WINCH_MAX_G = 2.2;
const WATER_RESCUE_RANGE = 80;
const WATER_RESCUE_MAX_KT = 35;
const WATER_RESCUE_BONUS = 250;
const GRAVITY = 9.81;

const ANCHOR_LOCAL_OFFSET = new THREE.Vector3(0, -1.55, 2.2);

// Keep every other sector in a single indexed surface. No extra meshes,
// texture lookups or overdraw in the gaps between the navigation marks.
export function approachRing(radius:number,width:number,dashes:number){
  const g=new THREE.RingGeometry(radius-width/2,radius+width/2,dashes*2);
  const index=g.index!.array;
  for(let i=1;i<dashes;i++)index.copyWithin(i*6,i*12,i*12+6);
  g.setDrawRange(0,dashes*6);
  return g.rotateX(-Math.PI/2);
}

export class RescueWinchSystem {
  private readonly scene: THREE.Scene;
  private callbacks: WinchCallbacks;

  // 3D Winch Cable (12-point catenary/pendulum steel cable)
  private readonly cableGeo: THREE.BufferGeometry;
  private readonly cablePositions: Float32Array;
  private readonly cableLine: THREE.Line;
  private readonly cableMat: THREE.LineBasicMaterial;

  // 3D Rescue Basket / Harness Mesh
  private readonly basketGroup: THREE.Group;
  private readonly beaconMat: THREE.MeshBasicMaterial;
  private readonly survivorMesh: THREE.Group;

  // 3D Approach Glideslope & Water Guide Ring
  private readonly approachGroup: THREE.Group;
  private readonly guideRing: THREE.Mesh;
  private readonly guideRingMat: THREE.MeshBasicMaterial;
  private readonly guideInnerRing: THREE.Mesh;
  private readonly guideInnerRingMat: THREE.MeshBasicMaterial;
  private readonly chevrons: THREE.Mesh[] = [];
  private readonly chevronMat: THREE.MeshBasicMaterial;

  // Pendulum physics state
  private cableLength = 0;
  private readonly basketPos = new THREE.Vector3();
  private readonly basketVel = new THREE.Vector3();
  private readonly prevAircraftVel = new THREE.Vector3();
  private hasPrevVel = false;
  private basketInitialized = false;

  // Touchdown grading state
  private prevIsOnWater = false;
  private prevVerticalSpeedMs = 0;
  private prevBankDeg = 0;
  private prevAirspeedKnots = 0;
  private touchdownCooldown = 0;
  private warningCooldown = 0;
  private lastLandingGrade: LandingGrade | null = null;
  private landingGradeTimer = 0;

  // Scratch vectors (zero per-frame allocations)
  private readonly tmpAnchor = new THREE.Vector3();
  private readonly tmpAccel = new THREE.Vector3();
  private readonly tmpRel = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpWind = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpApproachDir = new THREE.Vector3();
  private readonly tmpTargetPos = new THREE.Vector3();

  private readonly state: WinchState;

  constructor(scene: THREE.Scene, callbacks: WinchCallbacks = {}) {
    this.scene = scene;
    this.callbacks = callbacks;

    // 1. Build 12-point steel winch cable
    this.cablePositions = new Float32Array(CABLE_SEGMENTS * 3);
    this.cableGeo = new THREE.BufferGeometry();
    this.cableGeo.setAttribute('position', new THREE.BufferAttribute(this.cablePositions, 3));
    this.cableMat = new THREE.LineBasicMaterial({
      color: 0xd9e3ec,
      transparent: true,
      opacity: 0.92,
    });
    this.cableLine = new THREE.Line(this.cableGeo, this.cableMat);
    this.cableLine.frustumCulled = false;
    this.cableLine.visible = false;
    this.scene.add(this.cableLine);

    // 2. Build detailed 3D orange-and-steel rescue harness/basket
    this.basketGroup = new THREE.Group();
    this.basketGroup.visible = false;

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x8b98a6,
      roughness: 0.38,
      metalness: 0.78,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x3b444f,
      roughness: 0.45,
      metalness: 0.72,
    });
    const orangeFloatMat = new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      emissive: 0x551600,
      emissiveIntensity: 0.35,
      roughness: 0.5,
      metalness: 0.1,
    });
    const harnessMat = new THREE.MeshStandardMaterial({
      color: 0xe6b84c,
      roughness: 0.75,
      metalness: 0.05,
    });

    // Lower steel basket ring
    const lowerRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.06, 8, 18), steelMat);
    lowerRing.rotation.x = Math.PI / 2;
    lowerRing.position.y = -0.35;
    this.basketGroup.add(lowerRing);

    // Bottom grated floor plate
    const floorPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.84, 0.08, 14), darkSteelMat);
    floorPlate.position.y = -0.38;
    this.basketGroup.add(floorPlate);

    // Upper international-orange flotation collar
    const floatCollar = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.14, 10, 20), orangeFloatMat);
    floatCollar.rotation.x = Math.PI / 2;
    floatCollar.position.y = 0.25;
    this.basketGroup.add(floatCollar);

    // 4 vertical cage ribs + 4 angled hoist bridle cables meeting at top shackle
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
      const cx = Math.cos(ang) * 0.94;
      const cz = Math.sin(ang) * 0.94;

      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.65, 6), steelMat);
      rib.position.set(cx, -0.05, cz);
      this.basketGroup.add(rib);

      const bridle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.38, 6), harnessMat);
      bridle.position.set(cx * 0.5, 0.78, cz * 0.5);
      bridle.lookAt(0, 1.4, 0);
      bridle.rotateX(Math.PI / 2);
      this.basketGroup.add(bridle);
    }

    // Hoist shackle & swivel hook at top of basket (y = 1.38)
    const shackle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.26, 8), darkSteelMat);
    shackle.position.y = 1.38;
    this.basketGroup.add(shackle);

    // Glowing rescue strobe beacon on collar
    this.beaconMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), this.beaconMat);
    beacon.position.set(0, 0.42, 0.95);
    this.basketGroup.add(beacon);

    // Downed pilot silhouette inside basket (visible once hoist passes 35%)
    this.survivorMesh = new THREE.Group();
    const vestMat = new THREE.MeshStandardMaterial({ color: 0xffcc29, roughness: 0.6 });
    const flightSuitMat = new THREE.MeshStandardMaterial({ color: 0x3b4a3f, roughness: 0.8 });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.56, 8), vestMat);
    torso.position.y = 0.05;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 8), flightSuitMat);
    head.position.y = 0.48;
    this.survivorMesh.add(torso, head);
    this.survivorMesh.visible = false;
    this.basketGroup.add(this.survivorMesh);

    this.scene.add(this.basketGroup);

    // 3. Build 3D Approach Glideslope Chevrons & Water Guide Ring
    this.approachGroup = new THREE.Group();
    this.approachGroup.visible = false;

    this.guideRingMat = new THREE.MeshBasicMaterial({
      color: 0x48e5ff,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.guideRingMat.forceSinglePass=true;
    this.guideRing = new THREE.Mesh(approachRing(25.75,1,20), this.guideRingMat);
    this.approachGroup.add(this.guideRing);

    this.guideInnerRingMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.guideInnerRingMat.forceSinglePass=true;
    this.guideInnerRing = new THREE.Mesh(approachRing(10,.68,12), this.guideInnerRingMat);
    this.approachGroup.add(this.guideInnerRing);

    this.chevronMat = new THREE.MeshBasicMaterial({
      color: 0x66f0ff,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const chevronGeo = this.createChevronGeometry();
    for (let i = 0; i < 5; i++) {
      const chev = new THREE.Mesh(chevronGeo, this.chevronMat);
      this.chevrons.push(chev);
      this.approachGroup.add(chev);
    }

    this.scene.add(this.approachGroup);

    this.state = {
      active: false,
      mode: 'idle',
      targetId: null,
      cableLength: 0,
      cableExtension01: 0,
      basketPos: this.basketPos.clone(),
      swayMeters: 0,
      progress: 0,
      statusText: 'STANDBY',
      warningText: '',
      lastLandingGrade: null,
      landingGradeTimer: 0,
      completedObjectiveId: null,
      bonusScore: 0,
    };
  }

  private createChevronGeometry(): THREE.BufferGeometry {
    // Clean V-shaped glideslope chevron pointing toward -Z
    const shape = new THREE.Shape();
    shape.moveTo(0, 3.6);
    shape.lineTo(6.2, -2.4);
    shape.lineTo(4.4, -3.6);
    shape.lineTo(0, 0.8);
    shape.lineTo(-4.4, -3.6);
    shape.lineTo(-6.2, -2.4);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    return geo;
  }

  public setCallbacks(callbacks: WinchCallbacks): void {
    this.callbacks = callbacks;
  }

  public getState(): WinchState {
    return this.state;
  }

  public reset(): void {
    this.cableLength = 0;
    this.basketVel.set(0, 0, 0);
    this.hasPrevVel = false;
    this.basketInitialized = false;
    this.prevIsOnWater = false;
    this.touchdownCooldown = 0;
    this.warningCooldown = 0;
    this.lastLandingGrade = null;
    this.landingGradeTimer = 0;
    this.cableLine.visible = false;
    this.basketGroup.visible = false;
    this.approachGroup.visible = false;

    this.state.active = false;
    this.state.mode = 'idle';
    this.state.targetId = null;
    this.state.cableLength = 0;
    this.state.cableExtension01 = 0;
    this.state.swayMeters = 0;
    this.state.progress = 0;
    this.state.statusText = 'STANDBY';
    this.state.warningText = '';
    this.state.lastLandingGrade = null;
    this.state.landingGradeTimer = 0;
    this.state.completedObjectiveId = null;
    this.state.bonusScore = 0;
  }

  public update(dt: number, ctx: WinchUpdateContext): WinchState {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    let frameBonus = 0;
    let completedId: string | null = null;
    let warningText = '';

    this.touchdownCooldown = Math.max(0, this.touchdownCooldown - safeDt);
    this.warningCooldown = Math.max(0, this.warningCooldown - safeDt);
    if (this.landingGradeTimer > 0) {
      this.landingGradeTimer = Math.max(0, this.landingGradeTimer - safeDt);
    }

    // 1. Evaluate Water Touchdown Grading on water contact edge
    if (ctx.gradeLanding !== false && ctx.isOnWater && !this.prevIsOnWater && this.touchdownCooldown <= 0) {
      const sinkRate = Math.max(0, -this.prevVerticalSpeedMs);
      const absBank = Math.abs(this.prevBankDeg);
      const speedKt = this.prevAirspeedKnots;

      let grade: LandingGrade;
      let gradeBonus = 0;
      if (sinkRate <= 2.4 && absBank <= 7 && speedKt <= 64) {
        grade = 'BUTTER TOUCHDOWN (+150)';
        gradeBonus = 150;
      } else if (sinkRate <= 4.8 && absBank <= 13 && speedKt <= 80) {
        grade = 'SOLID LANDING (+75)';
        gradeBonus = 75;
      } else if (sinkRate <= 8.2 && absBank <= 21) {
        grade = 'HARD SPLASHDOWN';
        gradeBonus = 0;
      } else {
        grade = 'STEEP IMPACT';
        gradeBonus = 0;
      }

      this.lastLandingGrade = grade;
      this.landingGradeTimer = 4.5;
      this.touchdownCooldown = 3.5;
      frameBonus += gradeBonus;
      this.callbacks.onTouchdownGrade?.(grade, gradeBonus, sinkRate, this.prevBankDeg);
    }

    this.prevIsOnWater = ctx.isOnWater;
    this.prevVerticalSpeedMs = ctx.verticalSpeedMs;
    this.prevBankDeg = ctx.bankDeg;
    this.prevAirspeedKnots = ctx.airspeedKnots;

    // 2. Find nearest incomplete rescue raft
    let nearestRaft: WinchObjectiveInput | null = null;
    let nearestDist = Infinity;
    for (const obj of ctx.objectives) {
      if (obj.type !== 'rescue' || obj.completed) continue;
      const scale=ctx.isOnWater ? WATER_RESCUE_RANGE/AIR_WINCH_RANGE : 1;
      obj.ring?.scale.set(scale,1,scale);
      const d = Math.hypot(ctx.position.x - obj.position.x, ctx.position.z - obj.position.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearestRaft = obj;
      }
    }

    // 3. Determine rescue mode & hoist rate
    let mode: WinchMode = 'idle';
    let active = false;
    let targetId: string | null = null;
    let progress = 0;
    let statusText = 'STANDBY';
    let targetCableLength = 0;

    if (nearestRaft) {
      const canWaterRescue =
        ctx.isOnWater && nearestDist <= WATER_RESCUE_RANGE && ctx.airspeedKnots < WATER_RESCUE_MAX_KT;
      const inAirWinchZone =
        !ctx.isOnWater && nearestDist <= AIR_WINCH_RANGE && ctx.altitudeMeters < AIR_WINCH_MAX_ALT;

      if (canWaterRescue || inAirWinchZone) {
        targetId = nearestRaft.id;
        progress = nearestRaft.progress;

        if (ctx.interact) {
          active = true;
          mode = canWaterRescue ? 'water_rescue' : 'air_winch';

          // Compute desired cable length to reach raft/water
          const waterY = ctx.waveHeight ?? nearestRaft.position.y;
          const vertDrop = Math.max(3.5, ctx.position.y - 1.5 - waterY);
          targetCableLength = canWaterRescue
            ? Math.min(10, Math.max(4, nearestDist * 0.25))
            : THREE.MathUtils.clamp(vertDrop, 5, MAX_CABLE_LENGTH);
        } else {
          statusText = canWaterRescue
            ? 'WATER RESCUE READY — HOLD [F] (2.2x)'
            : 'IN WINCH ZONE — HOLD [F] TO LOWER BASKET';
        }
      } else if (nearestDist <= 140 && ctx.altitudeMeters >= AIR_WINCH_MAX_ALT) {
        statusText = 'DESCEND BELOW 48M FOR WINCH';
      }
    }

    // 4. Compute aircraft anchor & pendulum physics
    this.tmpAnchor.copy(ANCHOR_LOCAL_OFFSET).applyQuaternion(ctx.quaternion).add(ctx.position);

    if (this.hasPrevVel) {
      this.tmpAccel.copy(ctx.velocity).sub(this.prevAircraftVel).divideScalar(safeDt);
    } else {
      this.tmpAccel.set(0, 0, 0);
      this.hasPrevVel = true;
    }
    this.prevAircraftVel.copy(ctx.velocity);

    // Smoothly extend or retract cable
    const reelRate = active ? 16.5 : 22.0;
    if (this.cableLength < targetCableLength) {
      this.cableLength = Math.min(targetCableLength, this.cableLength + reelRate * safeDt);
    } else {
      this.cableLength = Math.max(targetCableLength, this.cableLength - reelRate * safeDt);
    }

    let swayMeters = 0;
    const cableVisible = this.cableLength > 0.35;

    if (cableVisible) {
      if (!this.basketInitialized) {
        this.basketPos.copy(this.tmpAnchor);
        this.basketPos.y -= this.cableLength;
        this.basketVel.copy(ctx.velocity);
        this.basketInitialized = true;
      }

      // World-space pendulum + aero drag + wind + aircraft inertial lag
      const wind = ctx.windVector ?? this.tmpWind.set(0, 0, 0);
      // Relative air velocity on basket
      const relAirX = wind.x - this.basketVel.x;
      const relAirY = -this.basketVel.y;
      const relAirZ = wind.z - this.basketVel.z;
      const relSpeed = Math.hypot(relAirX, relAirY, relAirZ);

      // Drag scales with airspeed + banking/lateral acceleration lag
      const dragCoeff = 0.048 + Math.min(0.08, relSpeed * 0.0014);
      const ax = relAirX * dragCoeff - this.tmpAccel.x * 0.35;
      const ay = -GRAVITY + relAirY * dragCoeff - this.tmpAccel.y * 0.25;
      const az = relAirZ * dragCoeff - this.tmpAccel.z * 0.35;

      this.basketVel.x += ax * safeDt;
      this.basketVel.y += ay * safeDt;
      this.basketVel.z += az * safeDt;

      // Subtle magnetic guidance toward raft during water rescue
      if (active && mode === 'water_rescue' && nearestRaft) {
        this.basketPos.lerp(nearestRaft.position, Math.min(1, safeDt * 2.4));
      } else {
        this.basketPos.addScaledVector(this.basketVel, safeDt);
      }

      // Enforce taut cable constraint from anchor
      this.tmpRel.copy(this.basketPos).sub(this.tmpAnchor);
      const currentDist = this.tmpRel.length();
      if (currentDist > 0.001) {
        this.tmpDir.copy(this.tmpRel).divideScalar(currentDist);
        if (currentDist > this.cableLength) {
          this.basketPos.copy(this.tmpAnchor).addScaledVector(this.tmpDir, this.cableLength);
          // Remove outward radial velocity component + damp slightly
          const radialVel = this.basketVel.dot(this.tmpDir) - ctx.velocity.dot(this.tmpDir);
          if (radialVel > 0) {
            this.basketVel.addScaledVector(this.tmpDir, -radialVel * 1.15);
          }
        }
      } else {
        this.basketPos.set(this.tmpAnchor.x, this.tmpAnchor.y - this.cableLength, this.tmpAnchor.z);
      }

      // Keep basket above ocean surface
      const waterFloor = (ctx.waveHeight ?? 0) + 0.65;
      if (this.basketPos.y < waterFloor) {
        this.basketPos.y = waterFloor;
        if (this.basketVel.y < 0) this.basketVel.y *= -0.25;
        this.basketVel.x *= 0.9;
        this.basketVel.z *= 0.9;
      }

      swayMeters = Math.hypot(this.basketPos.x - this.tmpAnchor.x, this.basketPos.z - this.tmpAnchor.z);
      this.updateCableAndBasketVisuals(ctx.time, wind, progress);
    } else {
      this.basketInitialized = false;
      this.basketPos.copy(this.tmpAnchor);
      this.cableLine.visible = false;
      this.basketGroup.visible = false;
    }

    // 5. Advance Hoist Progress when active
    if (active && nearestRaft) {
      const rateScale = ctx.opsRateScale ?? 1;
      let modeMultiplier = 1.0;

      if (mode === 'water_rescue') {
        modeMultiplier = 2.2;
        statusText = 'WATER RESCUE HOIST (2.2x)';
      } else {
        // Air winch: check off-target speed or high-G limits
        const tooFast = ctx.airspeedKnots > AIR_WINCH_OFFTARGET_KT;
        const highG = ctx.gForce > AIR_WINCH_MAX_G;

        if (tooFast || highG) {
          modeMultiplier = 0.08;
          warningText = tooFast
            ? 'BASKET OFF-TARGET — SLOW BELOW 75 KT!'
            : 'HIGH G SWING — LEVEL WINGS!';
          statusText = warningText;
          if (this.warningCooldown <= 0) {
            this.callbacks.onWarning?.(warningText);
            this.warningCooldown = 3.0;
          }
        } else if (ctx.airspeedKnots > AIR_WINCH_MAX_NORMAL_KT) {
          // 75..95 KT degraded hoist
          const t = (ctx.airspeedKnots - AIR_WINCH_MAX_NORMAL_KT) / (AIR_WINCH_OFFTARGET_KT - AIR_WINCH_MAX_NORMAL_KT);
          modeMultiplier = THREE.MathUtils.lerp(0.85, 0.25, t);
          statusText = 'CABLE SWAYING — REDUCE AIRSPEED';
        } else {
          // Smooth & slow gives up to 1.5x hoist speed
          const swayRatio = THREE.MathUtils.clamp(swayMeters / Math.max(8, this.cableLength), 0, 1);
          const smoothBonus =
            ctx.airspeedKnots <= AIR_WINCH_IDEAL_KT && ctx.gForce <= 1.55 && swayRatio < 0.32 ? 1.5 : 1.0;
          modeMultiplier = smoothBonus * THREE.MathUtils.lerp(1.0, 0.72, swayRatio);
          statusText = smoothBonus > 1.2 ? 'STEADY HOVER WINCH (1.5x)' : 'WINCHING SURVIVOR';
        }
      }

      nearestRaft.progress = Math.min(1, nearestRaft.progress + ctx.winchSpeed * modeMultiplier * rateScale * safeDt);
      progress = nearestRaft.progress;

      if (nearestRaft.progress >= 1 && !nearestRaft.completed) {
        nearestRaft.completed = true;
        completedId = nearestRaft.id;
        const completedMode: 'air_winch' | 'water_rescue' = mode === 'water_rescue' ? 'water_rescue' : 'air_winch';
        const rescueBonus = completedMode === 'water_rescue' ? WATER_RESCUE_BONUS : 0;
        frameBonus += rescueBonus;
        statusText =
          completedMode === 'water_rescue'
            ? `SURVIVOR ABOARD — WATER RESCUE BONUS (+${WATER_RESCUE_BONUS})`
            : 'SURVIVOR ABOARD!';
        this.callbacks.onRescueComplete?.(nearestRaft.id, completedMode, rescueBonus, nearestRaft.position.clone());
      }
    }

    // 6. Update 3D Approach Glideslope Chevrons & Guide Ring
    this.updateApproachGlideslope(ctx, nearestRaft, nearestDist);

    // 7. Sync exported WinchState
    this.state.active = active;
    this.state.mode = mode;
    this.state.targetId = targetId;
    this.state.cableLength = this.cableLength;
    this.state.cableExtension01 = THREE.MathUtils.clamp(this.cableLength / MAX_CABLE_LENGTH, 0, 1);
    this.state.basketPos.copy(this.basketPos);
    this.state.swayMeters = swayMeters;
    this.state.progress = progress;
    this.state.statusText = statusText;
    this.state.warningText = warningText;
    this.state.lastLandingGrade = this.landingGradeTimer > 0 ? this.lastLandingGrade : null;
    this.state.landingGradeTimer = this.landingGradeTimer;
    this.state.completedObjectiveId = completedId;
    this.state.bonusScore = frameBonus;

    return this.state;
  }

  private updateCableAndBasketVisuals(time: number, wind: THREE.Vector3, progress: number): void {
    this.cableLine.visible = true;
    this.basketGroup.visible = true;

    // Position basket so shackle (y = +1.38) meets cable end
    this.basketGroup.position.set(this.basketPos.x, this.basketPos.y - 1.38, this.basketPos.z);

    // Tilt basket subtly along the cable vector
    this.tmpDir.copy(this.tmpAnchor).sub(this.basketPos);
    const len = this.tmpDir.length();
    if (len > 0.01) {
      this.tmpDir.divideScalar(len);
      this.basketGroup.quaternion.setFromUnitVectors(this.tmpUp, this.tmpDir);
    }

    // Pulse strobe beacon
    const pulse = 0.5 + 0.5 * Math.sin(time * 9.0);
    this.beaconMat.color.setHex(pulse > 0.55 ? 0xfff0a6 : 0xff6b2b);
    this.survivorMesh.visible = progress > 0.35;

    // Populate 12-point catenary/pendulum curve from anchor -> basketPos
    const sagAmount = Math.min(2.6, this.cableLength * 0.055);
    const windBowX = wind.x * 0.045;
    const windBowZ = wind.z * 0.045;

    for (let i = 0; i < CABLE_SEGMENTS; i++) {
      const t = i / (CABLE_SEGMENTS - 1);
      const parabola = 4 * t * (1 - t); // 0 at ends, 1 at midpoint
      const x = THREE.MathUtils.lerp(this.tmpAnchor.x, this.basketPos.x, t) + windBowX * parabola;
      const y = THREE.MathUtils.lerp(this.tmpAnchor.y, this.basketPos.y, t) - sagAmount * parabola;
      const z = THREE.MathUtils.lerp(this.tmpAnchor.z, this.basketPos.z, t) + windBowZ * parabola;

      const idx = i * 3;
      this.cablePositions[idx] = x;
      this.cablePositions[idx + 1] = y;
      this.cablePositions[idx + 2] = z;
    }

    const posAttr = this.cableGeo.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
  }

  private updateApproachGlideslope(
    ctx: WinchUpdateContext,
    nearestRaft: WinchObjectiveInput | null,
    nearestRaftDist: number
  ): void {
    // Choose approach target: Home Tender when extractionReady or close & descending, else nearest rescue raft
    let showTarget = false;
    let isTender = false;

    if (ctx.tenderPosition && (ctx.extractionReady || !nearestRaft)) {
      const distTender = Math.hypot(ctx.position.x - ctx.tenderPosition.x, ctx.position.z - ctx.tenderPosition.z);
      if (distTender < 520 && ctx.altitudeMeters < 115) {
        this.tmpTargetPos.copy(ctx.tenderPosition);
        showTarget = true;
        isTender = true;
      }
    }

    if (!showTarget && nearestRaft && nearestRaftDist < 420 && ctx.altitudeMeters < 105) {
      this.tmpTargetPos.copy(nearestRaft.position);
      showTarget = true;
      isTender = false;
    }

    if (!showTarget) {
      this.approachGroup.visible = false;
      return;
    }

    this.approachGroup.visible = true;
    const waterY = this.tmpTargetPos.y + 0.45;
    this.approachGroup.position.set(this.tmpTargetPos.x, waterY, this.tmpTargetPos.z);

    this.tmpApproachDir.subVectors(ctx.position,this.tmpTargetPos).setY(0);
    const horizLen=this.tmpApproachDir.length();
    if (horizLen > 1e-4) {
      this.tmpApproachDir.divideScalar(horizLen);
    } else {
      this.tmpApproachDir.set(0, 0, 1);
    }
    // Fade guidance near the hoist so it cannot dominate the chase view.
    const approach=THREE.MathUtils.smoothstep(horizLen,12,74);
    const pulse = 0.5 + 0.5 * Math.sin(ctx.time * 3.4);
    const ringColor = isTender ? 0x38f2a6 : 0x48e5ff;
    this.guideRingMat.color.setHex(ringColor);
    this.guideRingMat.opacity = .07 + approach * (.23 + pulse * .1);

    this.guideInnerRingMat.opacity = .1 + approach * (.17 + (1 - pulse) * .1);

    // Align 5 translucent approach chevrons along aircraft-to-target glideslope
    const yawToTarget = Math.atan2(-this.tmpApproachDir.x, -this.tmpApproachDir.z);
    this.chevronMat.color.setHex(isTender ? 0x66ffbe : 0x66f0ff);
    this.chevronMat.opacity = ctx.isOnWater ? 0.18 : 0.34;

    for (let i = 0; i < this.chevrons.length; i++) {
      const distOut = 42 + i * 32;
      const glideHeight = 4.5 + i * 6.2; // ~10 deg gentle flying-boat glideslope
      const phase = ((ctx.time * 1.4 - i * 0.22) % 1 + 1) % 1;
      const scale = 0.85 + Math.sin(phase * Math.PI) * 0.25;

      const chev = this.chevrons[i];
      // Retire each gate before it passes between the pilot and chase camera.
      chev.visible = horizLen > distOut;
      if(!chev.visible)continue;
      chev.position.set(
        this.tmpApproachDir.x * distOut,
        glideHeight,
        this.tmpApproachDir.z * distOut
      );
      chev.rotation.set(0, yawToTarget, 0);
      chev.scale.setScalar(scale * THREE.MathUtils.smoothstep(horizLen-distOut,0,22));
    }
  }

  public dispose(): void {
    this.scene.remove(this.cableLine);
    this.scene.remove(this.basketGroup);
    this.scene.remove(this.approachGroup);

    this.cableGeo.dispose();
    this.cableMat.dispose();
    this.guideRing.geometry.dispose();
    this.guideRingMat.dispose();
    this.guideInnerRing.geometry.dispose();
    this.guideInnerRingMat.dispose();
    if (this.chevrons.length > 0) {
      this.chevrons[0].geometry.dispose();
    }
    this.chevronMat.dispose();
    this.beaconMat.dispose();
  }
}
