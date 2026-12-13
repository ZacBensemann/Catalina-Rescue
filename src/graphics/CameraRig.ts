import * as THREE from 'three';

/**
 * MAYDAY: PACIFIC — AAA Camera Rig
 *
 * Conventions (match entities/Catalina.ts):
 *   aircraft local -Z = forward / nose, +X = starboard (right), +Y = up.
 */

export type ExtendedCameraMode = 'chase' | 'fpv' | 'blister_gunner' | 'winch_cam';

const MODE_ORDER: ExtendedCameraMode[] = ['chase', 'fpv', 'blister_gunner', 'winch_cam'];

/** Per-frame data the rig needs from the game. Only position/quaternion/speed are required. */
export interface CameraUpdateContext {
  /** Aircraft world position (aircraft.position / root.position). */
  position: THREE.Vector3;
  /** Aircraft world orientation (aircraft.root.quaternion). */
  quaternion: THREE.Quaternion;
  /** Airspeed in m/s. */
  speed: number;
  /** Optional cruise speed (m/s) for FOV scaling. Default 48. */
  cruiseSpeed?: number;
  /** Optional max speed (m/s) for FOV scaling. Default 76. */
  maxSpeed?: number;
  /** Load factor in G (1 = level flight). Default 1. */
  gForce?: number;
  /** Altitude above sea level (m). Used for water-skim vibration. */
  altitudeMeters?: number;
  /** Vertical speed (m/s, +up). Used for touchdown jolt strength. */
  verticalSpeedMs?: number;
  isOnWater?: boolean;
  isStalling?: boolean;
  /** 0 = stalled, 1 = plenty of margin. Buffet begins below ~0.35. */
  stallMargin?: number;
  /** 0..1 weather turbulence (adds gentle ambient shake). */
  turbulence?: number;
  /** Gunner aim, -1..1 (GunnerInput.aimX / aimY). Drives blister cam swivel. */
  aimX?: number;
  aimY?: number;
  /** +1 = starboard blister (default), -1 = port blister. */
  blisterSide?: 1 | -1;
  /** FPV free-look, -1..1 each (e.g. right stick / hat / mouse offset). */
  freeLookX?: number;
  freeLookY?: number;
  /** World-space point of the dangling rescue basket / raft for the winch cam. */
  winchTarget?: THREE.Vector3 | null;
  /** 0..1 how far the winch cable is paid out (used only if winchTarget missing). */
  winchExtension?: number;
}

const TAU = Math.PI * 2;

