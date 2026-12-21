import * as THREE from 'three';
import type { ObjectiveType } from '../types';

export type MineDefusalStage = 0 | 1 | 2 | 3;

export interface MineObjectiveInput {
  id: string;
  type: ObjectiveType;
  position: THREE.Vector3;
  progress: number;
  completed: boolean;
}

export interface MineDefusalCallbacks {
  onStageComplete?: (stage: 1 | 2 | 3, mineId: string, minePos: THREE.Vector3) => void;
  onProximityWarning?: (mineId: string, distance: number, minePos: THREE.Vector3) => void;
  onMineDetonated?: (mineId: string, minePos: THREE.Vector3, hullDamage: number) => void;
}

export interface MineDefusalUpdateContext {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  altitudeMeters: number;
  interact: boolean;
  defuseSpeed: number;
  opsRateScale?: number;
  objectives: MineObjectiveInput[];
  time: number;
}

export interface MineDefusalState {
  active: boolean;
  targetId: string | null;
  stage: MineDefusalStage;
  stageLabel: string;
  progress: number;
  proximityDanger: boolean;
  nearestMineDistance: number;
  detonatedMineId: string | null;
  defusedMineId: string | null;
  statusText: string;
}

interface DetonationPlume {
  group: THREE.Group;
  column: THREE.Mesh;
  shockRing: THREE.Mesh;
  columnMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

const DEFUSE_MAX_RANGE = 76;
const DEFUSE_MAX_ALT = 55;
const CONTACT_HORN_RADIUS = 14;
const PROXIMITY_DANGER_RADIUS = 34;
const DETONATION_HULL_DAMAGE = 46;

const STAGE_LABELS: Record<MineDefusalStage, string> = {
  0: '',
  1: '1. SONAR LOCK',
  2: '2. CUT MAGNETIC FUSE',
  3: '3. SCUTTLE CHARGE',
};

const STAGE_COLORS: Record<1 | 2 | 3, number> = {
  1: 0x38bdf8, // Acoustic sonar cyan
  2: 0x38f2a6, // Magnetic fuse emerald
  3: 0xfbbf24, // Scuttle charge amber-gold
};

const EMITTER_LOCAL_OFFSET = new THREE.Vector3(0, -1.4, 2.0);

export class SeaMineDefusal {
  private readonly scene: THREE.Scene;
  private callbacks: MineDefusalCallbacks;

  // 3D Grapnel / Acoustic Disarm Beam
  private readonly beamGroup: THREE.Group;
  private readonly beamCore: THREE.Mesh;
  private readonly beamCoreMat: THREE.MeshBasicMaterial;
  private readonly beamOuter: THREE.Mesh;
  private readonly beamOuterMat: THREE.MeshBasicMaterial;
  private readonly beamPulseRings: THREE.Mesh[] = [];
  private readonly beamPulseMat: THREE.MeshBasicMaterial;

  // 3D Frequency Lock Rings rising from the sea mine
  private readonly lockRingsGroup: THREE.Group;
  private readonly lockRings: THREE.Mesh[] = [];
  private readonly lockRingMats: THREE.MeshBasicMaterial[] = [];

  // 3D Contact-Horn Proximity Warning Ring
  private readonly dangerRing: THREE.Mesh;
  private readonly dangerRingMat: THREE.MeshBasicMaterial;

  // Active detonation water plumes & shockwaves
  private readonly plumes: DetonationPlume[] = [];

  // Per-mine stage tracking so stage completion events fire crisply once
  private readonly highestStageByMine = new Map<string, number>();
  private readonly detonatedMines = new Set<string>();
  private proximityWarnCooldown = 0;

  // Scratch vectors
  private readonly tmpEmitter = new THREE.Vector3();
  private readonly tmpMid = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);

  private readonly state: MineDefusalState;

