import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  AircraftStats,
  CameraMode,
  CrewRole,
  EnemyHudTarget,
  HudSnapshot,
  MissionConfig,
  ObjectiveMarker,
  computeAircraftStats,
} from '../types';
import { SoundEngine } from '../audio/SoundEngine';
import { InputManager } from '../input/InputManager';
import { PacificWorld } from '../world/PacificWorld';
import { CatalinaAircraft } from '../entities/Catalina';
import { MissionEntities } from '../entities/MissionEntities';
import { CrewAI } from '../ai/CrewAI';

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private envTexture: THREE.Texture | null = null;
  private camera: THREE.PerspectiveCamera;
  private sound: SoundEngine;
  private input: InputManager;
  private crewAI = new CrewAI();

  private world!: PacificWorld;
  private aircraft!: CatalinaAircraft;
  private entities!: MissionEntities;
  private config!: MissionConfig;
  private stats!: AircraftStats;

  private running = false;
  private paused = false;
  private cameraMode: CameraMode = 'chase';
  private activeKeyboardRole: CrewRole = 'pilot';
  private simTime = 0;
  private fireCooldown = 0;
  private repairCooldown = 0;
  private enemiesDestroyed = 0;
  private totalEnemies = 0;
  private score = 0;
  private missionState: 'playing' | 'victory' | 'defeat' = 'playing';

  private reticleNormX = 0.5;
  private reticleNormY = 0.5;
  private opsStatusText = 'STANDBY';
  private opsActionProgress = 0;
  private opsActionLabel = '';

  private smoothedFps = 60;
  private lastFrameTs = 0;
  private rafId = 0;
  private onHudUpdate: (snapshot: HudSnapshot, islands: PacificWorld['islands']) => void;
  private onGamepadPoll: (pads: ReturnType<InputManager['getConnectedGamepads']>) => void;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: {
      onHudUpdate: (snapshot: HudSnapshot, islands: PacificWorld['islands']) => void;
      onGamepadPoll: (pads: ReturnType<InputManager['getConnectedGamepads']>) => void;
      onPauseRequest: () => void;
    }
  ) {
    this.canvas = canvas;
    this.onHudUpdate = callbacks.onHudUpdate;
    this.onGamepadPoll = callbacks.onGamepadPoll;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.25, 4500);
    this.envTexture = this.buildGoldenHourEnvironment();
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.85;

    // Subtle selective bloom for blazing sun, golden tracers, orange flares & explosions
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.22,
      0.42,
      1.08
    );
    this.composer.addPass(this.bloomPass);

    this.sound = new SoundEngine();

    this.input = new InputManager({
      onToggleCamera: () => this.toggleCameraMode(),
      onHotSwapRole: (role) => {
        this.activeKeyboardRole = role;
      },
      onPauseToggle: () => callbacks.onPauseRequest(),
      onMuteToggle: () => this.toggleMute(),
    });

    window.addEventListener('resize', this.handleResize);

    // Build an attractive Pacific backdrop immediately behind the lobby
    this.world = new PacificWorld(this.scene);
    this.camera.position.set(0, 62, 220);
    this.camera.lookAt(0, 12, -260);

    this.lastFrameTs = performance.now();
    this.loop(this.lastFrameTs);
  }

  private buildGoldenHourEnvironment(): THREE.Texture {
    // Generate a photorealistic golden-hour sky + turquoise ocean PMREM cubemap for PBR IBL reflections!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    const envSphere = new THREE.Mesh(
      new THREE.SphereGeometry(50, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            vec3 sunDir = normalize(vec3(0.54, 0.34, -0.77));
            vec3 sky = mix(vec3(0.84, 0.90, 0.90), vec3(0.16, 0.46, 0.80), smoothstep(0.0, 0.75, max(d.y, 0.0)));
            vec3 sea = mix(vec3(0.12, 0.54, 0.62), vec3(0.03, 0.20, 0.34), smoothstep(0.0, 0.5, max(-d.y, 0.0)));
            vec3 col = d.y >= 0.0 ? sky : sea;
            float s = max(dot(d, sunDir), 0.0);
            col += vec3(1.5, 1.3, 0.95) * pow(s, 18.0);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    envScene.add(envSphere);
    const rt = pmrem.fromScene(envScene, 0.03);
    pmrem.dispose();
    return rt.texture;
  }

  private handleResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.bloomPass.setSize(window.innerWidth, window.innerHeight);
  };

  public startMission(config: MissionConfig): void {
    this.sound.init();
    this.config = structuredClone(config);
    this.stats = computeAircraftStats(this.config.loadout);

    // Reset scene cleanly
    while (this.scene.children.length > 0) {
      this.scene.remove(this.scene.children[0]);
    }

    this.world = new PacificWorld(this.scene);
    this.aircraft = new CatalinaAircraft(this.scene, this.config.loadout, this.stats);
    this.aircraft.setCameraMode(this.cameraMode);
    this.entities = new MissionEntities(this.scene, this.world);
    this.entities.spawnMission(
      this.config.rescueCount,
      this.config.mineCount,
      this.config.enemyFighters,
      this.config.enemyGunboats,
      this.config.difficulty
    );

    this.simTime = 0;
    this.fireCooldown = 0;
    this.repairCooldown = 0;
    this.enemiesDestroyed = 0;
    this.totalEnemies = this.config.enemyFighters + this.config.enemyGunboats;
    this.score = 0;
    this.missionState = 'playing';
    this.running = true;
    this.paused = false;
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    if (p) this.sound.stopContinuous();
  }

  public isRunning(): boolean {
    return this.running;
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'chase' ? 'fpv' : 'chase';
    if (this.aircraft) this.aircraft.setCameraMode(this.cameraMode);
  }

  public toggleMute(): void {
    this.sound.toggleMute();
  }

  private loop = (ts: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = Math.min(0.05, Math.max(0.001, (ts - this.lastFrameTs) / 1000));
    this.lastFrameTs = ts;
    this.smoothedFps = this.smoothedFps * 0.9 + (1 / rawDt) * 0.1;

    // Poll gamepads for Lobby live view
    this.onGamepadPoll(this.input.getConnectedGamepads());

    if (!this.running || this.paused) {
      // Gentle lobby flyover camera
      const t = ts * 0.00025;
      this.world.update(ts * 0.001, rawDt, false);
      if (!this.running) {
        this.camera.position.set(Math.sin(t) * 260, 72, 160 + Math.cos(t) * 140);
        this.camera.lookAt(0, 18, -320);
      }
      this.composer.render();
      return;
    }

    this.stepSimulation(rawDt);
    this.composer.render();
  };

  private stepSimulation(dt: number): void {
    if (this.missionState !== 'playing') {
      this.world.update(this.simTime, dt, false);
      this.sound.stopContinuous();
      this.emitHud();
      return;
    }

    this.simTime += dt;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.repairCooldown = Math.max(0, this.repairCooldown - dt);

    const rescued = this.entities.objectives.filter((o) => o.type === 'rescue' && o.completed).length;
    const defused = this.entities.objectives.filter((o) => o.type === 'mine' && o.completed).length;
    const extractionReady = rescued >= this.config.rescueCount && defused >= this.config.mineCount;

    // 1. Pilot Input (Human or AI Backfill)
    const humanPilot = this.input.getPilotInput(this.config.seats.pilot, this.activeKeyboardRole === 'pilot');
    const pilotInput =
      humanPilot ?? this.crewAI.computePilotInput(this.aircraft, this.entities.objectives, this.world, extractionReady);

    const waveH = this.world.getWaveHeight(this.aircraft.position.x, this.aircraft.position.z, this.simTime);
    const islandH = this.world.getIslandCollisionHeight(this.aircraft.position.x, this.aircraft.position.z);
    this.aircraft.update(dt, pilotInput, this.stats, waveH, islandH, this.world.windVector);

    // Update camera before projecting reticle/gunner raycast
    this.updateCamera(dt);

    // 2. Gunner Input (Human or AI Backfill)
    const humanGunner = this.input.getGunnerInput(this.config.seats.gunner);
    let fireDir: THREE.Vector3 | null = null;
    let wantsFire = false;

    if (humanGunner) {
      this.reticleNormX = THREE.MathUtils.clamp((humanGunner.aimX + 1) * 0.5, 0.05, 0.95);
      this.reticleNormY = THREE.MathUtils.clamp((1 - humanGunner.aimY) * 0.5, 0.05, 0.95);
      wantsFire = humanGunner.fire;
      const ndc = new THREE.Vector3(humanGunner.aimX, humanGunner.aimY, 0.5).unproject(this.camera);
      fireDir = ndc.sub(this.camera.position).normalize();
    } else {
      const aiGun = this.crewAI.computeGunnerAimAndFire(
        this.aircraft,
        this.entities.enemies,
        this.stats,
        this.camera
      );
      this.reticleNormX = THREE.MathUtils.clamp((aiGun.input.aimX + 1) * 0.5, 0.1, 0.9);
      this.reticleNormY = THREE.MathUtils.clamp((1 - aiGun.input.aimY) * 0.5, 0.1, 0.9);
      wantsFire = aiGun.input.fire;
      fireDir = aiGun.worldTargetDir;
    }

    if (wantsFire && fireDir && this.fireCooldown <= 0) {
      const muzzlePos = this.aircraft.position.clone().addScaledVector(this.aircraft.getForwardVector(), 4);
      this.entities.spawnPlayerProjectile(
        muzzlePos,
        fireDir,
        this.stats.bulletSpeed,
        this.stats.bulletDamage,
        this.stats.splashRadius
      );
      this.sound.playGunshot(this.config.loadout.turret !== 'fifty_cal');
      this.fireCooldown = 1 / this.stats.fireRate;
    }

    // 3. Ops / Specialist Input (Human or AI Backfill)
    const humanOps = this.input.getOpsInput(this.config.seats.ops);
    const opsInput = humanOps ?? this.crewAI.computeOpsInput(this.aircraft, this.entities.objectives, this.repairCooldown);

    if (opsInput.repair && this.repairCooldown <= 0 && this.aircraft.hull < this.aircraft.maxHull) {
      this.aircraft.hull = Math.min(this.aircraft.maxHull, this.aircraft.hull + this.aircraft.maxHull * 0.28);
      this.repairCooldown = 12;
      this.sound.playSuccessChime();
    }

    // Check objective winching / mine defusal
    let activeObjTarget: THREE.Vector3 | null = null;
    let activeBeamColor = 0xffe066;
    this.opsActionProgress = 0;
    this.opsActionLabel = '';
    this.opsStatusText = this.repairCooldown > 0 ? `REPAIR CD ${Math.ceil(this.repairCooldown)}s` : 'STANDBY';

    for (const obj of this.entities.objectives) {
      if (obj.completed) continue;
      const horizDist = Math.hypot(this.aircraft.position.x - obj.position.x, this.aircraft.position.z - obj.position.z);
      const inRange = horizDist < 74 && this.aircraft.position.y < 54;
      if (inRange) {
        if (opsInput.interact) {
          const rate = obj.type === 'rescue' ? this.stats.winchSpeed : this.stats.defuseSpeed;
          obj.progress = Math.min(1, obj.progress + rate * dt);
          this.opsActionProgress = obj.progress;
          this.opsActionLabel = obj.type === 'rescue' ? 'WINCHING PILOT' : 'DISARMING SEA MINE';
          this.opsStatusText = obj.type === 'rescue' ? 'WINCH ACTIVE' : 'DEFUSER ACTIVE';
          activeObjTarget = obj.position;
          activeBeamColor = obj.type === 'rescue' ? 0xffe066 : 0x38f2a6;

          if (obj.progress >= 1) {
            obj.completed = true;
            this.score += obj.type === 'rescue' ? 500 : 400;
            this.sound.playSuccessChime();
            this.entities.spawnExplosion(obj.position, 0x38f2a6, 8, 2.0);
          }
        } else {
          this.opsStatusText = obj.type === 'rescue' ? 'HOLD [F] TO WINCH' : 'HOLD [F] TO DEFUSE';
        }
        break;
      }
    }
    this.aircraft.setWinchTarget(activeObjTarget, activeBeamColor);

    // Check extraction victory near Seaplane Tender
    if (extractionReady) {
      const distTender = Math.hypot(
        this.aircraft.position.x - this.world.tenderPosition.x,
        this.aircraft.position.z - this.world.tenderPosition.z
      );
      if (distTender < this.world.tenderRadius && this.aircraft.position.y < 60) {
        this.missionState = 'victory';
        this.score += 1000;
        this.sound.playSuccessChime();
      }
    }

    // Update world & entities
    this.world.update(this.simTime, dt, extractionReady, this.aircraft.position);
    this.entities.update(
      dt,
      this.simTime,
      this.aircraft.position,
      this.aircraft.velocity,
      this.config.difficulty,
      (dmg) => {
        this.aircraft.hull = Math.max(0, this.aircraft.hull - dmg);
        this.sound.playHitWarning();
        if (this.aircraft.hull <= 0) {
          this.missionState = 'defeat';
          this.sound.playExplosion(true);
        }
      },
      () => {
        this.enemiesDestroyed++;
        this.score += 250;
        this.sound.playExplosion(true);
      }
    );

    this.sound.updateContinuous(
      this.aircraft.throttle,
      this.aircraft.isOnWater,
      this.aircraft.speed / this.stats.maxSpeed,
      this.opsActionProgress,
      this.opsActionProgress > 0.01
    );

    this.emitHud();
  }

  private updateCamera(dt: number): void {
    // Subtle dynamic FOV based on airspeed for thrilling sensation of flight
    const targetFov = this.cameraMode === 'fpv' ? 68 : 60 + Math.min(12, (this.aircraft.speed / 80) * 10);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 4));
      this.camera.updateProjectionMatrix();
    }

    const skimShake = this.aircraft.isOnWater ? (Math.random() - 0.5) * 0.12 : 0;

    if (this.cameraMode === 'fpv') {
      // Exact pilot eye seat framed cleanly over the arched greenhouse canopy, 10-dial + radar dash & yoke!
      const eyeOffset = new THREE.Vector3(-0.08, 1.72 + skimShake, -4.18).applyQuaternion(this.aircraft.root.quaternion);
      this.camera.position.copy(this.aircraft.position).add(eyeOffset);
      this.camera.quaternion.copy(this.aircraft.root.quaternion);
    } else {
      // Dynamic Image-1-inspired chase angle: slightly closer & higher over the broad parasol wing!
      const backOffset = new THREE.Vector3(0, 6.8 + skimShake, 24.5).applyQuaternion(this.aircraft.root.quaternion);
      const desiredPos = this.aircraft.position.clone().add(backOffset);
      desiredPos.y = Math.max(desiredPos.y, 4.5);
      this.camera.position.lerp(desiredPos, Math.min(1, dt * 8.5));

      const lookTarget = this.aircraft.position
        .clone()
        .addScaledVector(this.aircraft.getForwardVector(), 38)
        .add(new THREE.Vector3(0, 1.5, 0));
      this.camera.lookAt(lookTarget);
    }
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number; inFront: boolean } {
    const p = worldPos.clone().project(this.camera);
    return {
      x: (p.x + 1) * 0.5,
      y: (1 - p.y) * 0.5,
      inFront: p.z >= -1 && p.z <= 1,
    };
  }

  private emitHud(): void {
    const rescued = this.entities.objectives.filter((o) => o.type === 'rescue' && o.completed).length;
    const defused = this.entities.objectives.filter((o) => o.type === 'mine' && o.completed).length;
    const extractionReady = rescued >= this.config.rescueCount && defused >= this.config.mineCount;

    const objectives: ObjectiveMarker[] = this.entities.objectives.map((o) => {
      const proj = this.projectToScreen(o.position.clone().add(new THREE.Vector3(0, 6, 0)));
      return {
        id: o.id,
        type: o.type,
        label: o.label,
        x: o.position.x,
        y: o.position.y,
        z: o.position.z,
        progress: o.progress,
        completed: o.completed,
        distance: this.aircraft.position.distanceTo(o.position),
        screenX: proj.x,
        screenY: proj.y,
        inFront: proj.inFront,
      };
    });

    // Always include Seaplane Tender extraction marker
    const tenderProj = this.projectToScreen(this.world.tenderPosition.clone().add(new THREE.Vector3(0, 22, 0)));
    objectives.push({
      id: 'extract-tender',
      type: 'extract',
      label: extractionReady ? 'EXTRACT: TENDER' : 'HOME TENDER',
      x: this.world.tenderPosition.x,
      y: 12,
      z: this.world.tenderPosition.z,
      progress: 0,
      completed: false,
      distance: this.aircraft.position.distanceTo(this.world.tenderPosition),
      screenX: tenderProj.x,
      screenY: tenderProj.y,
      inFront: tenderProj.inFront,
    });

    const enemies: EnemyHudTarget[] = this.entities.enemies.map((e) => {
      const dist = this.aircraft.position.distanceTo(e.position);
      const proj = this.projectToScreen(e.position);
      const leadPos = e.position.clone().addScaledVector(e.velocity, dist / this.stats.bulletSpeed);
      const leadProj = this.projectToScreen(leadPos);
      return {
        id: e.id,
        kind: e.kind,
        x: e.position.x,
        y: e.position.y,
        z: e.position.z,
        hpRatio: e.hp / e.maxHp,
        distance: dist,
        screenX: proj.x,
        screenY: proj.y,
        leadScreenX: leadProj.x,
        leadScreenY: leadProj.y,
        inFront: proj.inFront,
      };
    });

    const headingDeg = (((-this.aircraft.yaw * 180) / Math.PI) % 360 + 360) % 360;

    this.onHudUpdate(
      {
        fps: this.smoothedFps,
        speedKnots: this.aircraft.speed * 1.94,
        altitudeMeters: Math.max(0, this.aircraft.position.y - 2.3),
        headingDeg,
        throttlePct: this.aircraft.throttle * 100,
        hullRatio: this.aircraft.hull / this.aircraft.maxHull,
        engineHeat: this.aircraft.engineHeat,
        isOnWater: this.aircraft.isOnWater,
        isStalling: this.aircraft.isStalling,
        invertPitch: this.input.invertPitch,
        cameraMode: this.cameraMode,
        activeKeyboardRole: this.activeKeyboardRole,
        seats: this.config.seats,
        opsStatusText: this.opsStatusText,
        opsActionProgress: this.opsActionProgress,
        opsActionLabel: this.opsActionLabel,
        repairCooldown: this.repairCooldown,
        rescued,
        totalRescues: this.config.rescueCount,
        defused,
        totalMines: this.config.mineCount,
        enemiesDestroyed: this.enemiesDestroyed,
        totalEnemies: this.totalEnemies,
        extractionReady,
        missionState: this.missionState,
        missionTime: this.simTime,
        score: this.score,
        objectives,
        enemies,
        shipX: this.aircraft.position.x,
        shipZ: this.aircraft.position.z,
        shipHeadingRad: this.aircraft.yaw,
        reticleX: this.reticleNormX,
        reticleY: this.reticleNormY,
        muted: this.sound.isMuted(),
      },
      this.world.islands
    );
  }
}