/** Cheap smooth pseudo-noise in [-1, 1], continuous in t. */
function noise1(t: number, seed: number): number {
  return (
    Math.sin(t * 1.0 + seed * 12.9898) * 0.5 +
    Math.sin(t * 2.31 + seed * 78.233) * 0.3 +
    Math.sin(t * 4.77 + seed * 37.719) * 0.2
  );
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep01(x: number): number {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
}

function damp(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

function dampAngle(current: number, target: number, rate: number, dt: number): number {
  let d = (target - current) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return current + d * (1 - Math.exp(-rate * dt));
}

export class CameraRig {
  private mode: ExtendedCameraMode = 'chase';

  // --- shake / kick state ---
  private trauma = 0;
  private recoil = 0;
  private recoilVel = 0;
  private shakeTime = 0;

  // --- transition blending ---
  private hasLastPose = false;
  private lastPos = new THREE.Vector3();
  private lastQuat = new THREE.Quaternion();
  private lastFov = 60;
  private blend = 1;
  private fromPos = new THREE.Vector3();
  private fromQuat = new THREE.Quaternion();
  private fromFov = 60;

  // --- chase state (spring in aircraft-relative space) ---
  private chaseNeedsSnap = true;
  private chaseRel = new THREE.Vector3();
  private chaseRelVel = new THREE.Vector3();
  private chaseYaw = 0;
  private chasePitch = 0;
  private chaseBank = 0;
  private chaseLateral = 0;
  private chaseFov = 58;
  private lookTarget = new THREE.Vector3();

  // --- fpv state ---
  private headSag = 0; // metres, + = head lifted
  private headSagVel = 0;
  private headYaw = 0;
  private headPitch = 0;
  private headRoll = 0;
  private freeYaw = 0;
  private freePitch = 0;
  private jolt = 0;
  private joltVel = 0;

  // --- blister state ---
  private gunAz = 0.2;
  private gunEl = 0;

  // --- winch state ---
  private winchLook = new THREE.Vector3();
  private winchNeedsSnap = true;

  // --- misc ---
  private prevOnWater = false;
  private prevYawRate = 0;
  private smoothedGForce = 1;
  private smoothedFov = 58;

  // scratch
  private readonly _v1 = new THREE.Vector3();
  private readonly _v2 = new THREE.Vector3();
  private readonly _v3 = new THREE.Vector3();
  private readonly _q1 = new THREE.Quaternion();
  private readonly _q2 = new THREE.Quaternion();
  private readonly _e = new THREE.Euler();
  private readonly _m = new THREE.Matrix4();
  private readonly _up = new THREE.Vector3(0, 1, 0);
  private readonly _targetPos = new THREE.Vector3();
  private readonly _targetQuat = new THREE.Quaternion();

  // ---------------------------------------------------------------- public API

  public getMode(): ExtendedCameraMode {
    return this.mode;
  }

  public setMode(mode: ExtendedCameraMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    // Start a smooth cinematic transition from the last rendered pose
    if (this.hasLastPose) {
      this.fromPos.copy(this.lastPos);
      this.fromQuat.copy(this.lastQuat);
      this.fromFov = this.lastFov;
      this.blend = 0;
    }
    if (mode === 'chase') this.chaseNeedsSnap = true;
    if (mode === 'winch_cam') this.winchNeedsSnap = true;
  }

  public cycleMode(): ExtendedCameraMode {
    const i = MODE_ORDER.indexOf(this.mode);
    this.setMode(MODE_ORDER[(i + 1) % MODE_ORDER.length]);
    return this.mode;
  }

  /** Camera trauma 0..1 (explosions ≈ 0.5–1.0, nearby hits ≈ 0.2–0.4). Shake ∝ trauma². */
  public addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  /** Gun recoil kick (0..1 typical ≈ 0.05–0.2 per shot). */
  public addRecoil(amount: number): void {
    this.recoilVel += amount * 9;
    this.recoil = Math.min(1.5, this.recoil + amount * 0.25);
  }

  public getTrauma(): number {
    return this.trauma;
  }

  /** Forces the chase spring to re-snap (call after a respawn/teleport). */
  public reset(): void {
    this.chaseNeedsSnap = true;
    this.winchNeedsSnap = true;
    this.hasLastPose = false;
    this.blend = 1;
    this.trauma = 0;
    this.recoil = 0;
    this.recoilVel = 0;
  }

  public update(camera: THREE.PerspectiveCamera, dtRaw: number, ctx: CameraUpdateContext): void {
    const dt = Math.min(Math.max(dtRaw, 1e-4), 1 / 30);
    this.shakeTime += dt;

    const g = ctx.gForce ?? 1;
    this.smoothedGForce = damp(this.smoothedGForce, g, 10, dt);

    // ---- Derive bank / yaw-rate from aircraft orientation (independent of telemetry sign conventions)
    const right = this._v1.set(1, 0, 0).applyQuaternion(ctx.quaternion);
    const fwd = this._v2.set(0, 0, -1).applyQuaternion(ctx.quaternion);
    const bank = Math.asin(THREE.MathUtils.clamp(-right.y, -1, 1)); // + = banked right
    const pitch = Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1)); // + = nose up
    const yaw = Math.atan2(-fwd.x, -fwd.z);

    // ---- Continuous trauma sources
    const onWater = !!ctx.isOnWater;
    const alt = ctx.altitudeMeters ?? 100;
    const skim = !onWater && alt < 7 && ctx.speed > 22 ? (1 - alt / 7) * clamp01(ctx.speed / 50) : 0;
    const onWaterRumble = onWater ? clamp01(ctx.speed / 40) * 0.5 : 0;
    const stallMargin = ctx.stallMargin ?? 1;
    const stallBuffet = ctx.isStalling ? 0.55 + (1 - stallMargin) * 0.3 : clamp01((0.35 - stallMargin) / 0.35) * 0.45;
    const turb = (ctx.turbulence ?? 0) * 0.18;
    const continuous = Math.max(stallBuffet * 0.55, skim * 0.3, onWaterRumble * 0.4, turb);

    // ---- Touchdown / water-impact jolt
    if (onWater && !this.prevOnWater) {
      const impact = clamp01(Math.abs(ctx.verticalSpeedMs ?? -2) / 6) * 0.6 + 0.25;
      this.trauma = Math.min(1, this.trauma + impact * 0.8);
      this.joltVel -= 4 + impact * 8;
    }
    this.prevOnWater = onWater;

    // Trauma decay
    this.trauma = Math.max(0, this.trauma - dt * 1.15);

    // Recoil spring (critically-damped-ish)
    this.recoilVel += (-95 * this.recoil - 13 * this.recoilVel) * dt;
    this.recoil += this.recoilVel * dt;

    // Jolt spring
    this.joltVel += (-120 * this.jolt - 11 * this.joltVel) * dt;
    this.jolt += this.joltVel * dt;

    // ---- Compute target pose for the active mode
    let fov = 60;
    switch (this.mode) {
      case 'chase':
        fov = this.computeChase(dt, ctx, bank, pitch, yaw, skim);
        break;
      case 'fpv':
        fov = this.computeFpv(dt, ctx, bank, pitch);
        break;
      case 'blister_gunner':
        fov = this.computeBlister(dt, ctx);
        break;
      case 'winch_cam':
        fov = this.computeWinch(dt, ctx);
        break;
    }

    // ---- Smooth mode-to-mode transition
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 0.55);
      const k = smoothstep01(this.blend);
      this._targetPos.lerpVectors(this.fromPos, this._targetPos, k);
      this._targetQuat.slerpQuaternions(this.fromQuat, this._targetQuat, k);
      fov = THREE.MathUtils.lerp(this.fromFov, fov, k);
    }

    // Record pose pre-shake for future transitions
    this.lastPos.copy(this._targetPos);
    this.lastQuat.copy(this._targetQuat);
    this.lastFov = fov;
    this.hasLastPose = true;

    // ---- Shake (trauma² + continuous buffet)
    const traumaTotal = Math.min(1, this.trauma + continuous);
    const shake = traumaTotal * traumaTotal;
    const fpvLike = this.mode === 'fpv' || this.mode === 'blister_gunner';
    const angMax = fpvLike ? 0.045 : 0.03;
    const posMax = fpvLike ? 0.07 : 0.55;
    const t = this.shakeTime * (stallBuffet > 0.2 ? 38 : 24);
    if (shake > 1e-5) {
      this._e.set(
        angMax * shake * noise1(t, 1.1),
        angMax * shake * noise1(t, 2.7),
        angMax * 1.4 * shake * noise1(t, 4.3)
      );
      this._q1.setFromEuler(this._e);
      this._targetQuat.multiply(this._q1);
      this._v3
        .set(noise1(t, 5.9), noise1(t, 7.1), noise1(t, 9.3))
        .multiplyScalar(posMax * shake)
        .applyQuaternion(this._targetQuat);
      this._targetPos.add(this._v3);
    }

    // Recoil: nose-up kick + pull-back along view axis
    if (Math.abs(this.recoil) > 1e-4) {
      this._e.set(this.recoil * 0.012, 0, 0);
      this._q1.setFromEuler(this._e);
      this._targetQuat.multiply(this._q1);
      this._v3.set(0, 0, 1).applyQuaternion(this._targetQuat).multiplyScalar(this.recoil * (fpvLike ? 0.02 : 0.18));
      this._targetPos.add(this._v3);
    }

    // ---- Commit to camera
    camera.position.copy(this._targetPos);
    camera.quaternion.copy(this._targetQuat);
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    this.smoothedFov = fov;
  }

  // ---------------------------------------------------------------- Mode 1: chase

  private computeChase(
    dt: number,
    ctx: CameraUpdateContext,
    bank: number,
    pitch: number,
    yaw: number,
    skim: number
  ): number {
    // Yaw-rate (rad/s) for turn anticipation
    if (this.chaseNeedsSnap) {
      this.chaseYaw = yaw;
      this.chasePitch = pitch * 0.4;
      this.chaseBank = bank;
      this.chaseLateral = 0;
    }
    let dYaw = yaw - this.chaseYaw;
    dYaw = ((dYaw + Math.PI) % TAU + TAU) % TAU - Math.PI;

    // Camera heading lags behind aircraft heading → wing silhouette swings into view during turns
    this.chaseYaw = dampAngle(this.chaseYaw, yaw, 3.6, dt);
    this.chasePitch = damp(this.chasePitch, pitch * 0.45, 3.2, dt);
    this.chaseBank = damp(this.chaseBank, bank, 2.4, dt);

    // Lateral shift to the outside of the turn (banked right → camera drifts left, showing the upper port wing)
    const lateralTarget = THREE.MathUtils.clamp(-Math.sin(this.chaseBank) * 4.2 + dYaw * 5.0, -5.5, 5.5);
    this.chaseLateral = damp(this.chaseLateral, lateralTarget, 2.6, dt);

    // Camera basis from lagged heading (horizon stays stable, no roll)
    this._e.set(this.chasePitch, this.chaseYaw, 0, 'YXZ');
    this._q1.setFromEuler(this._e);

    const lift = THREE.MathUtils.clamp(this.chasePitch * -3.5, -2.5, 3.5);
    const back = 24.5 + THREE.MathUtils.clamp((ctx.speed / (ctx.maxSpeed ?? 76)) * 2.5, 0, 3);
    const height = 6.6 + lift + Math.abs(Math.sin(this.chaseBank)) * 1.3;
    const desiredRel = this._v1.set(this.chaseLateral, height, back).applyQuaternion(this._q1);

    if (this.chaseNeedsSnap) {
      this.chaseRel.copy(desiredRel);
      this.chaseRelVel.set(0, 0, 0);
    } else {
      // Damped spring on the camera's offset from the aircraft (lag from rotation only, never speed)
      const k = 58;
      const c = 2 * Math.sqrt(k) * 0.92;
      this._v2.copy(desiredRel).sub(this.chaseRel).multiplyScalar(k);
      this._v2.addScaledVector(this.chaseRelVel, -c);
      this.chaseRelVel.addScaledVector(this._v2, dt);
      this.chaseRel.addScaledVector(this.chaseRelVel, dt);
    }

    const pos = this._targetPos.copy(ctx.position).add(this.chaseRel);

    // Water-skim splash vibration (positional, fine & fast)
    if (skim > 0.01 || ctx.isOnWater) {
      const s = ctx.isOnWater ? 0.12 * clamp01(ctx.speed / 40) : skim * 0.22;
      const tt = this.shakeTime * 47;
      pos.y += noise1(tt, 3.3) * s;
      pos.x += noise1(tt, 8.1) * s * 0.6;
    }

    // Look target: ahead of the aircraft along the lagged heading, slightly above
    this._v3.set(0, 0, -1).applyQuaternion(this._q1);
    this.lookTarget.copy(ctx.position).addScaledVector(this._v3, 40);
    this.lookTarget.y += 3.2; // keeps aircraft in the lower third of frame
    // Bias look toward the aircraft laterally so the lateral shift shows the wing, not an empty horizon
    this.lookTarget.addScaledVector(this._v2.set(1, 0, 0).applyQuaternion(this._q1), this.chaseLateral * 0.55);

    // Build orientation with gentle bank-lean (25% of aircraft bank)
    this._m.lookAt(pos, this.lookTarget, this._up);
    this._targetQuat.setFromRotationMatrix(this._m);
    this._q2.setFromAxisAngle(this._v2.set(0, 0, 1), -this.chaseBank * 0.25);
    this._targetQuat.multiply(this._q2);

    this.chaseNeedsSnap = false;

    // Dynamic FOV: 58° cruise → 72° dive/full-speed
    const cruise = ctx.cruiseSpeed ?? 48;
    const vmax = ctx.maxSpeed ?? 76;
    const speedN = clamp01((ctx.speed - cruise * 0.85) / Math.max(1, vmax - cruise * 0.85));
    const diveN = clamp01(-pitch / 0.6);
    const fovTarget = 58 + 14 * clamp01(speedN * 0.65 + diveN * 0.55 * (0.4 + 0.6 * speedN) + diveN * 0.15);
    this.chaseFov = damp(this.chaseFov, fovTarget, 2.2, dt);
    return this.chaseFov;
  }

  // ---------------------------------------------------------------- Mode 2: FPV

  private computeFpv(dt: number, ctx: CameraUpdateContext, bank: number, pitch: number): number {
    const g = this.smoothedGForce;

    // Head sag / lift: body mass pushes head down (+G) or floats it up (−G). Spring-damped for weight.
    const gTarget = THREE.MathUtils.clamp((1 - g) * 0.028, -0.16, 0.07); // + lift, − sag (m)
    this.headSagVel += ((gTarget - this.headSag) * 70 - this.headSagVel * 11) * dt;
    this.headSag += this.headSagVel * dt;

    // Turn look-into-bank: head yaws toward the inside of the turn, counter-rolls slightly
    const yawTarget = -THREE.MathUtils.clamp(bank, -1.2, 1.2) * 0.2;
    const pitchTarget = THREE.MathUtils.clamp((g - 1) * -0.012, -0.08, 0.05) + Math.abs(bank) * 0.03;
    const rollTarget = THREE.MathUtils.clamp(bank, -1.2, 1.2) * 0.07; // head stays a bit more level than the airframe
    this.headYaw = damp(this.headYaw, yawTarget, 3.2, dt);
    this.headPitch = damp(this.headPitch, pitchTarget, 3.0, dt);
    this.headRoll = damp(this.headRoll, rollTarget, 3.0, dt);

    // Free-look
    const flx = THREE.MathUtils.clamp(ctx.freeLookX ?? 0, -1, 1);
    const fly = THREE.MathUtils.clamp(ctx.freeLookY ?? 0, -1, 1);
    this.freeYaw = damp(this.freeYaw, -flx * 1.75, 7, dt);
    this.freePitch = damp(this.freePitch, fly * 0.85, 7, dt);

    // Eye point in aircraft local space
    this._v1.set(-0.08, 1.72 + this.headSag + this.jolt * 0.06, -4.18);
    // Slight forward lean under positive G pull-up is implied by pitch; add small lateral head sway on turns
    this._v1.x += THREE.MathUtils.clamp(bank, -1, 1) * 0.04;
    this._v1.applyQuaternion(ctx.quaternion);
    this._targetPos.copy(ctx.position).add(this._v1);

    // Head rotation relative to airframe
    this._e.set(this.headPitch + this.freePitch + this.jolt * 0.05, this.headYaw + this.freeYaw, this.headRoll, 'YXZ');
    this._q1.setFromEuler(this._e);
    this._targetQuat.copy(ctx.quaternion).multiply(this._q1);

    void pitch;
    // Slight FOV widening with speed & big G pull for sense of speed
    const vmax = ctx.maxSpeed ?? 76;
    return 68 + clamp01(ctx.speed / vmax) * 4;
  }

  // ---------------------------------------------------------------- Mode 3: blister gunner

  private computeBlister(dt: number, ctx: CameraUpdateContext): number {
    const side = ctx.blisterSide ?? 1;
    const aimX = THREE.MathUtils.clamp(ctx.aimX ?? 0, -1, 1);
    const aimY = THREE.MathUtils.clamp(ctx.aimY ?? 0, -1, 1);

    // Azimuth measured from straight-out-of-the-blister toward the nose (clamped clear of center wing pylon!)
    const azTarget = THREE.MathUtils.clamp(0.18 - aimX * side * 0.72, -0.85, 0.62);
    const elTarget = THREE.MathUtils.clamp(aimY * 0.75 + 0.06, -0.52, 0.85);
    this.gunAz = damp(this.gunAz, azTarget, 9, dt);
    this.gunEl = damp(this.gunEl, elTarget, 9, dt);

    const ce = Math.cos(this.gunEl);
    // Local look direction: outward = side*X, forward = -Z
    const dir = this._v1.set(Math.cos(this.gunAz) * ce * side, Math.sin(this.gunEl), -Math.sin(this.gunAz) * ce);

    // Blister gun-sight position looking cleanly out past the starboard waist bubble & spinning wing prop
    const bulge = 0.14;
    this._v2.set(1.88 * side + dir.x * bulge, 0.68 + dir.y * bulge, 2.75 + dir.z * bulge);

    // Orientation in local space
    this._m.lookAt(this._v3.set(0, 0, 0), dir, this._up);
    this._q1.setFromRotationMatrix(this._m);
    this._targetQuat.copy(ctx.quaternion).multiply(this._q1);

    this._v2.applyQuaternion(ctx.quaternion);
    this._targetPos.copy(ctx.position).add(this._v2);

    // Engine vibration through the airframe
    const vib = 0.0012 * clamp01(ctx.speed / 40 + 0.3);
    const tt = this.shakeTime * 61;
    this._e.set(noise1(tt, 1.9) * vib, noise1(tt, 4.4) * vib, 0);
    this._q2.setFromEuler(this._e);
    this._targetQuat.multiply(this._q2);

    return 62;
  }

  // ---------------------------------------------------------------- Mode 4: winch cam

  private computeWinch(dt: number, ctx: CameraUpdateContext): number {
    // Camera mount: under the aft belly
    this._v1.set(0.0, -1.55, 3.4).applyQuaternion(ctx.quaternion);
    this._targetPos.copy(ctx.position).add(this._v1);

    // Target: rescue basket/raft if supplied, else a dangling default below the hatch
    if (ctx.winchTarget) {
      this._v2.copy(ctx.winchTarget);
    } else {
      const ext = ctx.winchExtension ?? 0.6;
      this._v2.set(0, -3 - ext * 11, 3.4).applyQuaternion(ctx.quaternion).add(ctx.position);
    }
    // Gentle hover-sway so the shot feels handheld/alive
    const sway = this.shakeTime;
    this._v2.x += Math.sin(sway * 0.9) * 0.35;
    this._v2.z += Math.cos(sway * 0.7) * 0.35;

    if (this.winchNeedsSnap) {
      this.winchLook.copy(this._v2);
      this.winchNeedsSnap = false;
    } else {
      const a = 1 - Math.exp(-5 * dt);
      this.winchLook.lerp(this._v2, a);
    }

    // Up vector = aircraft forward so looking straight down remains well-defined (nose at top of frame)
    const upVec = this._v3.set(0, 0, -1).applyQuaternion(ctx.quaternion);
    // Avoid degeneracy if the look direction is parallel to up
    this._v2.copy(this.winchLook).sub(this._targetPos);
    if (this._v2.lengthSq() < 0.01) this._v2.set(0, -1, 0);
    this._m.lookAt(this._targetPos, this._v2.add(this._targetPos), upVec);
    this._targetQuat.setFromRotationMatrix(this._m);

    // Wider when target is close, tighter when far
    const dist = this.winchLook.distanceTo(this._targetPos);
    return THREE.MathUtils.clamp(78 - dist * 1.6, 48, 74);
  }

  /** Last field-of-view applied (degrees). */
  public getCurrentFov(): number {
    return this.smoothedFov;
  }
}
