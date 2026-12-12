import * as THREE from 'three';
import { Difficulty, ObjectiveType } from '../types';
import { PacificWorld } from '../world/PacificWorld';
import { createSoftParticleTexture } from '../graphics/ProceduralTextures';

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
}

export interface EnemyUnit {
  id: string;
  kind: 'fighter' | 'gunboat';
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  fireCooldown: number;
  smokeTimer: number;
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
  mesh: THREE.Mesh;
}

export interface SoftEffect {
  sprite: THREE.Sprite;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
}

export class MissionEntities {
  public objectives: WorldObjective[] = [];
  public enemies: EnemyUnit[] = [];
  public projectiles: Projectile[] = [];
  public effects: SoftEffect[] = [];

  private scene: THREE.Scene;
  private world: PacificWorld;
  // Glowing bloom-friendly tracer bolts
  private playerBulletGeo = new THREE.BoxGeometry(0.24, 0.24, 7.2);
  private enemyBulletGeo = new THREE.BoxGeometry(0.28, 0.28, 5.8);
  private playerBulletMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 0.65) });
  private flakBulletMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.25, 0.35) });
  private enemyBulletMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.45, 0.35) });
  private smokeTex: THREE.CanvasTexture;
  private fireTex: THREE.CanvasTexture;

  constructor(scene: THREE.Scene, world: PacificWorld) {
    this.scene = scene;
    this.world = world;
    this.smokeTex = createSoftParticleTexture('rgba(255,255,255,0.92)', 'rgba(255,255,255,0.38)');
    this.fireTex = createSoftParticleTexture('rgba(255,248,210,1.0)', 'rgba(255,130,30,0.65)');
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

    // Place the first rescue raft directly ahead in a scenic clear channel so players see the orange flare plume right on takeoff!
    if (rescueCount >= 1) {
      const heroRaftPos = new THREE.Vector3(24, 0, -240);
      usedPositions.push({ x: heroRaftPos.x, z: heroRaftPos.z });
      this.createRescueRaft('rescue-1', 'RESCUE RAFT #1', heroRaftPos);
      // Pre-seed a rising smoke column so it's immediately visible!
      for (let s = 0; s < 10; s++) {
        this.spawnSoftSmoke(
          new THREE.Vector3(heroRaftPos.x + s * 2.2, 4 + s * 6.5, heroRaftPos.z - s * 1.1),
          0xff6a1a,
          5 + s * 1.2,
          14 + s * 1.6,
          2.6 + s * 0.25,
          0.62
        );
      }
    }

    for (let i = 1; i < rescueCount; i++) {
      const pos = pickClearWaterSpot(280, 780);
      this.createRescueRaft(`rescue-${i + 1}`, `RESCUE RAFT #${i + 1}`, pos);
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

  private createRescueRaft(id: string, label: string, pos: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const raftMat = new THREE.MeshStandardMaterial({ color: 0xf7c931, roughness: 0.55 });
    const innerMat = new THREE.MeshStandardMaterial({ color: 0x354958, roughness: 0.85 });

    const torus = new THREE.Mesh(new THREE.TorusGeometry(3.6, 1.05, 10, 20), raftMat);
    torus.rotation.x = Math.PI / 2;
    torus.position.y = 0.85;
    group.add(torus);

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.45, 14), innerMat);
    floor.position.y = 0.45;
    group.add(floor);

    // Downed pilot + glowing orange flare stick
    const pilot = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 1.1, 4, 8), new THREE.MeshStandardMaterial({ color: 0xe86a24 }));
    pilot.position.y = 1.6;
    group.add(pilot);

    const flareGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 8, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 1.2, 0.25) })
    );
    flareGlow.position.set(1.2, 2.2, 0);
    group.add(flareGlow);

    // Rescue range ring on water
    const ringGeo = new THREE.RingGeometry(64, 67, 44);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffa62b,
      transparent: true,
      opacity: 0.42,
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
    });
  }

  private createSeaMine(id: string, label: string, pos: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const mineMat = new THREE.MeshStandardMaterial({ color: 0x262c33, roughness: 0.45, metalness: 0.72 });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(3.3, 1), mineMat);
    core.position.y = 1.2;
    group.add(core);

    const hornMat = new THREE.MeshStandardMaterial({ color: 0x9c2f23, roughness: 0.4, metalness: 0.4 });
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
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.35, 0.25) })
    );
    beacon.position.y = 5.6;
    group.add(beacon);

    const ringGeo = new THREE.RingGeometry(68, 71, 44);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff4d4d,
      transparent: true,
      opacity: 0.38,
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
    // Detailed WWII Pacific Zero-inspired patrol fighter
    const group = new THREE.Group();
    group.position.copy(pos);

    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x5c6855, roughness: 0.48, metalness: 0.28 });
    const cowlMat = new THREE.MeshStandardMaterial({ color: 0x1c2024, roughness: 0.45, metalness: 0.55 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.45 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x8ad8f5, roughness: 0.15, metalness: 0.8 });

    // Sculpted tapered fuselage
    const profile = [
      new THREE.Vector2(0.05, -5.2),
      new THREE.Vector2(0.95, -4.6),
      new THREE.Vector2(1.05, -2.0),
      new THREE.Vector2(0.92, 0.8),
      new THREE.Vector2(0.45, 4.4),
      new THREE.Vector2(0.08, 5.2),
    ];
    const fuseGeo = new THREE.LatheGeometry(profile, 12);
    fuseGeo.rotateX(Math.PI / 2);
    group.add(new THREE.Mesh(fuseGeo, bodyMat));

    // Black radial engine cowling
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 1.02, 1.4, 12), cowlMat);
    cowl.rotation.x = Math.PI / 2;
    cowl.position.z = -4.2;
    group.add(cowl);

    // Bubble canopy
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.68, 10, 8), glassMat);
    canopy.scale.set(0.8, 0.72, 1.75);
    canopy.position.set(0, 0.82, -0.5);
    group.add(canopy);

    // Elliptical low wings + red hinomaru markings
    const wings = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.24, 2.3), bodyMat);
    wings.position.set(0, -0.2, -1.1);
    group.add(wings);

    for (const s of [-1, 1]) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.28, 14), redMat);
      disc.position.set(s * 3.9, -0.2, -1.1);
      group.add(disc);
    }

    const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.3, 1.8), redMat);
    vTail.position.set(0, 1.1, 4.2);
    group.add(vTail);

    const hTail = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.18, 1.2), bodyMat);
    hTail.position.set(0, 0.2, 4.2);
    group.add(hTail);

    const prop = new THREE.Group();
    prop.position.z = -5.1;
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.18, 0.06), cowlMat);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.7, 0.06), cowlMat);
    prop.add(b1, b2);
    group.add(prop);

    this.scene.add(group);
    this.enemies.push({
      id,
      kind: 'fighter',
      position: pos.clone(),
      velocity: new THREE.Vector3(0, 0, -45),
      yaw: Math.random() * Math.PI * 2,
      pitch: 0,
      hp: maxHp,
      maxHp,
      fireCooldown: 1.5 + Math.random() * 2,
      smokeTimer: 0,
      orbitOffset: Math.random() * Math.PI * 2,
      mesh: group,
      prop,
    });
  }

  private createEnemyGunboat(id: string, pos: THREE.Vector3, maxHp: number): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const hullMat = new THREE.MeshStandardMaterial({ color: 0x3b464f, roughness: 0.62, metalness: 0.35 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xb8372b, roughness: 0.5 });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.2, 25), hullMat);
    hull.position.y = 1.4;
    group.add(hull);

    const bow = new THREE.Mesh(new THREE.ConeGeometry(4.8, 8, 4), hullMat);
    bow.rotation.x = -Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.scale.set(1, 1, 0.48);
    bow.position.set(0, 1.4, -15.5);
    group.add(bow);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(4.4, 4.2, 6.4), hullMat);
    bridge.position.set(0, 4.4, 2.0);
    group.add(bridge);

    const turret = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 1.7, 10), trimMat);
    turret.position.set(0, 3.7, -6.5);
    group.add(turret);

    this.scene.add(group);
    this.enemies.push({
      id,
      kind: 'gunboat',
      position: pos.clone(),
      velocity: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      pitch: 0,
      hp: maxHp,
      maxHp,
      fireCooldown: 2 + Math.random() * 2,
      smokeTimer: 0,
      orbitOffset: Math.random() * Math.PI * 2,
      mesh: group,
    });
  }

  public spawnPlayerProjectile(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    speed: number,
    damage: number,
    splashRadius: number
  ): void {
    const mat = splashRadius > 0 ? this.flakBulletMat : this.playerBulletMat;
    const mesh = new THREE.Mesh(this.playerBulletGeo, mat);
    mesh.position.copy(origin);
    mesh.lookAt(origin.clone().add(direction));
    this.scene.add(mesh);

    // Muzzle flash sprite
    this.spawnFireFlash(origin, 0xffe066, 2.8, 0.08);

    this.projectiles.push({
      position: origin.clone(),
      velocity: direction.clone().normalize().multiplyScalar(speed),
      fromPlayer: true,
      damage,
      splashRadius,
      life: 2.3,
      mesh,
    });
  }

  public spawnEnemyProjectile(origin: THREE.Vector3, direction: THREE.Vector3, speed: number, damage: number): void {
    const mesh = new THREE.Mesh(this.enemyBulletGeo, this.enemyBulletMat);
    mesh.position.copy(origin);
    mesh.lookAt(origin.clone().add(direction));
    this.scene.add(mesh);

    this.projectiles.push({
      position: origin.clone(),
      velocity: direction.clone().normalize().multiplyScalar(speed),
      fromPlayer: false,
      damage,
      splashRadius: 0,
      life: 2.6,
      mesh,
    });
  }

  public spawnFireFlash(pos: THREE.Vector3, colorHex: number, scale: number, life: number): void {
    const mat = new THREE.SpriteMaterial({
      map: this.fireTex,
      color: colorHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    sp.scale.set(scale, scale, 1);
    this.scene.add(sp);
    this.effects.push({
      sprite: sp,
      velocity: new THREE.Vector3(),
      life,
      maxLife: life,
      startScale: scale,
      endScale: scale * 1.6,
      baseOpacity: 0.95,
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
    const mat = new THREE.SpriteMaterial({
      map: this.smokeTex,
      color: colorHex,
      transparent: true,
      opacity,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    sp.scale.set(startScale, startScale, 1);
    this.scene.add(sp);
    this.effects.push({
      sprite: sp,
      velocity: vel.clone(),
      life,
      maxLife: life,
      startScale,
      endScale,
      baseOpacity: opacity,
    });
  }

  public spawnExplosion(pos: THREE.Vector3, colorHex = 0xff7b29, count = 10, scale = 5.5): void {
    // Bright additive core flash
    this.spawnFireFlash(pos, 0xfff3b0, scale * 2.8, 0.25);

    for (let i = 0; i < count; i++) {
      const isFire = i < count * 0.55;
      const mat = new THREE.SpriteMaterial({
        map: isFire ? this.fireTex : this.smokeTex,
        color: isFire ? colorHex : 0x2f353b,
        transparent: true,
        opacity: isFire ? 0.92 : 0.72,
        blending: isFire ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.copy(pos);
      const s0 = scale * (0.6 + Math.random() * 0.6);
      sp.scale.set(s0, s0, 1);
      this.scene.add(sp);
      const life = isFire ? 0.55 + Math.random() * 0.35 : 1.2 + Math.random() * 0.6;
      this.effects.push({
        sprite: sp,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 32,
          (Math.random() - 0.15) * 28,
          (Math.random() - 0.5) * 32
        ),
        life,
        maxLife: life,
        startScale: s0,
        endScale: s0 * (isFire ? 2.4 : 3.5),
        baseOpacity: isFire ? 0.92 : 0.7,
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
    onEnemyKilled: (enemy: EnemyUnit) => void
  ): void {
    // Update objectives bobbing & towering orange rescue smoke plumes
    for (const obj of this.objectives) {
      if (obj.completed) {
        obj.mesh.visible = false;
        continue;
      }
      const wy = this.world.getWaveHeight(obj.position.x, obj.position.z, time);
      obj.position.y = wy;
      obj.mesh.position.y = wy;
      obj.mesh.rotation.z = Math.sin(time * 2.1 + obj.position.x) * 0.08;

      if (obj.type === 'rescue') {
        obj.smokeTimer += dt;
        if (obj.smokeTimer > 0.16) {
          obj.smokeTimer = 0;
          this.spawnSoftSmoke(
            new THREE.Vector3(obj.position.x + (Math.random() - 0.5) * 1.5, obj.position.y + 2.5, obj.position.z + (Math.random() - 0.5) * 1.5),
            0xff6a1a,
            4.5,
            24,
            5.2,
            0.64,
            new THREE.Vector3(this.world.windVector.x + (Math.random() - 0.5) * 2.5, 14 + Math.random() * 3, this.world.windVector.z + (Math.random() - 0.5) * 2.5)
          );
        }
      } else if (obj.type === 'mine') {
        const ringMat = obj.ring.material as THREE.MeshBasicMaterial;
        ringMat.opacity = 0.25 + Math.abs(Math.sin(time * 4)) * 0.4;
      }
    }

    // Update enemies
    const fireRateMult = difficulty === 'ace' ? 0.7 : difficulty === 'veteran' ? 1.0 : 1.45;
    const enemyDmg = difficulty === 'ace' ? 8 : difficulty === 'veteran' ? 6 : 4;

    for (const enemy of this.enemies) {
      const toPlayer = playerPos.clone().sub(enemy.position);
      const dist = toPlayer.length();

      // Trailing dark damage smoke when enemy below 55% HP!
      if (enemy.hp < enemy.maxHp * 0.55) {
        enemy.smokeTimer += dt;
        if (enemy.smokeTimer > 0.09) {
          enemy.smokeTimer = 0;
          this.spawnSoftSmoke(enemy.position, 0x26292e, 2.5, 11, 1.6, 0.58, new THREE.Vector3(0, 3, 0));
        }
      }

      if (enemy.kind === 'fighter') {
        if (enemy.prop) enemy.prop.rotation.z += dt * 42;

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

        const speed = 54;
        enemy.velocity.set(
          -Math.sin(enemy.yaw) * Math.cos(enemy.pitch) * speed,
          Math.sin(enemy.pitch) * speed,
          -Math.cos(enemy.yaw) * Math.cos(enemy.pitch) * speed
        );
        enemy.position.addScaledVector(enemy.velocity, dt);
        enemy.position.y = Math.max(24, enemy.position.y);

        enemy.mesh.position.copy(enemy.position);
        enemy.mesh.rotation.order = 'YXZ';
        enemy.mesh.rotation.set(enemy.pitch, enemy.yaw, -THREE.MathUtils.clamp(yawDiff * 1.4, -0.85, 0.85));

        enemy.fireCooldown -= dt;
        if (enemy.fireCooldown <= 0 && dist < 380) {
          const forward = enemy.velocity.clone().normalize();
          const dirToPlayer = toPlayer.clone().normalize();
          if (forward.dot(dirToPlayer) > 0.72) {
            const leadPos = playerPos.clone().addScaledVector(playerVel, (dist / 180) * 0.55);
            const aimDir = leadPos.sub(enemy.position).normalize();
            aimDir.x += (Math.random() - 0.5) * 0.06;
            aimDir.y += (Math.random() - 0.5) * 0.06;
            aimDir.z += (Math.random() - 0.5) * 0.06;
            this.spawnEnemyProjectile(enemy.position, aimDir, 185, enemyDmg);
            enemy.fireCooldown = 0.85 * fireRateMult;
          }
        }
      } else {
        enemy.yaw += dt * 0.14;
        const speed = 11;
        enemy.velocity.set(-Math.sin(enemy.yaw) * speed, 0, -Math.cos(enemy.yaw) * speed);
        enemy.position.addScaledVector(enemy.velocity, dt);
        enemy.position.y = this.world.getWaveHeight(enemy.position.x, enemy.position.z, time);
        enemy.mesh.position.copy(enemy.position);
        enemy.mesh.rotation.set(0, enemy.yaw, Math.sin(time * 1.8 + enemy.orbitOffset) * 0.05);

        enemy.fireCooldown -= dt;
        if (enemy.fireCooldown <= 0 && dist < 420) {
          const leadPos = playerPos.clone().addScaledVector(playerVel, (dist / 165) * 0.5);
          const origin = enemy.position.clone().add(new THREE.Vector3(0, 4.5, 0));
          const aimDir = leadPos.sub(origin).normalize();
          aimDir.x += (Math.random() - 0.5) * 0.08;
          aimDir.y += (Math.random() - 0.5) * 0.08;
          this.spawnEnemyProjectile(origin, aimDir, 165, enemyDmg + 2);
          enemy.fireCooldown = 1.65 * fireRateMult;
        }
      }
    }

    // Update projectiles & collisions
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.position.addScaledVector(p.velocity, dt);
      p.mesh.position.copy(p.position);

      let remove = p.life <= 0 || p.position.y < -1;

      if (!remove && p.fromPlayer) {
        for (let eIdx = this.enemies.length - 1; eIdx >= 0; eIdx--) {
          const enemy = this.enemies[eIdx];
          const hitRadius = (enemy.kind === 'gunboat' ? 14.5 : 10) + p.splashRadius;
          if (p.position.distanceTo(enemy.position) < hitRadius) {
            enemy.hp -= p.damage;
            this.spawnExplosion(p.position, p.splashRadius > 0 ? 0xffb703 : 0xffe066, p.splashRadius > 0 ? 7 : 4, 3.2);
            remove = true;
            if (enemy.hp <= 0) {
              this.spawnExplosion(enemy.position, 0xff5a1f, 14, 7.5);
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
          this.spawnExplosion(p.position, 0xff4d4d, 4, 3.2);
          remove = true;
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Update soft smoke & explosion sprites
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const ef = this.effects[i];
      ef.life -= dt;
      if (ef.life <= 0) {
        this.scene.remove(ef.sprite);
        (ef.sprite.material as THREE.SpriteMaterial).dispose();
        this.effects.splice(i, 1);
      } else {
        ef.sprite.position.addScaledVector(ef.velocity, dt);
        const t = 1 - ef.life / ef.maxLife;
        const s = THREE.MathUtils.lerp(ef.startScale, ef.endScale, t);
        ef.sprite.scale.set(s, s, 1);
        (ef.sprite.material as THREE.SpriteMaterial).opacity = (ef.life / ef.maxLife) * ef.baseOpacity;
      }
    }
  }
}