  constructor(scene: THREE.Scene, callbacks: MineDefusalCallbacks = {}) {
    this.scene = scene;
    this.callbacks = callbacks;

    // 1. Build 3D Grapnel / Acoustic Disarm Beam
    this.beamGroup = new THREE.Group();
    this.beamGroup.visible = false;

    const unitCyl = new THREE.CylinderGeometry(0.14, 0.22, 1, 10, 1, true);
    this.beamCoreMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.beamCore = new THREE.Mesh(unitCyl, this.beamCoreMat);
    this.beamGroup.add(this.beamCore);

    const outerCyl = new THREE.CylinderGeometry(0.42, 0.75, 1, 12, 1, true);
    this.beamOuterMat = new THREE.MeshBasicMaterial({
      color: 0x38f2a6,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.beamOuter = new THREE.Mesh(outerCyl, this.beamOuterMat);
    this.beamGroup.add(this.beamOuter);

    this.beamPulseMat = new THREE.MeshBasicMaterial({
      color: 0xbaf8ff,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const pulseRingGeo = new THREE.RingGeometry(0.55, 0.95, 20);
    pulseRingGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const pr = new THREE.Mesh(pulseRingGeo, this.beamPulseMat);
      this.beamPulseRings.push(pr);
      this.beamGroup.add(pr);
    }

    this.scene.add(this.beamGroup);

    // 2. Build 3 rising pulsing Frequency Lock Rings around target mine
    this.lockRingsGroup = new THREE.Group();
    this.lockRingsGroup.visible = false;

    const lockGeo = new THREE.RingGeometry(4.2, 5.1, 32);
    lockGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38f2a6,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(lockGeo, mat);
      this.lockRings.push(mesh);
      this.lockRingMats.push(mat);
      this.lockRingsGroup.add(mesh);
    }
    this.scene.add(this.lockRingsGroup);

    // 3. Build Proximity Contact-Horn Danger Ring
    const dangerGeo = new THREE.RingGeometry(CONTACT_HORN_RADIUS - 0.8, CONTACT_HORN_RADIUS + 0.6, 36);
    dangerGeo.rotateX(-Math.PI / 2);
    this.dangerRingMat = new THREE.MeshBasicMaterial({
      color: 0xff3b3b,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.dangerRing = new THREE.Mesh(dangerGeo, this.dangerRingMat);
    this.dangerRing.visible = false;
    this.scene.add(this.dangerRing);

    this.state = {
      active: false,
      targetId: null,
      stage: 0,
      stageLabel: '',
      progress: 0,
      proximityDanger: false,
      nearestMineDistance: Infinity,
      detonatedMineId: null,
      defusedMineId: null,
      statusText: 'STANDBY',
    };
  }

  public setCallbacks(callbacks: MineDefusalCallbacks): void {
    this.callbacks = callbacks;
  }

  public getState(): MineDefusalState {
    return this.state;
  }

  public reset(): void {
    this.highestStageByMine.clear();
    this.detonatedMines.clear();
    this.proximityWarnCooldown = 0;
    this.beamGroup.visible = false;
    this.lockRingsGroup.visible = false;
    this.dangerRing.visible = false;

    for (const p of this.plumes) {
      this.disposePlume(p);
    }
    this.plumes.length = 0;

    this.state.active = false;
    this.state.targetId = null;
    this.state.stage = 0;
    this.state.stageLabel = '';
    this.state.progress = 0;
    this.state.proximityDanger = false;
    this.state.nearestMineDistance = Infinity;
    this.state.detonatedMineId = null;
    this.state.defusedMineId = null;
    this.state.statusText = 'STANDBY';
  }

  public update(dt: number, ctx: MineDefusalUpdateContext): MineDefusalState {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this.proximityWarnCooldown = Math.max(0, this.proximityWarnCooldown - safeDt);

    // Advance any active water plume explosions
    this.updatePlumes(safeDt);

    let detonatedMineId: string | null = null;
    let defusedMineId: string | null = null;
    let proximityDanger = false;
    let nearestMine: MineObjectiveInput | null = null;
    let nearestHorizDist = Infinity;
    let nearest3DDist = Infinity;
    let dangerMine: MineObjectiveInput | null = null;
    let dangerMineDist = Infinity;

    // 1. Scan active mines for contact-horn detonation, proximity warning, and defusal target
    for (const obj of ctx.objectives) {
      if (obj.type !== 'mine' || obj.completed || this.detonatedMines.has(obj.id)) continue;

      const dx = ctx.position.x - obj.position.x;
      const dy = ctx.position.y - obj.position.y;
      const dz = ctx.position.z - obj.position.z;
      const horizDist = Math.hypot(dx, dz);
      const dist3D = Math.hypot(dx, dy, dz);

      // Direct contact-horn detonation check (< 14m 3D radius)
      if (dist3D < CONTACT_HORN_RADIUS) {
        this.detonatedMines.add(obj.id);
        obj.completed = true;
        obj.progress = 0;
        detonatedMineId = obj.id;
        this.spawnDetonationPlume(obj.position);
        this.callbacks.onMineDetonated?.(obj.id, obj.position.clone(), DETONATION_HULL_DAMAGE);
        continue;
      }

      if (dist3D < nearest3DDist) {
        nearest3DDist = dist3D;
      }

      if (dist3D < PROXIMITY_DANGER_RADIUS) {
        proximityDanger = true;
        if (dist3D < dangerMineDist) {
          dangerMineDist = dist3D;
          dangerMine = obj;
        }
      }

      if (horizDist < nearestHorizDist) {
        nearestHorizDist = horizDist;
        nearestMine = obj;
      }
    }

    if (proximityDanger && dangerMine) {
      this.dangerRing.visible = true;
      this.dangerRing.position.set(dangerMine.position.x, dangerMine.position.y + 0.65, dangerMine.position.z);
      const flash = 0.5 + 0.5 * Math.sin(ctx.time * 14.0);
      this.dangerRingMat.opacity = 0.25 + flash * 0.55;
      const scale = 0.94 + flash * 0.1;
      this.dangerRing.scale.set(scale, scale, 1);

      if (this.proximityWarnCooldown <= 0) {
        this.callbacks.onProximityWarning?.(dangerMine.id, dangerMineDist, dangerMine.position.clone());
        this.proximityWarnCooldown = 2.4;
      }
    } else {
      this.dangerRing.visible = false;
    }

    // 2. Interactive 3-Stage Naval Mine Disarming
    let active = false;
    let targetId: string | null = null;
    let stage: MineDefusalStage = 0;
    let stageLabel = '';
    let progress = 0;
    let statusText = proximityDanger ? 'MINE CONTACT DANGER — PULL UP!' : 'STANDBY';

    if (nearestMine && nearestHorizDist < DEFUSE_MAX_RANGE && ctx.altitudeMeters < DEFUSE_MAX_ALT) {
      targetId = nearestMine.id;
      progress = nearestMine.progress;

      if (ctx.interact) {
        active = true;
        const rateScale = ctx.opsRateScale ?? 1;
        nearestMine.progress = Math.min(1, nearestMine.progress + ctx.defuseSpeed * rateScale * safeDt);
        progress = nearestMine.progress;

        // Determine crisp stage (1, 2, or 3)
        if (progress < 1 / 3) {
          stage = 1;
        } else if (progress < 2 / 3) {
          stage = 2;
        } else {
          stage = 3;
        }
        stageLabel = STAGE_LABELS[stage];
        statusText = `DEFUSING: ${stageLabel}`;

        // Fire stage completion events cleanly at 33.3%, 66.6%, and 100%
        const prevCompletedStage = this.highestStageByMine.get(nearestMine.id) ?? 0;
        if (progress >= 1 / 3 && prevCompletedStage < 1) {
          this.highestStageByMine.set(nearestMine.id, 1);
          this.callbacks.onStageComplete?.(1, nearestMine.id, nearestMine.position.clone());
        }
        if (progress >= 2 / 3 && prevCompletedStage < 2) {
          this.highestStageByMine.set(nearestMine.id, 2);
          this.callbacks.onStageComplete?.(2, nearestMine.id, nearestMine.position.clone());
        }
        if (progress >= 1 && prevCompletedStage < 3) {
          this.highestStageByMine.set(nearestMine.id, 3);
          nearestMine.completed = true;
          defusedMineId = nearestMine.id;
          statusText = 'SEA MINE NEUTRALIZED!';
          this.callbacks.onStageComplete?.(3, nearestMine.id, nearestMine.position.clone());
        }

        // Update 3D grapnel/acoustic disarm beam & rising frequency lock rings
        this.updateDisarmVisuals(ctx, nearestMine.position, stage, progress);
      } else {
        this.beamGroup.visible = false;
        this.lockRingsGroup.visible = false;
        if (!proximityDanger) {
          statusText = 'IN DEFUSAL RANGE — HOLD [F] TO DISARM';
        }
      }
    } else {
      this.beamGroup.visible = false;
      this.lockRingsGroup.visible = false;
    }

    this.state.active = active;
    this.state.targetId = targetId;
    this.state.stage = stage;
    this.state.stageLabel = stageLabel;
    this.state.progress = progress;
    this.state.proximityDanger = proximityDanger;
    this.state.nearestMineDistance = nearest3DDist;
    this.state.detonatedMineId = detonatedMineId;
    this.state.defusedMineId = defusedMineId;
    this.state.statusText = statusText;

    return this.state;
  }

  private updateDisarmVisuals(
    ctx: MineDefusalUpdateContext,
    minePos: THREE.Vector3,
    stage: 1 | 2 | 3,
    progress: number
  ): void {
    const colorHex = STAGE_COLORS[stage];

    // 1. Acoustic / Grapnel Beam from Catalina belly to mine
    this.tmpEmitter.copy(EMITTER_LOCAL_OFFSET).applyQuaternion(ctx.quaternion).add(ctx.position);
    this.tmpDir.copy(minePos).sub(this.tmpEmitter);
    const dist = Math.max(0.5, this.tmpDir.length());
    this.tmpMid.copy(this.tmpEmitter).addScaledVector(this.tmpDir, 0.5);
    this.tmpDir.divideScalar(dist);

    this.beamGroup.visible = true;
    this.beamGroup.position.copy(this.tmpMid);
    this.beamGroup.quaternion.setFromUnitVectors(this.tmpUp, this.tmpDir);

    const pulse = 0.85 + 0.25 * Math.sin(ctx.time * (10 + stage * 4));
    this.beamCore.scale.set(pulse, dist, pulse);
    this.beamOuter.scale.set(1.1 + 0.2 * pulse, dist, 1.1 + 0.2 * pulse);
    this.beamCoreMat.color.setHex(colorHex);
    this.beamOuterMat.color.setHex(colorHex);
    this.beamPulseMat.color.setHex(colorHex);

    // Traveling acoustic pulse rings sliding down the beam toward the mine
    for (let i = 0; i < this.beamPulseRings.length; i++) {
      const t = ((ctx.time * (1.1 + stage * 0.35) + i / this.beamPulseRings.length) % 1);
      const pr = this.beamPulseRings[i];
      // Beam local +Y points from emitter toward mine
      pr.position.set(0, (t - 0.5) * dist, 0);
      const s = 0.8 + t * 1.4;
      pr.scale.set(s, 1, s);
    }

    // 2. Pulsing glowing frequency lock rings rising from the floating sea mine
    this.lockRingsGroup.visible = true;
    this.lockRingsGroup.position.set(minePos.x, minePos.y + 0.5, minePos.z);

    for (let i = 0; i < this.lockRings.length; i++) {
      const phase = ((ctx.time * (0.75 + stage * 0.2) + i / this.lockRings.length) % 1);
      const ring = this.lockRings[i];
      const mat = this.lockRingMats[i];

      ring.position.y = phase * 11.5;
      ring.rotation.z = ctx.time * (1.2 + i * 0.5) * (i % 2 === 0 ? 1 : -1);
      const radiusScale = 0.7 + phase * (1.15 + progress * 0.4);
      ring.scale.set(radiusScale, radiusScale, 1);

      mat.color.setHex(colorHex);
      mat.opacity = Math.sin(phase * Math.PI) * 0.72;
    }
  }

  private spawnDetonationPlume(pos: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    const colGeo = new THREE.CylinderGeometry(2.8, 7.5, 1, 14, 1, true);
    colGeo.translate(0, 0.5, 0);
    const columnMat = new THREE.MeshBasicMaterial({
      color: 0xe6f4ff,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const column = new THREE.Mesh(colGeo, columnMat);
    group.add(column);

    const ringGeo = new THREE.RingGeometry(2.5, 6.5, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff9a44,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const shockRing = new THREE.Mesh(ringGeo, ringMat);
    shockRing.position.y = 0.9;
    group.add(shockRing);

    this.scene.add(group);
    this.plumes.push({
      group,
      column,
      shockRing,
      columnMat,
      ringMat,
      age: 0,
      maxAge: 2.8,
    });
  }

  private updatePlumes(dt: number): void {
    for (let i = this.plumes.length - 1; i >= 0; i--) {
      const p = this.plumes[i];
      p.age += dt;
      const t = p.age / p.maxAge;
      if (t >= 1) {
        this.disposePlume(p);
        this.plumes.splice(i, 1);
        continue;
      }

      // Massive towering sea-mine water geyser (rises fast to ~42m, then collapses)
      const rise = Math.sin(Math.min(1, t * 1.35) * Math.PI * 0.5);
      const fall = 1 - Math.max(0, (t - 0.55) / 0.45);
      const height = Math.max(1, rise * fall * 44);
      const width = 1 + t * 1.9;
      p.column.scale.set(width, height, width);
      p.columnMat.opacity = (1 - t) * 0.82;

      // Rapid expanding shockwave ring on the water
      const ringScale = 1 + t * 8.5;
      p.shockRing.scale.set(ringScale, ringScale, 1);
      p.ringMat.opacity = Math.max(0, (1 - t * 1.4) * 0.9);
    }
  }

  private disposePlume(p: DetonationPlume): void {
    this.scene.remove(p.group);
    p.column.geometry.dispose();
    p.columnMat.dispose();
    p.shockRing.geometry.dispose();
    p.ringMat.dispose();
  }

  public dispose(): void {
    this.scene.remove(this.beamGroup);
    this.scene.remove(this.lockRingsGroup);
    this.scene.remove(this.dangerRing);

    this.beamCore.geometry.dispose();
    this.beamCoreMat.dispose();
    this.beamOuter.geometry.dispose();
    this.beamOuterMat.dispose();
    if (this.beamPulseRings.length > 0) {
      this.beamPulseRings[0].geometry.dispose();
    }
    this.beamPulseMat.dispose();

    if (this.lockRings.length > 0) {
      this.lockRings[0].geometry.dispose();
    }
    for (const m of this.lockRingMats) m.dispose();

    this.dangerRing.geometry.dispose();
    this.dangerRingMat.dispose();

    for (const p of this.plumes) {
      this.disposePlume(p);
    }
    this.plumes.length = 0;
  }
}
