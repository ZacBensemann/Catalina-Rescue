import * as THREE from 'three';
import { Difficulty, ObjectiveType, WeatherState } from '../types';
import { PacificWorld } from '../world/PacificWorld';

export interface WorldObjective {
  id: string;
  type: ObjectiveType;
  label: string;
  position: THREE.Vector3;
  progress: number;
  completed: boolean;
  mesh: THREE.Group;
  ring: THREE.Mesh;
  smokeTimer: number;
  flareCanister?: THREE.Object3D;
  survivorArm?: THREE.Object3D;
}

export interface EnemyUnit {
  id: string;
  kind: 'fighter' | 'gunboat';
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  pitch: number;
  bank: number;
  hp: number;
  maxHp: number;
  fireCooldown: number;
  smokeTimer: number;
  contrailTimer: number;
  orbitOffset: number;
  mesh: THREE.Group;
  prop?: THREE.Group;
}

export interface Projectile {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  fromPlayer: boolean;
  damage: number;
  splashRadius: number;
  life: number;
  contrailTimer: number;
  mesh: THREE.Object3D;
}

export interface SoftEffect {
  sprite: THREE.Sprite;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  rotSpeed: number;
  gravity: number;
  drag: number;
  fadeInFrac: number;
}

function createBillowingSmokeTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  // Multi-lobed painterly cumulus puff with sunlit top-left & deeper warm core
  const lobes: Array<[number, number, number, string, string]> = [
    [128, 132, 92, 'rgba(235, 225, 220, 0.72)', 'rgba(180, 165, 160, 0.0)'],
    [94, 114, 72, 'rgba(255, 250, 245, 0.85)', 'rgba(240, 225, 215, 0.0)'],
    [156, 108, 68, 'rgba(255, 248, 240, 0.82)', 'rgba(230, 215, 205, 0.0)'],
    [126, 86, 66, 'rgba(255, 255, 252, 0.90)', 'rgba(245, 235, 225, 0.0)'],
    [104, 152, 58, 'rgba(215, 198, 192, 0.70)', 'rgba(170, 155, 150, 0.0)'],
    [154, 148, 56, 'rgba(210, 194, 188, 0.68)', 'rgba(165, 150, 145, 0.0)'],
  ];

  for (const [cx, cy, r, c0, c1] of lobes) {
    const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    grad.addColorStop(0, c0);
    grad.addColorStop(0.55, c0.replace(/[\d.]+\)$/, '0.38)'));
    grad.addColorStop(1, c1);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGlowCoreTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 240, 1.0)');
  grad.addColorStop(0.24, 'rgba(255, 220, 130, 0.92)');
  grad.addColorStop(0.55, 'rgba(255, 128, 32, 0.45)');
  grad.addColorStop(1, 'rgba(255, 80, 10, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle starburst spikes for crisp muzzle flashes & flare ignitions
  ctx.save();
  ctx.translate(half, half);
  ctx.fillStyle = 'rgba(255, 250, 220, 0.55)';
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.ellipse(0, 0, half * 0.85, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createWaterSprayTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const base = ctx.createRadialGradient(64, 68, 4, 64, 64, 58);
  base.addColorStop(0, 'rgba(245, 252, 255, 0.92)');
  base.addColorStop(0.45, 'rgba(218, 244, 252, 0.58)');
  base.addColorStop(0.8, 'rgba(185, 232, 245, 0.16)');
  base.addColorStop(1, 'rgba(185, 232, 245, 0.0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Frothy sea-spray droplets
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + (i % 3) * 0.4;
    const dist = 10 + ((i * 19) % 38);
    const r = 2 + (i % 4);
    ctx.beginPath();
    ctx.arc(64 + Math.cos(a) * dist, 64 + Math.sin(a) * dist, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createPropBlurTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;

  const grad = ctx.createRadialGradient(half, half, 6, half, half, half - 4);
  grad.addColorStop(0, 'rgba(30, 34, 38, 0.45)');
  grad.addColorStop(0.7, 'rgba(42, 48, 54, 0.22)');
  grad.addColorStop(0.92, 'rgba(235, 210, 120, 0.36)'); // yellow prop-tip blur ring
  grad.addColorStop(1, 'rgba(235, 210, 120, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, half - 4, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class MissionEntities {
  public objectives: WorldObjective[] = [];
  public enemies: EnemyUnit[] = [];
  public projectiles: Projectile[] = [];
  public effects: SoftEffect[] = [];

  private scene: THREE.Scene;
  private world: PacificWorld;
  private readonly maxEffects = 360;

  // Glowing bloom-friendly golden tracer streaks (inner core + outer aura)
  private playerCoreGeo = new THREE.BoxGeometry(0.16, 0.16, 9.2);
  private playerAuraGeo = new THREE.BoxGeometry(0.42, 0.42, 11.4);
  private enemyCoreGeo = new THREE.BoxGeometry(0.18, 0.18, 7.2);
  private enemyAuraGeo = new THREE.BoxGeometry(0.44, 0.44, 9.0);

  private playerCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.85, 1.55) });
  private playerAuraMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 1.55, 0.35),
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private flakCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.7, 0.55) });
  private flakAuraMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.6, 0.85, 0.18),
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private enemyCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.0, 1.15, 0.55) });
  private enemyAuraMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.5, 0.35, 0.22),
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  private billowSmokeTex: THREE.CanvasTexture;
  private glowCoreTex: THREE.CanvasTexture;
  private waterSprayTex: THREE.CanvasTexture;
  private propBlurTex: THREE.CanvasTexture;

  constructor(scene: THREE.Scene, world: PacificWorld) {
    this.scene = scene;
    this.world = world;
    this.billowSmokeTex = createBillowingSmokeTexture();
    this.glowCoreTex = createGlowCoreTexture();
    this.waterSprayTex = createWaterSprayTexture();
    this.propBlurTex = createPropBlurTexture();
  }

  private sampleWaveHeight(x: number, z: number, time: number, seaState?: number): number {
    const fn = this.world.getWaveHeight as (x: number, z: number, time: number, seaState?: number) => number;
    return fn.call(this.world, x, z, time, seaState);
  }

  public spawnMission(
    rescueCount: number,
    mineCount: number,
    enemyFighters: number,
    enemyGunboats: number,
    difficulty: Difficulty
  ): void {
    const usedPositions: Array<{ x: number; z: number }> = [
      { x: this.world.tenderPosition.x, z: this.world.tenderPosition.z },
      { x: 0, z: 130 },
    ];

    const pickClearWaterSpot = (minDist: number, maxDist: number): THREE.Vector3 => {
      for (let attempt = 0; attempt < 40; attempt++) {
        const angle = Math.random() * Math.PI * 2;
        const r = minDist + Math.random() * (maxDist - minDist);
        const x = Math.cos(angle) * r;
        const z = -220 + Math.sin(angle) * r;

        let blocked = false;
        for (const isl of this.world.islands) {
          if (Math.hypot(x - isl.x, z - isl.z) < isl.radius + 85) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        for (const u of usedPositions) {
          if (Math.hypot(x - u.x, z - u.z) < 210) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          usedPositions.push({ x, z });
          return new THREE.Vector3(x, 0, z);
        }
      }
      return new THREE.Vector3((Math.random() - 0.5) * 600, 0, -280 - Math.random() * 400);
    };

    // Place hero rescue raft directly ahead so the iconic billowing orange smoke plume greets the player!
    if (rescueCount >= 1) {
      const heroRaftPos = new THREE.Vector3(28, 0, -245);
      usedPositions.push({ x: heroRaftPos.x, z: heroRaftPos.z });
      this.createRescueRaft('rescue-1', 'RESCUE POD #1', heroRaftPos);
      this.preseedRescuePlume(heroRaftPos);
    }

    for (let i = 1; i < rescueCount; i++) {
      const pos = pickClearWaterSpot(280, 780);
      this.createRescueRaft(`rescue-${i + 1}`, `RESCUE POD #${i + 1}`, pos);
      this.preseedRescuePlume(pos);
    }

    for (let i = 0; i < mineCount; i++) {
      const pos = pickClearWaterSpot(260, 820);
      this.createSeaMine(`mine-${i + 1}`, `SEA MINE #${i + 1}`, pos);
    }

    const hpMult = difficulty === 'ace' ? 1.35 : difficulty === 'veteran' ? 1.0 : 0.72;
    for (let i = 0; i < enemyFighters; i++) {
      const pos = pickClearWaterSpot(380, 920);
      pos.y = 75 + Math.random() * 65;
      this.createEnemyFighter(`fighter-${i + 1}`, pos, Math.round(52 * hpMult));
    }

    for (let i = 0; i < enemyGunboats; i++) {
      const pos = pickClearWaterSpot(300, 820);
      this.createEnemyGunboat(`gunboat-${i + 1}`, pos, Math.round(95 * hpMult));
    }
  }

  private preseedRescuePlume(raftPos: THREE.Vector3): void {
    const flareOriginX = raftPos.x - 4.4;
    const flareOriginZ = raftPos.z + 1.2;
    for (let s = 0; s < 14; s++) {
      const frac = s / 13;
      const px = flareOriginX + frac * 34 + (Math.random() - 0.5) * 3.0;
      const py = 2.0 + frac * 76;
      const pz = flareOriginZ - frac * 16 + (Math.random() - 0.5) * 3.0;
      const col = s < 3 ? 0xff7b1f : s < 8 ? 0xff5e14 : 0xee6b2b;
      this.spawnEffect({
        pos: new THREE.Vector3(px, py, pz),
        tex: this.billowSmokeTex,
        colorHex: col,
        startScale: 4.5 + frac * 18,
        endScale: 14 + frac * 22,
        life: 1.8 + (1 - frac) * 4.2,
        opacity: 0.78 - frac * 0.22,
        vel: new THREE.Vector3(5.6, 12.5 - frac * 2.5, -2.5),
        rotSpeed: (Math.random() - 0.5) * 0.45,
        fadeInFrac: 0.08,
      });
    }
  }

  private createRescueRaft(id: string, label: string, pos: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const raftMat = new THREE.MeshStandardMaterial({ color: 0xf6c428, roughness: 0.52, metalness: 0.06 });
    const ribMat = new THREE.MeshStandardMaterial({ color: 0xd99e16, roughness: 0.62 });
    const innerMat = new THREE.MeshStandardMaterial({ color: 0x384e5e, roughness: 0.85 });

    // Oblong ribbed WWII yellow inflatable raft
    const torus = new THREE.Mesh(new THREE.TorusGeometry(3.6, 1.05, 12, 24), raftMat);
    torus.rotation.x = Math.PI / 2;
    torus.scale.set(1.22, 0.88, 1.0);
    torus.position.y = 0.85;
    group.add(torus);

    // Circumferential seam bands
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.1, 6, 12), ribMat);
      rib.position.set(Math.cos(a) * 3.6 * 1.22, 0.85, Math.sin(a) * 3.6 * 0.88);
      rib.rotation.y = -a;
      group.add(rib);
    }

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.45, 16), innerMat);
    floor.scale.set(1.18, 1, 0.84);
    floor.position.y = 0.45;
    group.add(floor);

    // Downed airman in Mae West life vest waving up at the Catalina
    const pilotBody = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.42, 0.95, 5, 8),
      new THREE.MeshStandardMaterial({ color: 0x6f6848, roughness: 0.8 })
    );
    pilotBody.position.set(0.3, 1.45, 0);
    group.add(pilotBody);

    const vest = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.62, 0.68),
      new THREE.MeshStandardMaterial({ color: 0xe6a81e, roughness: 0.6 })
    );
    vest.position.set(0.3, 1.55, 0);
    group.add(vest);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.7 })
    );
    head.position.set(0.3, 2.35, 0);
    group.add(head);

    const armPivot = new THREE.Group();
    armPivot.position.set(0.75, 1.85, 0);
    const arm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.14, 0.85, 4, 6),
      new THREE.MeshStandardMaterial({ color: 0x807652, roughness: 0.8 })
    );
    arm.position.y = 0.45;
    armPivot.add(arm);
    group.add(armPivot);

    // Floating orange smoke flare canister bobbing beside the raft (exact match to concept art!)
    const flareCanister = new THREE.Group();
    flareCanister.position.set(-4.4, 0.35, 1.2);

    const canisterBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 0.46, 0.72),
      new THREE.MeshStandardMaterial({
        color: 0xff5a18,
        emissive: new THREE.Color(0x882400),
        emissiveIntensity: 0.8,
        roughness: 0.4,
      })
    );
    flareCanister.add(canisterBody);

    const flareTip = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 10, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.85, 0.45) })
    );
    flareTip.position.set(0.15, 0.55, 0);
    flareCanister.add(flareTip);

    // Subtle additive glow sprite over the burning canister nozzle
    const flareHaloMat = new THREE.SpriteMaterial({
      map: this.glowCoreTex,
      color: 0xff9b28,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flareHalo = new THREE.Sprite(flareHaloMat);
    flareHalo.position.set(0.15, 0.75, 0);
    flareHalo.scale.set(4.5, 4.5, 1);
    flareCanister.add(flareHalo);

    group.add(flareCanister);

    // Subtle rescue range ring on water
    const ringGeo = new THREE.RingGeometry(64, 66.5, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffb84d,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 1.2;
    group.add(ring);

    this.scene.add(group);
    this.objectives.push({
      id,
      type: 'rescue',
      label,
      position: pos.clone(),
      progress: 0,
      completed: false,
      mesh: group,
      ring,
      smokeTimer: 0,
      flareCanister,
      survivorArm: armPivot,
    });
  }

  private createSeaMine(id: string, label: string, pos: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const mineMat = new THREE.MeshStandardMaterial({ color: 0x262d34, roughness: 0.42, metalness: 0.76 });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(3.3, 1), mineMat);
    core.position.y = 1.2;
    group.add(core);

    const hornMat = new THREE.MeshStandardMaterial({ color: 0xa63124, roughness: 0.4, metalness: 0.45 });
    const dirs = [
      [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1],
      [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7],
    ];
    for (const [dx, dy, dz] of dirs) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.1, 6), hornMat);
      horn.position.set(dx * 3.5, 1.2 + dy * 3.5, dz * 3.5);
      horn.lookAt(dx * 8, 1.2 + dy * 8, dz * 8);
      horn.rotateX(Math.PI / 2);
      group.add(horn);
    }

    // Bloom-glowing red hazard beacon
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 10, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 0.35, 0.25) })
    );
    beacon.position.y = 5.6;
    group.add(beacon);

    const ringGeo = new THREE.RingGeometry(68, 70.5, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff4d4d,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 1.2;
    group.add(ring);

    this.scene.add(group);
    this.objectives.push({
      id,
      type: 'mine',
      label,
      position: pos.clone(),
      progress: 0,
      completed: false,
      mesh: group,
      ring,
      smokeTimer: 0,
    });
  }

  private createEnemyFighter(id: string, pos: THREE.Vector3, maxHp: number): void {
    // Detailed WWII Mitsubishi A6M Zero Fighter
    const group = new THREE.Group();
    group.position.copy(pos);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4f5e4b, roughness: 0.46, metalness: 0.3 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0x9aa49c, roughness: 0.52, metalness: 0.22 });
    const cowlMat = new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.38, metalness: 0.65 });
    const hinomaruMat = new THREE.MeshStandardMaterial({ color: 0xc92525, roughness: 0.42 });
    const whiteRimMat = new THREE.MeshStandardMaterial({ color: 0xe6eae5, roughness: 0.55 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x92dcf5, roughness: 0.12, metalness: 0.85 });

    // Sculpted tapered fuselage
    const profile = [
      new THREE.Vector2(0.12, -5.2),
      new THREE.Vector2(0.88, -4.8),
      new THREE.Vector2(1.06, -3.2),
      new THREE.Vector2(1.04, -1.2),
      new THREE.Vector2(0.86, 1.2),
      new THREE.Vector2(0.42, 4.4),
      new THREE.Vector2(0.08, 5.4),
    ];
    const fuseGeo = new THREE.LatheGeometry(profile, 14);
    fuseGeo.rotateX(Math.PI / 2);
    group.add(new THREE.Mesh(fuseGeo, bodyMat));

    // Tapered matte-black radial engine cowling + recessed face + spinner
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 1.06, 1.55, 14), cowlMat);
    cowl.rotation.x = Math.PI / 2;
    cowl.position.z = -4.25;
    group.add(cowl);

    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.85, 10), bellyMat);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.z = -5.4;
    group.add(spinner);

    // Framed greenhouse bubble canopy
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 8), glassMat);
    canopy.scale.set(0.76, 0.72, 1.95);
    canopy.position.set(0, 0.82, -0.45);
    group.add(canopy);

    for (const fz of [-1.0, -0.45, 0.15]) {
      const frame = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.045, 5, 12, Math.PI), bodyMat);
      frame.position.set(0, 0.75, fz);
      group.add(frame);
    }

    // Tapered low elliptical wings with subtle dihedral + crisp Hinomaru roundels
    for (const s of [-1, 1]) {
      const innerWing = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 2.55), bodyMat);
      innerWing.position.set(s * 1.9, -0.22, -1.25);
      innerWing.rotation.z = s * 0.06;
      group.add(innerWing);

      const outerWing = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.18, 1.78), bodyMat);
      outerWing.position.set(s * 4.8, 0.0, -1.0);
      outerWing.rotation.z = s * 0.09;
      outerWing.rotation.y = s * -0.08;
      group.add(outerWing);

      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.16, 10), bodyMat);
      tip.scale.set(0.6, 1, 1.1);
      tip.position.set(s * 6.35, 0.14, -0.82);
      tip.rotation.z = s * 0.09;
      group.add(tip);

      // Wing Hinomaru (white outline + crimson sun disc)
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.06, 1.06, 0.21, 16), whiteRimMat);
      rim.position.set(s * 4.25, -0.02, -1.05);
      rim.rotation.z = s * 0.08;
      group.add(rim);

      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.25, 16), hinomaruMat);
      disc.position.set(s * 4.25, -0.02, -1.05);
      disc.rotation.z = s * 0.08;
      group.add(disc);

      // Fuselage side Hinomaru
      const sideDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.14, 12), hinomaruMat);
      sideDisc.rotation.z = Math.PI / 2;
      sideDisc.position.set(s * 0.74, 0.1, 1.75);
      group.add(sideDisc);
    }

    // Tailfin & horizontal stabilizer
    const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.35, 1.85), bodyMat);
    vTail.position.set(0, 1.15, 4.35);
    group.add(vTail);

    const rudderStripe = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.42, 1.25), hinomaruMat);
    rudderStripe.position.set(0, 1.45, 4.5);
    group.add(rudderStripe);

    const hTail = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.16, 1.25), bodyMat);
    hTail.position.set(0, 0.25, 4.35);
    group.add(hTail);

    // 3-blade propeller + translucent spinning prop blur disc
    const prop = new THREE.Group();
    prop.position.z = -5.12;
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.17, 1.55, 0.05), cowlMat);
      blade.position.y = 0.72;
      const holder = new THREE.Group();
      holder.rotation.z = (b * Math.PI * 2) / 3;
      holder.add(blade);
      prop.add(holder);
    }
    const blurDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.55, 18),
      new THREE.MeshBasicMaterial({
        map: this.propBlurTex,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    prop.add(blurDisc);
    group.add(prop);

    this.scene.add(group);
    this.enemies.push({
      id,
      kind: 'fighter',
      position: pos.clone(),
      velocity: new THREE.Vector3(0, 0, -45),
      yaw: Math.random() * Math.PI * 2,
      pitch: 0,
      bank: 0,
      hp: maxHp,
      maxHp,
      fireCooldown: 1.5 + Math.random() * 2,
      smokeTimer: 0,
      contrailTimer: 0,
      orbitOffset: Math.random() * Math.PI * 2,
      mesh: group,
      prop,
    });
  }

  private createEnemyGunboat(id: string, pos: THREE.Vector3, maxHp: number): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const hullMat = new THREE.MeshStandardMaterial({ color: 0x3b464f, roughness: 0.6, metalness: 0.38 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x525d63, roughness: 0.72 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xb8372b, roughness: 0.48 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 25), hullMat);
    hull.position.y = 1.4;
    group.add(hull);

    const deck = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.22, 23.5), deckMat);
    deck.position.y = 3.05;
    group.add(deck);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(4.8, 8, 4), hullMat);
    bow.rotation.x = -Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.scale.set(1, 1, 0.48);
    bow.position.set(0, 1.4, -15.5);
    group.add(bow);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.4, 6.4), hullMat);
    bridge.position.set(0, 4.5, 2.0);
    group.add(bridge);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 6.5, 6), hullMat);
    mast.position.set(0, 8.8, 2.8);
    group.add(mast);

    const turret = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 1.7, 10), trimMat);
    turret.position.set(0, 3.7, -6.5);
    group.add(turret);

    // Twin AA barrels
    for (const sx of [-0.35, 0.35]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 3.6, 6), hullMat);
      barrel.rotation.x = Math.PI / 3;
      barrel.position.set(sx, 4.8, -7.8);
      group.add(barrel);
    }

    this.scene.add(group);
    this.enemies.push({
      id,
      kind: 'gunboat',
      position: pos.clone(),
      velocity: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      pitch: 0,
      bank: 0,
      hp: maxHp,
      maxHp,
      fireCooldown: 2 + Math.random() * 2,
      smokeTimer: 0,
      contrailTimer: 0,
      orbitOffset: Math.random() * Math.PI * 2,
      mesh: group,
    });
  }

  private buildTracerMesh(isPlayer: boolean, isFlak: boolean): THREE.Group {
    const g = new THREE.Group();
    if (isPlayer) {
      g.add(new THREE.Mesh(this.playerCoreGeo, isFlak ? this.flakCoreMat : this.playerCoreMat));
      g.add(new THREE.Mesh(this.playerAuraGeo, isFlak ? this.flakAuraMat : this.playerAuraMat));
    } else {
      g.add(new THREE.Mesh(this.enemyCoreGeo, this.enemyCoreMat));
      g.add(new THREE.Mesh(this.enemyAuraGeo, this.enemyAuraMat));
    }
    return g;
  }

  public spawnPlayerProjectile(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    speed: number,
    damage: number,
    splashRadius: number
  ): void {
    const isFlak = splashRadius > 0;
    const mesh = this.buildTracerMesh(true, isFlak);
    mesh.position.copy(origin);
    mesh.lookAt(origin.clone().add(direction));
    this.scene.add(mesh);

    // Bright starburst muzzle flash + tiny gunsmoke wisp
    this.spawnFireFlash(origin, isFlak ? 0xffae42 : 0xffe880, isFlak ? 4.4 : 3.1, 0.085);
    this.spawnEffect({
      pos: origin.clone().addScaledVector(direction, 1.5),
      tex: this.billowSmokeTex,
      colorHex: 0xdfe6eb,
      startScale: 1.0,
      endScale: 3.4,
      life: 0.28,
      opacity: 0.34,
      vel: direction.clone().multiplyScalar(12).add(new THREE.Vector3(0, 1.8, 0)),
      rotSpeed: (Math.random() - 0.5) * 2.0,
    });

    this.projectiles.push({
      position: origin.clone(),
      velocity: direction.clone().normalize().multiplyScalar(speed),
      fromPlayer: true,
      damage,
      splashRadius,
      life: isFlak ? 1.75 : 2.3,
      contrailTimer: 0,
      mesh,
    });
  }

  public spawnEnemyProjectile(origin: THREE.Vector3, direction: THREE.Vector3, speed: number, damage: number): void {
    const mesh = this.buildTracerMesh(false, false);
    mesh.position.copy(origin);
    mesh.lookAt(origin.clone().add(direction));
    this.scene.add(mesh);

    this.spawnFireFlash(origin, 0xff7b42, 2.8, 0.075);

    this.projectiles.push({
      position: origin.clone(),
      velocity: direction.clone().normalize().multiplyScalar(speed),
      fromPlayer: false,
      damage,
      splashRadius: 0,
      life: 2.6,
      contrailTimer: 0,
      mesh,
    });
  }

  private spawnEffect(opts: {
    pos: THREE.Vector3;
    tex: THREE.CanvasTexture;
    colorHex: number;
    startScale: number;
    endScale: number;
    life: number;
    opacity: number;
    vel?: THREE.Vector3;
    additive?: boolean;
    rotSpeed?: number;
    gravity?: number;
    drag?: number;
    fadeInFrac?: number;
  }): void {
    // Keep active particle count bounded for locked 60 FPS
    if (this.effects.length >= this.maxEffects) {
      const oldest = this.effects.shift();
      if (oldest) {
        this.scene.remove(oldest.sprite);
        (oldest.sprite.material as THREE.SpriteMaterial).dispose();
      }
    }

    const mat = new THREE.SpriteMaterial({
      map: opts.tex,
      color: opts.colorHex,
      transparent: true,
      opacity: opts.fadeInFrac ? 0.01 : opts.opacity,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      depthWrite: false,
      rotation: Math.random() * Math.PI * 2,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(opts.pos);
    sp.scale.set(opts.startScale, opts.startScale, 1);
    this.scene.add(sp);
    this.effects.push({
      sprite: sp,
      velocity: opts.vel ? opts.vel.clone() : new THREE.Vector3(),
      life: opts.life,
      maxLife: opts.life,
      startScale: opts.startScale,
      endScale: opts.endScale,
      baseOpacity: opts.opacity,
      rotSpeed: opts.rotSpeed ?? 0,
      gravity: opts.gravity ?? 0,
      drag: opts.drag ?? 0,
      fadeInFrac: opts.fadeInFrac ?? 0,
    });
  }

  public spawnFireFlash(pos: THREE.Vector3, colorHex: number, scale: number, life: number): void {
    this.spawnEffect({
      pos,
      tex: this.glowCoreTex,
      colorHex,
      startScale: scale,
      endScale: scale * 1.65,
      life,
      opacity: 0.96,
      additive: true,
      rotSpeed: (Math.random() - 0.5) * 3.0,
    });
  }

  public spawnSoftSmoke(
    pos: THREE.Vector3,
    colorHex: number,
    startScale: number,
    endScale: number,
    life: number,
    opacity = 0.68,
    vel = new THREE.Vector3(3.8, 12.5, -1.8)
  ): void {
    this.spawnEffect({
      pos,
      tex: this.billowSmokeTex,
      colorHex,
      startScale,
      endScale,
      life,
      opacity,
      vel,
      rotSpeed: (Math.random() - 0.5) * 0.65,
      fadeInFrac: 0.12,
    });
  }

  public spawnWaterSplash(pos: THREE.Vector3, size = 1.0): void {
    // Tall dramatic vertical white ocean water-splash geyser + foaming base
    const basePos = new THREE.Vector3(pos.x, pos.y + 0.6, pos.z);
    for (let i = 0; i < 6; i++) {
      const upSpeed = (14 + Math.random() * 18) * size;
      this.spawnEffect({
        pos: basePos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.2 * size, i * 0.8, (Math.random() - 0.5) * 2.2 * size)),
        tex: this.waterSprayTex,
        colorHex: 0xf4fcff,
        startScale: (2.2 + Math.random() * 1.8) * size,
        endScale: (6.5 + Math.random() * 3.5) * size,
        life: 0.72 + Math.random() * 0.35,
        opacity: 0.86,
        vel: new THREE.Vector3((Math.random() - 0.5) * 6.5 * size, upSpeed, (Math.random() - 0.5) * 6.5 * size),
        gravity: 28,
        drag: 0.6,
        rotSpeed: (Math.random() - 0.5) * 1.8,
      });
    }
    // Expanding foamy surface collar
    this.spawnEffect({
      pos: basePos,
      tex: this.waterSprayTex,
      colorHex: 0xdff7ff,
      startScale: 3.0 * size,
      endScale: 13.5 * size,
      life: 0.9,
      opacity: 0.62,
      vel: new THREE.Vector3(0, 0.8, 0),
    });
  }

  public spawnFlakBurst(pos: THREE.Vector3, scale = 1.0): void {
    // Authentic WWII AA flak burst: blazing orange core + dark jagged black smoke puff
    this.spawnFireFlash(pos, 0xffaa33, 12 * scale, 0.22);
    for (let i = 0; i < 4; i++) {
      this.spawnEffect({
        pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3)),
        tex: this.glowCoreTex,
        colorHex: 0xff6218,
        startScale: 4.5 * scale,
        endScale: 11 * scale,
        life: 0.32 + Math.random() * 0.16,
        opacity: 0.92,
        vel: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
        additive: true,
      });
    }
    for (let i = 0; i < 6; i++) {
      this.spawnEffect({
        pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4)),
        tex: this.billowSmokeTex,
        colorHex: i % 2 === 0 ? 0x1b1e22 : 0x2c3036,
        startScale: 6.5 * scale,
        endScale: 20 * scale,
        life: 2.2 + Math.random() * 1.1,
        opacity: 0.82,
        vel: new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.3) * 8, (Math.random() - 0.5) * 10),
        drag: 1.8,
        rotSpeed: (Math.random() - 0.5) * 0.7,
        fadeInFrac: 0.06,
      });
    }
  }

  public spawnExplosion(pos: THREE.Vector3, colorHex = 0xff7b29, count = 12, scale = 5.5): void {
    // Bright additive shockwave core flash
    this.spawnFireFlash(pos, 0xfff3b0, scale * 3.0, 0.26);

    for (let i = 0; i < count; i++) {
      const isFire = i < count * 0.55;
      const s0 = scale * (0.65 + Math.random() * 0.65);
      const life = isFire ? 0.5 + Math.random() * 0.38 : 1.35 + Math.random() * 0.75;
      this.spawnEffect({
        pos: pos.clone(),
        tex: isFire ? this.glowCoreTex : this.billowSmokeTex,
        colorHex: isFire ? colorHex : 0x22262b,
        startScale: s0,
        endScale: s0 * (isFire ? 2.5 : 3.8),
        life,
        opacity: isFire ? 0.94 : 0.78,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 34,
          (Math.random() - 0.15) * 30,
          (Math.random() - 0.5) * 34
        ),
        additive: isFire,
        drag: isFire ? 1.4 : 1.1,
        rotSpeed: (Math.random() - 0.5) * 1.2,
      });
    }
  }

  public update(
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    difficulty: Difficulty,
    onPlayerHit: (dmg: number) => void,
    onEnemyKilled: (enemy: EnemyUnit) => void,
    weather?: WeatherState
  ): void {
    const windX = weather ? weather.windX : 5.4;
    const windZ = weather ? weather.windZ : -2.4;
    const seaState = weather ? weather.seaState : 1.0;

    // 1. Update objectives bobbing & billowing sunlit orange rescue smoke plumes
    for (const obj of this.objectives) {
      if (obj.completed) {
        obj.mesh.visible = false;
        continue;
      }
      const wy = this.sampleWaveHeight(obj.position.x, obj.position.z, time, seaState);
      obj.position.y = wy;
      obj.mesh.position.y = wy;
      obj.mesh.rotation.z = Math.sin(time * 2.1 + obj.position.x) * 0.09;
      obj.mesh.rotation.x = Math.cos(time * 1.7 + obj.position.z) * 0.07;

      if (obj.type === 'rescue') {
        if (obj.survivorArm) {
          obj.survivorArm.rotation.z = -0.35 + Math.sin(time * 6.5 + obj.position.x) * 0.45;
        }
        if (obj.flareCanister) {
          obj.flareCanister.position.y = 0.35 + Math.sin(time * 3.4 + obj.position.z) * 0.28;
          obj.flareCanister.rotation.z = Math.sin(time * 2.8) * 0.18;
        }

        obj.smokeTimer += dt;
        if (obj.smokeTimer > 0.12) {
          obj.smokeTimer = 0;
          // Emit directly from floating orange flare canister beside the raft
          const emitPos = new THREE.Vector3(
            obj.position.x - 4.3 + (Math.random() - 0.5) * 0.7,
            obj.position.y + 1.25,
            obj.position.z + 1.2 + (Math.random() - 0.5) * 0.7
          );

          // Inner glowing sunlit tangerine core puff
          this.spawnEffect({
            pos: emitPos,
            tex: this.glowCoreTex,
            colorHex: 0xff8a24,
            startScale: 2.6,
            endScale: 9.5,
            life: 1.15,
            opacity: 0.72,
            vel: new THREE.Vector3(windX * 0.65 + (Math.random() - 0.5) * 1.8, 12.0, windZ * 0.65 + (Math.random() - 0.5) * 1.8),
            additive: true,
            rotSpeed: (Math.random() - 0.5) * 1.2,
          });

          // Dense billowing sunlit orange smoke cloud drifting realistically downwind
          const smokeTint = Math.random() > 0.4 ? 0xff6216 : 0xff7b26;
          this.spawnEffect({
            pos: emitPos.clone().add(new THREE.Vector3(0, 1.0, 0)),
            tex: this.billowSmokeTex,
            colorHex: smokeTint,
            startScale: 4.0,
            endScale: 28 + Math.random() * 6,
            life: 5.4,
            opacity: 0.76,
            vel: new THREE.Vector3(
              windX * 1.15 + (Math.random() - 0.5) * 2.8,
              13.5 + Math.random() * 3.5,
              windZ * 1.15 + (Math.random() - 0.5) * 2.8
            ),
            rotSpeed: (Math.random() - 0.5) * 0.55,
            fadeInFrac: 0.08,
          });
        }
      } else if (obj.type === 'mine') {
        const ringMat = obj.ring.material as THREE.MeshBasicMaterial;
        ringMat.opacity = 0.22 + Math.abs(Math.sin(time * 4)) * 0.36;
      }
    }

    // 2. Update enemies
    const fireRateMult = difficulty === 'ace' ? 0.7 : difficulty === 'veteran' ? 1.0 : 1.45;
    const enemyDmg = difficulty === 'ace' ? 8 : difficulty === 'veteran' ? 6 : 4;

    for (const enemy of this.enemies) {
      const toPlayer = playerPos.clone().sub(enemy.position);
      const dist = toPlayer.length();

      // Heavy black oil-smoke + flame trail when below 50% HP!
      if (enemy.hp < enemy.maxHp * 0.5) {
        enemy.smokeTimer += dt;
        const crit = enemy.hp < enemy.maxHp * 0.25;
        if (enemy.smokeTimer > (crit ? 0.055 : 0.085)) {
          enemy.smokeTimer = 0;
          this.spawnEffect({
            pos: enemy.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.2, (Math.random() - 0.5) * 1.2)),
            tex: this.billowSmokeTex,
            colorHex: 0x181b1f,
            startScale: 2.6,
            endScale: 13.5,
            life: 1.9,
            opacity: 0.74,
            vel: new THREE.Vector3(windX * 0.35, 3.5, windZ * 0.35),
            rotSpeed: (Math.random() - 0.5) * 1.0,
            fadeInFrac: 0.08,
          });
          if (crit || Math.random() < 0.55) {
            this.spawnFireFlash(
              enemy.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.0, 0.1, (Math.random() - 0.5) * 1.0)),
              0xff701a,
              crit ? 4.2 : 2.8,
              0.22
            );
          }
        }
      }

      if (enemy.kind === 'fighter') {
        if (enemy.prop) enemy.prop.rotation.z += dt * 46;

        const desiredPos = playerPos.clone();
        if (dist < 135) {
          desiredPos.x += Math.cos(time * 0.8 + enemy.orbitOffset) * 270;
          desiredPos.z += Math.sin(time * 0.8 + enemy.orbitOffset) * 270;
          desiredPos.y = Math.max(48, playerPos.y + 38);
        } else {
          desiredPos.y = Math.max(38, playerPos.y + 12);
        }

        const toTarget = desiredPos.sub(enemy.position);
        const desiredYaw = Math.atan2(-toTarget.x, -toTarget.z);
        const yawDiff = Math.atan2(Math.sin(desiredYaw - enemy.yaw), Math.cos(desiredYaw - enemy.yaw));
        enemy.yaw += THREE.MathUtils.clamp(yawDiff, -1.6 * dt, 1.6 * dt);

        const horizDist = Math.hypot(toTarget.x, toTarget.z) + 0.01;
        const desiredPitch = THREE.MathUtils.clamp(Math.atan2(toTarget.y, horizDist), -0.45, 0.45);
        enemy.pitch = THREE.MathUtils.lerp(enemy.pitch, desiredPitch, Math.min(1, dt * 2.5));
        enemy.bank = THREE.MathUtils.lerp(enemy.bank, -THREE.MathUtils.clamp(yawDiff * 1.5, -0.95, 0.95), Math.min(1, dt * 5));

        const speed = 55;
        enemy.velocity.set(
          -Math.sin(enemy.yaw) * Math.cos(enemy.pitch) * speed,
          Math.sin(enemy.pitch) * speed,
          -Math.cos(enemy.yaw) * Math.cos(enemy.pitch) * speed
        );
        enemy.position.addScaledVector(enemy.velocity, dt);
        enemy.position.y = Math.max(24, enemy.position.y);

        enemy.mesh.position.copy(enemy.position);
        enemy.mesh.rotation.order = 'YXZ';
        enemy.mesh.rotation.set(enemy.pitch, enemy.yaw, enemy.bank);

        // Subtle wingtip condensation contrails during hard banks
        if (Math.abs(enemy.bank) > 0.36) {
          enemy.contrailTimer += dt;
          if (enemy.contrailTimer > 0.045) {
            enemy.contrailTimer = 0;
            const right = new THREE.Vector3(1, 0, 0).applyEuler(enemy.mesh.rotation);
            for (const s of [-1, 1]) {
              const tipPos = enemy.position.clone().addScaledVector(right, s * 6.2);
              this.spawnEffect({
                pos: tipPos,
                tex: this.billowSmokeTex,
                colorHex: 0xf0f7fc,
                startScale: 0.75,
                endScale: 2.6,
                life: 0.55,
                opacity: 0.28,
                vel: new THREE.Vector3(0, 0.2, 0),
              });
            }
          }
        }

        enemy.fireCooldown -= dt;
        if (enemy.fireCooldown <= 0 && dist < 390) {
          const forward = enemy.velocity.clone().normalize();
          const dirToPlayer = toPlayer.clone().normalize();
          if (forward.dot(dirToPlayer) > 0.72) {
            const leadPos = playerPos.clone().addScaledVector(playerVel, (dist / 185) * 0.55);
            const aimDir = leadPos.sub(enemy.position).normalize();
            aimDir.x += (Math.random() - 0.5) * 0.06;
            aimDir.y += (Math.random() - 0.5) * 0.06;
            aimDir.z += (Math.random() - 0.5) * 0.06;
            const nosePos = enemy.position.clone().addScaledVector(forward, 5.2);
            this.spawnEnemyProjectile(nosePos, aimDir, 185, enemyDmg);
            enemy.fireCooldown = 0.85 * fireRateMult;
          }
        }
      } else {
        enemy.yaw += dt * 0.14;
        const speed = 11;
        enemy.velocity.set(-Math.sin(enemy.yaw) * speed, 0, -Math.cos(enemy.yaw) * speed);
        enemy.position.addScaledVector(enemy.velocity, dt);
        enemy.position.y = this.sampleWaveHeight(enemy.position.x, enemy.position.z, time, seaState);
        enemy.mesh.position.copy(enemy.position);
        enemy.mesh.rotation.set(0, enemy.yaw, Math.sin(time * 1.8 + enemy.orbitOffset) * 0.05);

        enemy.fireCooldown -= dt;
        if (enemy.fireCooldown <= 0 && dist < 430) {
          const leadPos = playerPos.clone().addScaledVector(playerVel, (dist / 165) * 0.5);
          const origin = enemy.position.clone().add(new THREE.Vector3(0, 4.8, 0));
          const aimDir = leadPos.sub(origin).normalize();
          aimDir.x += (Math.random() - 0.5) * 0.08;
          aimDir.y += (Math.random() - 0.5) * 0.08;
          this.spawnEnemyProjectile(origin, aimDir, 165, enemyDmg + 2);
          enemy.fireCooldown = 1.65 * fireRateMult;
        }
      }
    }

    // 3. Update projectiles, tracer smoke contrails, water splashes & AA flak bursts
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);

      // Subtle golden/white smoke contrails trailing behind tracers (matches gameplay & FPV images!)
      p.contrailTimer += dt;
      if (p.contrailTimer > 0.042) {
        p.contrailTimer = 0;
        this.spawnEffect({
          pos: p.position.clone(),
          tex: this.billowSmokeTex,
          colorHex: p.fromPlayer ? 0xf5efe0 : 0xe8d8d0,
          startScale: p.splashRadius > 0 ? 0.9 : 0.55,
          endScale: p.splashRadius > 0 ? 3.2 : 1.8,
          life: 0.36,
          opacity: 0.26,
          vel: new THREE.Vector3(windX * 0.15, 0.4, windZ * 0.15),
        });
      }

      const waveY = this.sampleWaveHeight(p.position.x, p.position.z, time, seaState);
      let remove = false;

      if (p.position.y <= waveY + 0.3) {
        this.spawnWaterSplash(new THREE.Vector3(p.position.x, waveY, p.position.z), p.splashRadius > 0 ? 1.5 : 0.95);
        remove = true;
      } else if (p.life <= 0) {
        if (p.splashRadius > 0) {
          this.spawnFlakBurst(p.position, 1.0);
        }
        remove = true;
      }

      if (!remove && p.fromPlayer) {
        for (let eIdx = this.enemies.length - 1; eIdx >= 0; eIdx--) {
          const enemy = this.enemies[eIdx];
          const hitRadius = (enemy.kind === 'gunboat' ? 14.5 : 10.5) + p.splashRadius;
          if (p.position.distanceTo(enemy.position) < hitRadius) {
            enemy.hp -= p.damage;
            if (p.splashRadius > 0) {
              this.spawnFlakBurst(p.position, 1.15);
            } else {
              this.spawnExplosion(p.position, 0xffe066, 5, 3.2);
            }
            remove = true;
            if (enemy.hp <= 0) {
              this.spawnExplosion(enemy.position, 0xff5a1f, 16, 8.2);
              this.scene.remove(enemy.mesh);
              this.enemies.splice(eIdx, 1);
              onEnemyKilled(enemy);
            }
            break;
          }
        }
      } else if (!remove && !p.fromPlayer) {
        if (p.position.distanceTo(playerPos) < 10.5) {
          onPlayerHit(p.damage);
          this.spawnExplosion(p.position, 0xff4d4d, 5, 3.4);
          remove = true;
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // 4. Update billowing smoke, water geysers & explosion sprites
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const ef = this.effects[i];
      ef.life -= dt;
      if (ef.life <= 0) {
        this.scene.remove(ef.sprite);
        (ef.sprite.material as THREE.SpriteMaterial).dispose();
        this.effects.splice(i, 1);
      } else {
        if (ef.gravity !== 0) {
          ef.velocity.y -= ef.gravity * dt;
        }
        if (ef.drag > 0) {
          const damp = Math.max(0, 1 - ef.drag * dt);
          ef.velocity.multiplyScalar(damp);
        }
        ef.sprite.position.addScaledVector(ef.velocity, dt);

        const t = 1 - ef.life / ef.maxLife;
        const s = THREE.MathUtils.lerp(ef.startScale, ef.endScale, Math.pow(t, 0.85));
        ef.sprite.scale.set(s, s, 1);

        const mat = ef.sprite.material as THREE.SpriteMaterial;
        if (ef.rotSpeed !== 0) {
          mat.rotation += ef.rotSpeed * dt;
        }

        let alpha = 1 - t;
        if (ef.fadeInFrac > 0 && t < ef.fadeInFrac) {
          alpha = t / ef.fadeInFrac;
        } else if (ef.fadeInFrac > 0) {
          alpha = (1 - t) / (1 - ef.fadeInFrac);
        }
        mat.opacity = Math.max(0, alpha) * ef.baseOpacity;
      }
    }
  }
}
