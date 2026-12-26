import * as THREE from 'three';
import type { AircraftStats, FlightTelemetry, PilotInput, WeatherState } from '../types';

type LandModel = 'cessna' | 'spitfire' | 'corsair' | 'zero' | 'mustang' | 'mitchell' | 'catalina';
// SI game profiles. Engine and handling coefficients are tuned for keyboard flight.
const landProfiles = {
  cessna: { massKg: 1080, wingArea: 16.2, maxThrust: 3050, maxSpeed: 67, cruiseSpeed: 48, turnRate: 0.98, pitchRate: 0.93 },
  // Heavier naval fighter: higher wing loading and cruise speed, slower turn-in.
  corsair: { massKg: 4850, wingArea: 29.2, maxThrust: 21200, maxSpeed: 176, cruiseSpeed: 110, turnRate: 1.62, pitchRate: 1.34 },
  // Twin radials on a loaded medium bomber. Both engines share one throttle.
  mitchell: { massKg: 12400, wingArea: 57, maxThrust: 2 * 23500, maxSpeed: 130, cruiseSpeed: 91, turnRate: 1.02, pitchRate: 1.11 },
  // Clean high-speed escort. Higher wing loading trades slow turns for speed.
  mustang: { massKg: 3950, wingArea: 21.8, maxThrust: 19200, maxSpeed: 194, cruiseSpeed: 123, turnRate: 1.78, pitchRate: 1.4 },
  // Low wing loading favours slow turns. Aileron forces rise early in dives.
  zero: { massKg: 2410, wingArea: 22.4, maxThrust: 10700, maxSpeed: 148, cruiseSpeed: 88, turnRate: 2.08, pitchRate: 1.65 },
  spitfire: { massKg: 3000, wingArea: 22.5, maxThrust: 14100, maxSpeed: 156, cruiseSpeed: 96, turnRate: 1.85, pitchRate: 1.48 },
  catalina: { massKg: 11800, wingArea: 130, maxThrust: 34000, maxSpeed: 76, cruiseSpeed: 52, turnRate: 0.76, pitchRate: 0.82 },
};

export function landStats(model: LandModel, base: AircraftStats): AircraftStats {
  return { ...base, ...landProfiles[model] };
}

function cruiseAlpha(model: LandModel, height: number) {
  const p = landProfiles[model];
  const cl = p.massKg * 9.81 / (0.6125 * p.cruiseSpeed ** 2 * p.wingArea);
  return (Math.min(1.1,cl * Math.exp(Math.max(0, height) / 8500)) / 1.12 - 0.28) / 5.15;
}

// Approximate clean-aircraft service heights, metres above sea level.
// These are excess-power targets, not geometric boundaries.
const ceilings:Record<LandModel,number>={
  cessna:4267, catalina:5517, mitchell:7376, zero:10000,
  spitfire:11430, corsair:11521, mustang:12771
};

export function serviceCeiling(model:LandModel){
  return ceilings[model];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Full 6-DOF Quaternion Aerodynamic & Flying-Boat Hydrodynamic Flight Dynamics Model.
 *
 * Tuned for IL-2 Sturmovik WWII sim authenticity while remaining joyous and responsive at 60 FPS:
 * - Pure quaternion orientation integration (zero Euler gimbal lock — full loops, barrel rolls,
 *   Immelmanns, inverted flight, slips, stalls, and spin recovery).
 * - True AoA / sideslip lift & drag polar with flap lift/drag shift, high-speed control stiffening
 *   (compressibility / heavy stick in dives), pre-stall buffet, asymmetric wing-drop, and
 *   opposite-rudder + nose-down spin recovery.
 * - Authentic flying-boat hydrodynamics: wave buoyancy spring-damper, V-chine hull planing lift
 *   ("getting on the step" above ~22 m/s), wave-normal alignment torque, water-rudder steering,
 *   and splashdown impact modeling.
 */
export class FlightDynamics {
  public engineRunning = true;
  public groundHeight: number | null = null;
  public onRunway = false;
  public grounded = false;
  private gearDown = true;
  public gearExtension = 1;

  private get wheelHeight(){return this.landModel==='mitchell'?2.35:1.5;}
  private get retractable(){return this.landModel==='mitchell' || this.landModel==='spitfire' || this.landModel==='corsair' || this.landModel==='zero' || this.landModel==='mustang';}

  public get gearState() {
    if (!this.retractable) return undefined;
    if (this.gearDown) return this.gearExtension === 1 ? 'DOWN' : 'LOWERING';
    return this.gearExtension === 0 ? 'UP' : 'RAISING';
  }

  public toggleGear(down = !this.gearDown) {
    if (!this.retractable || this.grounded) return;
    this.gearDown = down;
  }

  public wheelBrake = false;
  private landModel: LandModel | null = null;
  public position = new THREE.Vector3(0, 36, 130);
  public velocity = new THREE.Vector3(0, 0, -48);
  public quaternion = new THREE.Quaternion();
  /** Body-frame angular velocity (rad/s): x = pitch (+nose up), y = yaw (+nose left), z = roll (-bank right) */
  public angularVelocity = new THREE.Vector3();

  public throttle = 0.68;
  /** Catalina radial damage in percent. A stopped engine produces no thrust. */
  public leftEngineDamage = 0;
  public rightEngineDamage = 0;
  /** Catalina bilge load in percent. The arena supplies retained water and pump progress. */
  public hullFlood = 0;
  public icing = 0;
  public passengerKg = 0;

  /** Spawn only. Keep ground track, including under a saved 50 kt tailwind. */
  protectAirStart(wind:THREE.Vector3){
    const speed=this.velocity.length();
    if(speed<1)return;
    const tail=wind.dot(this.velocity)/speed;
    if(speed-tail<44)this.velocity.setLength(tail+44);
  }
  public flaps = 0; // 0 (clean), 0.5 (takeoff), 1.0 (landing)
  public trimPitch = 0; // -0.25..0.25
  public pitchLimiter = false;
  public dogfight = false;
  public limitingPitch = false;
  public preStall = 0;
  public stallRatio = 0;
  public engineHeat = 0;
  /** Manual propeller and cowl levers, 1 = fine pitch / fully open. */
  public engineControls?: { pitch: number; cooling: number };
  public telemetry: FlightTelemetry;

  // Smoothed physical control surface deflections (-1..1)
  private elevatorDeflection = 0;
  private aileronDeflection = 0;
  private rudderDeflection = 0;
  private coordinatedTurn = false;
  private rotationHold = 0;
  private rotationHeight = 0;

  // Internal simulation state for buffet, wing-drop memory, G-load & splash detection
  private simTime = 0;
  private wasInWater = false;
  private stallWingDropSign = 1;
  private smoothedGForce = 1;
  private lastValidHeadingRad = 0;

  // Reusable scratch vectors & quaternions (zero per-frame GC allocations)
  private readonly invQuat = new THREE.Quaternion();
  private readonly deltaQuat = new THREE.Quaternion();
  private readonly tmpVec1 = new THREE.Vector3();
  private readonly tmpVec2 = new THREE.Vector3();
  private readonly tmpVec3 = new THREE.Vector3();
  private readonly vAirWorld = new THREE.Vector3();
  private readonly vBody = new THREE.Vector3();
  private readonly forceBody = new THREE.Vector3();
  private readonly forceWorld = new THREE.Vector3();
  private readonly accelWorld = new THREE.Vector3();
  private readonly accelBody = new THREE.Vector3();
  private readonly angAccelBody = new THREE.Vector3();
  private readonly bodyFwd = new THREE.Vector3();
  private readonly bodyRight = new THREE.Vector3();
  private readonly bodyUp = new THREE.Vector3();

  constructor(initialPos?: THREE.Vector3, initialHeadingRad = 0) {
    this.telemetry = this.createEmptyTelemetry();
    this.reset(initialPos ?? new THREE.Vector3(0, 36, 130), initialHeadingRad);
  }

  private createEmptyTelemetry(): FlightTelemetry {
    return {
      airspeedMs: 48,
      airspeedKnots: 48 * 1.94384,
      verticalSpeedMs: 0,
      altitudeMeters: 34,
      aoaDeg: 2.5,
      sideslipDeg: 0,
      gForce: 1.0,
      bankDeg: 0,
      pitchDeg: 0,
      headingDeg: 0,
      flaps: 0,
      trimPitch: 0,
      isStalling: false,
      stallMargin: 1,
      isOnWater: false,
      isPlaning: false,
      isInverted: false,
      aileronDeflection: 0,
      elevatorDeflection: 0,
      rudderDeflection: 0,
    };
  }

  /**
   * Resets aircraft state cleanly to `pos` and `headingRad` (Three.js Y-yaw: 0 = North -Z, -PI/2 = East +X).
   */
  public reset(pos: THREE.Vector3, headingRad = 0): void {
    this.landModel = null;
    this.gearDown = true;
    this.gearExtension = 1;
    this.groundHeight = null;
    this.onRunway = this.grounded = this.wheelBrake = false;
    this.engineRunning = true;
    this.position.copy(pos);
    this.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), headingRad);
    this.angularVelocity.set(0, 0, 0);

    const fwd = this.getForwardVector(this.bodyFwd);
    const startSpeed = pos.y > 6 ? 52 : 10;
    this.velocity.copy(fwd).multiplyScalar(startSpeed);
    // Establish the initial lift angle without adding climb velocity.
    if (pos.y > 6) this.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0), 0.04));

    this.throttle = pos.y > 6 ? 0.50 : 0.25;
    this.leftEngineDamage = this.rightEngineDamage = 0;
    this.hullFlood = 0;
    this.icing = 0;
    this.passengerKg = 0;
    this.flaps = 0;
    this.trimPitch = 0;
    this.limitingPitch = false;
    this.preStall = this.stallRatio = 0;
    this.engineHeat = 0;
    this.engineControls = undefined;
    this.elevatorDeflection = 0;
    this.aileronDeflection = 0;
    this.rudderDeflection = 0;
    this.coordinatedTurn = false;
    this.rotationHold = 0;
    this.stallWingDropSign = 1;
    this.simTime = 0;
    this.wasInWater = pos.y <= 2.15;
    this.smoothedGForce = 1;
    this.lastValidHeadingRad = headingRad;

    this.updateTelemetry(startSpeed, 0.04, 0, false, 1, this.wasInWater, false, 0);
  }

  public configureLand(model: LandModel, start: 'cold' | 'runway' | 'air', position: THREE.Vector3, headingRad: number, approach = false) {
    this.reset(position, headingRad);
    this.landModel = model;
    this.wasInWater = false;
    this.engineRunning = start !== 'cold';
    this.grounded = start !== 'air';
    this.gearDown = this.grounded || !this.retractable || approach;
    this.gearExtension = Number(this.gearDown);
    // Airport spawn coordinates assume the standard 1.5 m wheel datum.
    if(this.grounded)this.position.y += this.wheelHeight - 1.5;
    this.onRunway = start === 'runway';
    this.groundHeight = this.grounded ? position.y - 1.5 : null;
    const speed = this.grounded ? 0 : landProfiles[model].cruiseSpeed;
    const angle = this.grounded ? 0 : cruiseAlpha(model, position.y);
    this.quaternion.setFromAxisAngle(this.tmpVec1.set(0,1,0), headingRad);
    this.velocity.copy(this.getForwardVector(this.bodyFwd)).multiplyScalar(speed);
    this.quaternion.multiply(this.deltaQuat.setFromAxisAngle(this.tmpVec1.set(1,0,0), angle));
    const p = landProfiles[model];
    const forceScale = 0.6125 * p.wingArea / p.maxThrust;
    const cd0 = clamp(1 / (forceScale * p.maxSpeed**2) - 0.0045, 0.032, 0.088);
    const cl = (0.28 + 5.15 * angle) * 1.12;
    const power = forceScale * speed**2 * (cd0 + 0.048 * cl**2) / (1 + 0.34 * Math.exp(-speed / 26));
    this.throttle = start === 'cold' ? 0 : this.grounded ? 0.1 : clamp(power, 0, 1);
    this.updateTelemetry(speed, angle, 0, false, 1, false, false, 0);
  }

  public getForwardVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(0, 0, -1).applyQuaternion(this.quaternion).normalize();
  }

  public getRightVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(1, 0, 0).applyQuaternion(this.quaternion).normalize();
  }

  public getUpVector(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();
  }

  // Assisted flying uses the same control surfaces and lift limits as manual flight.
  // The pilot commands bank and climb rate, including during the extraction turn.
  public assistApproach(input: PilotInput, holdAltitude = 22): PilotInput {
    const t = this.telemetry;
    if (this.grounded || t.isOnWater || t.airspeedMs < 24 || t.isInverted) return input;
    const limit = clamp((t.airspeedMs - 24) * 4, 8, 38);
    const bank = THREE.MathUtils.degToRad(t.bankDeg);
    const turnRate = 9.81 * Math.sin(bank) / t.airspeedMs;
    const climb = input.pitch * 8 + clamp((holdAltitude - t.altitudeMeters) * 0.19, -2, 3);
    const pitchRate = (climb - t.verticalSpeedMs) * 0.055 + turnRate * Math.tan(clamp(bank,-0.8,0.8));
    return {
      ...input,
      roll: clamp((input.roll * limit - t.bankDeg) * 0.046 + this.angularVelocity.z * 0.38, -1, 1),
      pitch: clamp(1.5 * pitchRate - this.angularVelocity.x * 0.53, -0.55, t.aoaDeg > 14 ? 0 : 0.55),
      yaw: clamp(input.yaw * 0.65 + turnRate * 1.65 + this.angularVelocity.y * 0.4, -1, 1),
    };
  }

  public configureApproach(wind: THREE.Vector3): void {
    // Start on final at 64 kt indicated. Crab into the crosswind.
    this.flaps = 1;
    this.throttle = 0.49;
    const crab = Math.asin(THREE.MathUtils.clamp(wind.x / 33, -0.5, 0.5));
    this.quaternion.setFromEuler(new THREE.Euler(0.015, crab, 0, 'YXZ'));
    this.velocity.set(0, 0, -33 * Math.cos(crab) + wind.z);
  }

  /** Radians, north along -Z. Retain the last usable heading near vertical. */
  // Ground speed matters here. A headwind can keep indicated airspeed
  // above taxi speed even with the aircraft stationary on the water.
  public get moored(): boolean {
    const v=this.velocity;
    return this.telemetry.isOnWater && this.throttle<=.1 && v.x*v.x+v.z*v.z<=64
      && Math.abs(v.y)<=4 && this.getUpVector(this.bodyUp).y>.86;
  }

  public getHeadingRad(): number {
    const fwd = this.getForwardVector(this.tmpVec1);
    const horizLen = Math.hypot(fwd.x, fwd.z);
    if (horizLen > 0.08) {
      this.lastValidHeadingRad = Math.atan2(-fwd.x, -fwd.z);
    }
    return this.lastValidHeadingRad;
  }

  /**
   * Evaluates full 360-degree wing lift coefficient CL(alpha, flaps) including smooth stall drop-off
   * and inverted-flight negative-AoA lift.
   */
  private evaluateLiftCoefficient(alphaRad: number, flaps: number): {
    cl: number;
    alphaCritPos: number;
    alphaCritNeg: number;
    stallRatio: number;
    isStalled: boolean;
  } {
    const alphaCritPos = THREE.MathUtils.degToRad(16.0 + flaps * 2.2);
    const alphaCritNeg = -THREE.MathUtils.degToRad(14.5);
    const cl0 = 0.28 + flaps * 0.62;
    const clSlope = 5.15;

    let cl: number;
    let isStalled = false;
    let stallRatio = 0;

    if (alphaRad >= alphaCritNeg && alphaRad <= alphaCritPos) {
      // Attached linear lift curve with gentle soft shoulder approaching critical AoA
      const linearCl = cl0 + clSlope * alphaRad;
      const posFrac = alphaRad > 0 ? alphaRad / alphaCritPos : 0;
      const negFrac = alphaRad < 0 ? alphaRad / alphaCritNeg : 0;
      stallRatio = Math.max(posFrac, negFrac);

      const shoulder = smoothstep(0.82, 1.0, stallRatio);
      cl = linearCl * (1 - shoulder * 0.1);
    } else if (alphaRad > alphaCritPos) {
      // Positive AoA stall: smooth drop from peak CL into post-stall flat-plate regime
      isStalled = true;
      const excess = alphaRad - alphaCritPos;
      stallRatio = 1 + excess / THREE.MathUtils.degToRad(12);
      const peakCl = (cl0 + clSlope * alphaCritPos) * 0.9;
      const postStallCl = 1.08 * Math.sin(2 * alphaRad);
      const dropBlend = smoothstep(0, THREE.MathUtils.degToRad(11), excess);
      cl = lerp(peakCl, postStallCl, dropBlend);
    } else {
      // Negative AoA stall (inverted high-G pull)
      isStalled = true;
      const excess = alphaCritNeg - alphaRad;
      stallRatio = 1 + excess / THREE.MathUtils.degToRad(12);
      const minCl = (cl0 + clSlope * alphaCritNeg) * 0.9;
      const postStallCl = 1.08 * Math.sin(2 * alphaRad);
      const dropBlend = smoothstep(0, THREE.MathUtils.degToRad(11), excess);
      cl = lerp(minCl, postStallCl, dropBlend);
    }

    // High-aspect parasol wing efficiency factor tuned for PBY-5A Catalina handling
    return { cl: cl * 1.12, alphaCritPos, alphaCritNeg, stallRatio, isStalled };
  }

  /**
   * Advances 6-DOF flight and flying-boat hydrodynamics by `dt` seconds.
   * Limits each sub-step to 1/120 s for crisp numerical stability at lower framerates.
   */
  public step(
    dt: number,
    input: PilotInput,
    stats: AircraftStats,
    weather: WeatherState,
    windAtCraft: THREE.Vector3,
    waveHeight: number,
    waveNormal: THREE.Vector3,
    islandHeight: number
  ): { terrainDamage: number; splashDamage: number } {
    const safeDt = clamp(dt, 0.0005, 0.05);
    const subSteps = Math.ceil(safeDt * 120);
    const h = safeDt / subSteps;

    let totalTerrainDamage = 0;
    let totalSplashDamage = 0;

    for (let s = 0; s < subSteps; s++) {
      const dmg = this.stepSub(h, input, stats, weather, windAtCraft, waveHeight, waveNormal, islandHeight);
      totalTerrainDamage += dmg.terrainDamage;
      totalSplashDamage += dmg.splashDamage;
    }

    return { terrainDamage: totalTerrainDamage, splashDamage: totalSplashDamage };
  }

  private stepSub(
    dt: number,
    input: PilotInput,
    stats: AircraftStats,
    weather: WeatherState,
    windAtCraft: THREE.Vector3,
    waveHeight: number,
    waveNormal: THREE.Vector3,
    islandHeight: number
  ): { terrainDamage: number; splashDamage: number } {
    this.simTime += dt;
    let terrainDamage = 0;
    let splashDamage = 0;

    const gravity = 9.81;
    const twin = !this.landModel || this.landModel === 'catalina';
    const flood = twin ? clamp(this.hullFlood, 0, 100) * .01 : 0;
    // Retained bilge water stays aboard on takeoff until pumped out.
    // Passengers increase wing loading without adding engine power or buoyancy.
    const loadRatio = 1 + .12 * flood + this.passengerKg/stats.massKg;
    const mass = stats.massKg * loadRatio;
    const wingArea = stats.wingArea;
    const massScale = this.landModel ? 1 : 11800 / mass;
    const pavement = this.landModel !== null && this.groundHeight !== null;
    // Two seconds from stop to stop, reversible even during a stall.
    if (this.gearExtension !== Number(this.gearDown)) {
      const remaining = Number(this.gearDown) - this.gearExtension;
      this.gearExtension += Math.abs(remaining) <= dt / 2 + 1e-9 ? remaining : Math.sign(remaining) * dt / 2;
    }
    const wheelLine = (this.groundHeight ?? 0) + this.wheelHeight;
    this.grounded = pavement && this.position.y <= wheelLine + 0.005;

    // 1. Pilot throttle, flaps & elevator trim updates
    if (!this.engineRunning) {
      this.throttle = 0;
    } else if (input.useAbsoluteThrottle) {
      this.throttle = clamp(input.throttle, 0, 1);
    } else {
      this.throttle = clamp(this.throttle + input.throttleDelta * dt * 0.65, 0, 1);
    }

    // Flaps deploy smoothly via hydraulic actuator (realistic ~2.2s full travel)
    const targetFlaps = clamp(input.flaps, 0, 1);
    this.flaps = lerp(this.flaps, targetFlaps, Math.min(1, dt * 3.8));
    this.trimPitch = clamp(input.trimPitch, -0.25, 0.25);

    this.vAirWorld.copy(this.velocity).sub(windAtCraft);
    const airspeed = this.vAirWorld.length();
    const manual = this.engineControls;
    let propLoss = 0, cowlDrag = 0;
    if (manual && Number.isFinite(manual.pitch) && Number.isFinite(manual.cooling)) {
      const coarse = 1 - clamp(manual.pitch, 0, 1);
      const open = clamp(manual.cooling, 0, 1);
      const cruise = smoothstep(.25 * stats.cruiseSpeed, stats.cruiseSpeed, airspeed);
      // Coarse blades sacrifice static thrust and run cooler at cruise RPM.
      propLoss = .28 * coarse * (1 - cruise);
      cowlDrag = .0022 * open;
      const heating = .19 * this.throttle ** 3 * (1 - .45 * coarse * cruise);
      const cooling = (.03 + .15 * open) * (.55 + .45 * cruise) * (.25 + .75 * this.engineHeat);
      this.engineHeat = clamp(this.engineHeat + dt * (heating - cooling - .2 * (1 - this.throttle) ** 2), 0, 1);
    } else if (this.throttle > 0.88) {
      const heatRate = 0.09 + (this.throttle - 0.88) * 0.55;
      this.engineHeat = Math.min(1, this.engineHeat + dt * heatRate);
    } else {
      const cooling = 0.16 + clamp(this.velocity.length() / 70, 0, 0.14);
      this.engineHeat = Math.max(0, this.engineHeat - dt * cooling);
    }

    // Smooth hydraulic/cable control surface actuators
    // A held keyboard pull from the ground is a takeoff rotation gesture.
    // Release or manoeuvre to assume full authority immediately. Flying
    // low over hills or the runway never activates this on its own.
    if (input.pitch < 0.9 || Math.abs(input.roll) > 0.01 || Math.abs(input.yaw) > 0.01) {
      this.rotationHold = 0;
    } else if (this.grounded) {
      this.rotationHold = 8;
      this.rotationHeight = wheelLine;
    } else {
      this.rotationHold = this.position.y > this.rotationHeight + 20 ? 0 : Math.max(0, this.rotationHold - dt);
    }
    const rotation = smoothstep(0, 1, this.rotationHold) * (1 - smoothstep(12, 20, this.position.y - this.rotationHeight));
    const cmdElevator = clamp(input.pitch, -1, 1) * lerp(1, 0.22, rotation);
    const cmdAileron = clamp(input.roll, -1, 1);
    const cmdRudder = clamp(input.yaw, -1, 1);
    this.aileronDeflection = lerp(this.aileronDeflection, cmdAileron, Math.min(1, dt * 12.5));
    this.rudderDeflection = lerp(this.rudderDeflection, cmdRudder, Math.min(1, dt * 10.5));

    // 2. Relative airspeed vector in world & body frames (-Z forward, +Y up, +X right)
    this.invQuat.copy(this.quaternion).invert();
    this.vBody.copy(this.vAirWorld).applyQuaternion(this.invQuat);

    // True Angle of Attack (alpha) and Sideslip (beta)
    let alpha = 0;
    let beta = 0;
    if (airspeed > 1.5) {
      const fwdSpeed = -this.vBody.z;
      alpha = Math.atan2(-this.vBody.y, Math.abs(fwdSpeed) > 0.25 ? fwdSpeed : 0.25 * Math.sign(fwdSpeed || 1));
      beta = Math.atan2(this.vBody.x, Math.max(1.5, Math.hypot(fwdSpeed, this.vBody.y)));
    }

    // 3. Atmospheric density & dynamic pressure
    const altMeters = Math.max(0, this.position.y - waveHeight);
    const rho = 1.225 * Math.exp(-altMeters / 8500);
    const qDyn = 0.5 * rho * airspeed * airspeed;

    // 4. Aerodynamic Forces (Lift, Drag Polar, Side-Force) in Body Frame
    this.forceBody.set(0, 0, 0);
    const liftEval = this.evaluateLiftCoefficient(alpha, this.flaps);

    // Calibrate parasitic CD0 from aircraft stats so each loadout matches its rated maxSpeed
    const refQMax = 0.5 * 1.225 * stats.maxSpeed * stats.maxSpeed * wingArea;
    const cd0 = clamp(stats.maxThrust / Math.max(1, refQMax) - 0.0045, 0.032, 0.088);
    const flapDrag = this.flaps * (0.042 + this.flaps * 0.036);
    const kInduced = 0.048; // AR ~8.5 parasol wing
    const postStallDrag = liftEval.isStalled ? 1.15 * Math.sin(alpha) * Math.sin(alpha) : 0;
    const sideslipDrag = 0.28 * Math.sin(beta) * Math.sin(beta);
    const gearDrag = this.retractable ? 0.012 * this.gearExtension : 0;
    const cd = cd0 + gearDrag + flapDrag + kInduced * liftEval.cl * liftEval.cl + postStallDrag + sideslipDrag + cowlDrag;

    if (airspeed > 0.5) {
      // Normalized airflow velocity direction in body frame
      const vDir = this.tmpVec1.copy(this.vBody).divideScalar(airspeed);

      // Drag acts strictly opposite to relative velocity vector
      const dragMag = qDyn * wingArea * cd;
      this.forceBody.addScaledVector(vDir, -dragMag);

      // Lift acts perpendicular to velocity and body right (+X): liftDir = (+X) x vDir
      const liftDir = this.tmpVec2.set(1, 0, 0).cross(vDir);
      if (liftDir.lengthSq() > 1e-6) {
        liftDir.normalize();
      } else {
        liftDir.set(0, 1, 0);
      }
      const liftMag = qDyn * wingArea * liftEval.cl;
      this.forceBody.addScaledVector(liftDir, liftMag);

      // Side-force restoring sideslip (vertical stabilizer + deep flying-boat hull keel)
      const cyBeta = 0.72;
      const sideForceX = -qDyn * wingArea * cyBeta * Math.sin(beta) * Math.cos(beta);
      this.forceBody.x += sideForceX;
    }

    // 5. Twin Pratt & Whitney Radial Engine Thrust along Body -Z
    // Scales with air density & prop efficiency (higher static thrust at low takeoff speeds)
    const densityRatio = rho / 1.225;
    const propEfficiency = 1.0 + 0.34 * Math.exp(-airspeed / 26);
    // Slight overheat power derate if pilot pushes engine heat to 100%
    const heatFactor = this.engineHeat > 0.92 ? 1.0 - (this.engineHeat - 0.92) * 2.5 : 1.0;
    let fullThrust = stats.maxThrust * densityRatio * propEfficiency * heatFactor;
    if (altMeters > 1000) {
      // At best L/D the parasitic and induced drag terms are equal.
      // Leave ~100 ft/min excess power at rated altitude, then let it
      // fall away. The pilot can trade airspeed for height beyond it.
      const ceiling = serviceCeiling(this.landModel ?? 'catalina');
      const weight = stats.massKg * gravity;
      const bestCl = Math.sqrt(cd0 / kInduced);
      const bestSpeed = Math.sqrt(2 * weight / (rho * wingArea * bestCl));
      const rated = weight * (2 * Math.sqrt(cd0 * kInduced) + .508 / bestSpeed);
      const fade = clamp((altMeters - 1000)/(ceiling - 1000),0,1);
      // At altitude the lower charge pressure reduces heat derating.
      const sustained = lerp(heatFactor, 1, smoothstep(1000, 2600, altMeters));
      const low = stats.maxThrust * Math.exp(-1000/8500) * propEfficiency * sustained;
      fullThrust = lerp(low, rated, fade) * Math.exp(-Math.max(0, altMeters - ceiling) / 2300);
    }
    const thrustMag = fullThrust * (1 - propLoss) * this.throttle * (1 - .3 * this.icing);
    const leftLoss = twin ? clamp(this.leftEngineDamage, 0, 100) * 0.01 : 0;
    const rightLoss = twin ? clamp(this.rightEngineDamage, 0, 100) * 0.01 : 0;
    const available = 1 - (leftLoss + rightLoss) * 0.5;
    this.forceBody.z -= thrustMag * available;

    // 6. Water Contact & Flying-Boat Hydrodynamics
    const waterLineY = waveHeight + 2.15;
    const submersion = waterLineY - this.position.y;
    const hullInWater = !pavement && submersion > 0;
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const isOnWater = !pavement && submersion >= -0.03;
    if (hullInWater && this.landModel && this.landModel !== 'catalina') terrainDamage = 100;
    const isPlaning = hullInWater && horizSpeed >= 22.0;

    // Only the first contact transfers impact energy. Hitting the uphill face
    // of a swell, burying the bow or skidding sideways all increase hull load.
    if (hullInWater && !this.wasInWater) {
      const sink = Math.max(0, -this.velocity.dot(waveNormal));
      const bow = Math.max(0, -this.getForwardVector(this.bodyFwd).dot(waveNormal) - 0.06);
      const skid = Math.abs(this.velocity.dot(this.getRightVector(this.bodyRight)));
      const impact = sink + bow * horizSpeed * 0.6 + Math.max(0, skid - 4) * 0.35;
      splashDamage = Math.min(35, Math.max(0, impact ** 2 - 4.8 ** 2) * 0.2);
    }
    this.wasInWater = hullInWater;

    // 7. Aerodynamic Rotational Dynamics (IL-2 Sturmovik WWII Control Feel)
    const airborne = !hullInWater && !isOnWater && !this.grounded;
    const previousRatio = this.stallRatio;
    this.stallRatio = airborne ? liftEval.stallRatio : 0;
    this.preStall = airspeed > 8 ? smoothstep(.82, 1, this.stallRatio) : 0;

    // Predict the wing load one actuator response ahead. Restrict only
    // commands driving farther from zero AoA, never recovery or a release.
    let elevator = cmdElevator;
    if (this.pitchLimiter && this.retractable && airborne && airspeed > 8 && alpha * cmdElevator > 0) {
      const rise = previousRatio > 0 ? clamp((this.stallRatio - previousRatio) / dt, 0, 3) : 0;
      const predicted = this.stallRatio + .16 * rise;
      const direction = Math.sign(cmdElevator);
      const critical = Math.abs(direction > 0 ? liftEval.alphaCritPos : liftEval.alphaCritNeg);
      const projectedCL = direction * liftEval.cl + 5.15 * 1.12 * critical * .16 * rise;
      const projectedG = qDyn * wingArea * projectedCL / (mass * gravity);
      const loadLimit = direction > 0 ? 7.5 : 4;
      const resistance = Math.max(smoothstep(.60, .96, predicted),
        smoothstep(.64, 1, projectedG / loadLimit));
      elevator = direction * Math.min(Math.abs(cmdElevator), 1 - resistance);
    }
    this.limitingPitch = elevator !== cmdElevator;
    this.elevatorDeflection = lerp(this.elevatorDeflection, elevator, Math.min(1, dt * 11.5));

    const qNorm = clamp(qDyn / 1450, 0, 2.5);
    const airFactor = Math.sqrt(Math.max(0.02, qNorm));

    // Scale stick forces to each airframe. Keep enough authority to recover
    // from a power dive even at the upper end of the simulated speed range.
    const diveExcess = Math.max(0, (airspeed - stats.maxSpeed * 0.9) / (stats.maxSpeed * 0.48));
    const highSpeedStiffen = Math.max(0.52, 1 / (1 + Math.pow(diveExcess, 1.65)));

    // Propwash airflow over horizontal stabilizer & rudder enables low-speed control & water taxiing
    const propWash = 0.24 * this.throttle * available * (1 - clamp(airspeed / 36, 0, 1));

    const effPitch = clamp(airFactor * highSpeedStiffen + propWash, 0.16, 1.48);
    const effYaw = clamp(airFactor * (0.95 + 0.05 * highSpeedStiffen) + propWash * 1.18, 0.18, 1.45);
    // Ailerons lose authority during deep stall so rudder becomes key for IL-2 spin recovery
    const stallAileronFade = liftEval.isStalled ? clamp(1 - (liftEval.stallRatio - 1) * 0.55, 0.32, 1) : 1;
    const rollAuthority = this.landModel === 'zero' ? 1 - .36 * clamp((airspeed - 95) / 48, 0, 1) : 1;
    const effRoll = clamp(airFactor * highSpeedStiffen * stallAileronFade * rollAuthority, 0.08, 1.48);

    // Primary control angular accelerations (body frame: +X nose up, -Y nose right, -Z bank right)
    const pitchCtrl = this.elevatorDeflection * stats.pitchRate * 3.85 * effPitch * massScale;
    const rollCtrl = -this.aileronDeflection * stats.turnRate * (5.6 + 3.9 * (1 - this.flaps)) * effRoll * massScale;
    const yawCtrl = -this.rudderDeflection * stats.turnRate * 2.4 * effYaw * massScale;

    // Aerodynamic weathercock stability (pitch into alpha_eq, yaw into zero sideslip)
    // Trim shifts the natural hands-off equilibrium AoA cleanly; flaps add slight nose-down pitch moment
    const alphaEq = (this.landModel ? cruiseAlpha(this.landModel, altMeters) : 0.04) + this.trimPitch * 0.52 - this.flaps * 0.025;
    const pitchStab = -(alpha - alphaEq) * 2.75 * clamp(qNorm, 0.08, 1.8);
    const yawStab = -beta * 3.85 * clamp(qNorm, 0.08, 1.9);

    // High-wing parasol dihedral stability (sideslip rolls wings away from slip)
    const dihedralRoll = beta * 1.08 * clamp(qNorm, 0.05, 1.6);

    // Subtle WWII adverse yaw from aileron drag (counteracted by rudder for coordinated turns)
    const adverseYaw = this.aileronDeflection * 0.16 * airFactor;

    // Aerodynamic rotational damping (weighty twin-engine Catalina inertia)
    const pitchDamp = -this.angularVelocity.x * (2.9 + 1.85 * airFactor);
    const yawDamp = -this.angularVelocity.y * (2.65 + 1.55 * airFactor);
    const rollDamp = -this.angularVelocity.z * (3.65 + 2.25 * airFactor);

    this.angAccelBody.set(
      pitchCtrl + pitchStab + pitchDamp,
      yawCtrl + yawStab + adverseYaw + yawDamp,
      rollCtrl + dihedralRoll + rollDamp
    );

    // Ease the last part of an aggressive pull on high-rate aircraft. Reduce
    // the moment only while driving deeper into the buffet, never on recovery.
    const clean = 1 - this.flaps;
    const load = smoothstep(stats.cruiseSpeed * 1.04, stats.cruiseSpeed * 1.38, airspeed) * clean * 0.42;
    if (alpha * this.elevatorDeflection > 0) {
      const pressure = load * smoothstep(0.65, 1.0, liftEval.stallRatio);
      let resistance = pressure;
      if (this.retractable) {
        // Ease earlier on nimble fighters and the heavily loaded bomber.
        // At low energy the stick can still request more lift than is available.
        const pull = this.landModel === 'mitchell' ? .5 : .38 + .06 * smoothstep(1.32, 1.65, stats.pitchRate);
        // Hand back to the existing high-speed stiffening in a power dive.
        const speedRatio = airspeed / stats.cruiseSpeed;
        const energy = smoothstep(.62, .95, speedRatio) * (1 - smoothstep(1.02, 1.18, speedRatio));
        const easing = (alpha < 0 ? .55 : pull) * energy * smoothstep(.24, .82, liftEval.stallRatio);
        resistance = Math.max(pressure, easing);
      }
      this.angAccelBody.x -= pitchCtrl * resistance;
    }

    // Sustained full rudder (with stick centered) coordinates a gentle turn;
    // any stick roll or pitch deflection (> 0.008) immediately hands 100% pure unassisted 6-DOF control to the pilot!
    if (isOnWater || this.flaps > 0.1 || airspeed < 25 || liftEval.isStalled
      || Math.abs(this.telemetry.bankDeg) > 75 || Math.abs(this.telemetry.pitchDeg) > 45
      || Math.abs(cmdAileron) > 0.008 || Math.abs(cmdElevator) > 0.008) {
      this.coordinatedTurn = false;
    } else if (Math.abs(this.rudderDeflection) > 0.8) {
      this.coordinatedTurn = true;
    } else if (Math.abs(this.telemetry.bankDeg) < 1 && Math.abs(this.rudderDeflection) < 0.05) {
      this.coordinatedTurn = false;
    }
    const linkage = clean * (this.coordinatedTurn ? 1 : 0)
      * (1 - smoothstep(0.06, 0.4, Math.abs(this.aileronDeflection)))
      * (1 - smoothstep(0.06, 0.4, Math.abs(this.elevatorDeflection)))
      * smoothstep(23, 36, airspeed) * (1 - smoothstep(0.8, 1, liftEval.stallRatio));
    if (linkage > 0 && !isOnWater) {
      const { bankDeg, verticalSpeedMs } = this.telemetry;
      const bank = THREE.MathUtils.degToRad(bankDeg);
      const targetBank = this.rudderDeflection * smoothstep(25, 49, airspeed) * 1.02;
      const rate = gravity * Math.sin(bank) / airspeed;
      const pitchRate = rate * Math.tan(clamp(bank, -1.1, 1.1)) - verticalSpeedMs * 0.047;
      const accel = this.angAccelBody;
      accel.z = lerp(accel.z, clamp(bank - targetBank, -0.55, 0.55) * 10 + rollDamp, linkage);
      accel.x = lerp(accel.x, pitchRate * 5.4 + pitchDamp + pitchStab, linkage);
      accel.y = lerp(accel.y, -rate * 4.2 + yawDamp + yawStab, linkage);
    }

    // The live radial pushes the nose toward the failed engine. Use the
    // model's 3.9 m offset and an estimated 5 m yaw radius of gyration.
    if (leftLoss !== rightLoss) {
      const differential = 0.5 * thrustMag * (leftLoss - rightLoss);
      this.angAccelBody.y += 3.9 * differential / (mass * 25);
    }

    // 8. Pre-Stall Buffet, Asymmetric Wing-Drop & IL-2 Spin Recovery
    const isStalling = airborne && liftEval.isStalled && airspeed > 6;

    // Stall margin: 1 = plenty of margin, 0 = stalled
    let stallMargin = 1;
    if (airborne) {
      const aoaMargin = clamp(1 - smoothstep(0.55, 1.0, liftEval.stallRatio), 0, 1);
      const minFlySpeed = this.landModel
        ? Math.sqrt(2 * mass * gravity / (rho * wingArea * (1.7 + this.flaps * 0.7)))
        // The Pacific Catalina's tuned dry speed also rises with the square root of weight.
        : (24.5 - this.flaps * 3.8) * Math.sqrt(loadRatio);
      const spdMargin = clamp((airspeed - minFlySpeed) / 14, 0, 1);
      stallMargin = Math.min(aoaMargin, spdMargin);
    }

    // Pre-stall buffet begins at ~82% of critical AoA (~13.5 deg) as a tactile warning
    if (airborne && liftEval.stallRatio > 0.82 && airspeed > 8) {
      const buffetAmp = smoothstep(0.82, 1.15, liftEval.stallRatio) * 0.65;
      this.angAccelBody.x += Math.sin(this.simTime * 29.0) * buffetAmp * 0.55;
      this.angAccelBody.z += Math.cos(this.simTime * 34.5 + 0.8) * buffetAmp * 0.95;
    }

    if (isStalling) {
      const stallExcess = clamp(liftEval.stallRatio - 1.0, 0, 1.5);

      // Determine wing-drop side from sideslip/roll rate or subtle P-factor torque bias
      if (Math.abs(beta) > 0.03) {
        this.stallWingDropSign = Math.sign(beta);
      } else if (Math.abs(this.angularVelocity.z) > 0.15) {
        this.stallWingDropSign = -Math.sign(this.angularVelocity.z);
      }

      // Natural aerodynamic nose-down stall recovery pitching moment (towards zero AoA)
      const noseRecovery = -Math.sign(alpha) * (1.25 + stallExcess * 2.6);
      this.angAccelBody.x += noseRecovery;

      // Asymmetric stalled wing drop (incipient spin entry if pilot holds full back stick)
      const wingDropTorque = this.stallWingDropSign * (0.95 + stallExcess * 1.45);
      this.angAccelBody.z -= wingDropTorque;
      this.angAccelBody.y -= this.stallWingDropSign * (0.35 + stallExcess * 0.6);

      // IL-2 style clean opposite-rudder recovery: pressing rudder opposite to wing-drop halts spin!
      if (Math.sign(this.rudderDeflection) === -this.stallWingDropSign && Math.abs(this.rudderDeflection) > 0.15) {
        const recovery = Math.abs(this.rudderDeflection) * 2.4;
        this.angAccelBody.z += this.stallWingDropSign * recovery;
        this.angAccelBody.y += this.stallWingDropSign * recovery * 0.9;
      }
    }

    // 9. Atmospheric Turbulence Torques (squall gusts gently jostle wings & tail)
    if (airborne && weather.turbulence > 0.05) {
      const tScale = weather.turbulence * (0.18 + weather.gustStrength * 0.35) * clamp(airspeed / 45, 0.3, 1.2);
      this.angAccelBody.x += Math.sin(this.simTime * 3.7 + this.position.x * 0.02) * tScale * 0.55;
      this.angAccelBody.y += Math.cos(this.simTime * 2.9 + this.position.z * 0.02) * tScale * 0.38;
      this.angAccelBody.z += Math.sin(this.simTime * 4.3 + this.position.y * 0.04) * tScale * 0.95;
    }

    // 10. Transform Body Forces to World Frame & Add Gravity
    this.forceWorld.copy(this.forceBody).applyQuaternion(this.quaternion);
    this.forceWorld.y -= mass * gravity;

    // 11. Apply Flying-Boat Hull Hydrodynamics (Buoyancy, Planing "on the step", Water Drag & Steering)
    if (hullInWater) {
      const planingFactor = smoothstep(14.0, 23.5, horizSpeed);

      // Wave buoyancy spring-damper + stepped hull hydrodynamic planing lift
      const buoyancyAccelY = submersion * 26.0 - this.velocity.y * 5.2;
      const planingLiftY = planingFactor * clamp(submersion * 12.0 + 2.4, 0, 9.5);
      // More draft and less effective displacement as compartments flood.
      this.forceWorld.y += stats.massKg * (1 - .2 * flood) * (buoyancyAccelY + planingLiftY);

      // Hydrodynamic hull drag: noticeable hump resistance (~10-16 m/s), drops cleanly when planing >22 m/s!
      const humpDrag = Math.exp(-Math.pow((horizSpeed - 13) / 7.5, 2)) * 0.85;
      const baseWaterDragCoeff = lerp(0.055, 0.016, planingFactor);
      const waterDragAccel = (horizSpeed * baseWaterDragCoeff + humpDrag * (1 - planingFactor * 0.72)) * (1 + .3 * flood);
      if (horizSpeed > 0.2) {
        this.forceWorld.x -= (this.velocity.x / horizSpeed) * mass * waterDragAccel;
        this.forceWorld.z -= (this.velocity.z / horizSpeed) * mass * waterDragAccel;
      }

      // Strong lateral V-chine keel resistance prevents sideways skidding on waves
      const vBodyWater = this.tmpVec1.copy(this.velocity).applyQuaternion(this.invQuat);
      const keelLateralForce = this.tmpVec2.set(-vBodyWater.x * mass * 2.8, 0, 0).applyQuaternion(this.quaternion);
      this.forceWorld.add(keelLateralForce);

      // Wave-normal alignment torque (levels wings with ocean swell, gentle nose-up trim on the step)
      this.getUpVector(this.bodyUp);
      this.getForwardVector(this.bodyFwd);
      // Desired hull up tilts slightly aft (~5 deg nose up) so the flying boat sits proudly on the step
      const desiredUp = this.tmpVec1
        .copy(waveNormal)
        .addScaledVector(this.bodyFwd, -(0.07 + planingFactor * 0.05))
        .normalize();
      const alignAxisWorld = this.tmpVec2.copy(this.bodyUp).cross(desiredUp);
      const alignAxisBody = alignAxisWorld.applyQuaternion(this.invQuat);

      // Strong roll leveling on water; relax pitch leveling while planing so pilot rotates cleanly into liftoff!
      const pitchAlignGain = lerp(7.5, 3.2, planingFactor);
      this.angAccelBody.x += alignAxisBody.x * pitchAlignGain - this.angularVelocity.x * 3.6;
      this.angAccelBody.z += alignAxisBody.z * 14.0 - this.angularVelocity.z * 5.2;

      // Water-rudder steering (responsive taxiing at low speeds on water)
      const waterSteer = -input.yaw * (1.85 + clamp(horizSpeed * 0.08, 0, 1.4)) - this.angularVelocity.y * 2.6;
      this.angAccelBody.y += waterSteer;
    }

    if (!this.grounded && this.rotationHold > 0) {
      const noseAngle = Math.asin(clamp(this.getForwardVector(this.bodyFwd).y, -1, 1));
      const demand = (input.pitch * 0.225 - noseAngle) * 6 - this.angularVelocity.x * 4;
      this.angAccelBody.x = lerp(this.angAccelBody.x, demand, rotation);
    }
    if (this.grounded && this.landModel) {
      // Tyre contact supports weight until the wing takes over. The axle
      // resists cross-track slip and progressively loses steering at speed.
      const nose = this.getForwardVector(this.bodyFwd);
      const pitch = Math.asin(clamp(nose.y, -1, 1));
      const bank = Math.atan2(-this.getRightVector(this.bodyRight).y, this.getUpVector(this.bodyUp).y);
      const rotationSpeed = this.landModel === 'mitchell' ? 46 : this.landModel === 'mustang' ? 44 : this.landModel === 'corsair' ? 42 : this.landModel === 'zero' ? 34 : this.landModel === 'spitfire' ? 38 : this.landModel === 'cessna' ? 27 : 32;
      const authority = smoothstep(rotationSpeed * 0.6, rotationSpeed, airspeed);
      const targetPitch = Math.max(0, input.pitch) * authority * 0.175;
      const steer = this.landModel === 'mitchell' ? .42 : this.landModel === 'mustang' ? 0.51 : this.landModel === 'cessna' ? 0.68 : this.landModel === 'corsair' ? 0.48 : this.landModel === 'zero' ? 0.59 : this.landModel === 'spitfire' ? 0.54 : 0.38;
      const turn = -input.yaw * steer * clamp(horizSpeed / 4, 0, 1) / (1 + horizSpeed ** 2 / 260);
      this.angAccelBody.set(
        (targetPitch - pitch) * 25 - this.angularVelocity.x * 9,
        (turn - this.angularVelocity.y) * 8,
        bank * 35 - this.angularVelocity.z * 10
      );
      this.forceWorld.y = Math.max(0, this.forceWorld.y);
    }

    // 12. Integrate Linear Acceleration & Velocity
    this.accelWorld.copy(this.forceWorld).divideScalar(mass);

    // Compute felt G-force along body +Y (non-gravitational specific force / g)
    // Specific force = accelWorld - (0, -g, 0) = accelWorld + (0, g, 0)
    this.accelBody
      .set(this.accelWorld.x, this.accelWorld.y + gravity, this.accelWorld.z)
      .applyQuaternion(this.invQuat);
    const instantG = clamp(this.accelBody.y / gravity, -4.5, 8.5);
    this.smoothedGForce = lerp(this.smoothedGForce, instantG, Math.min(1, dt * 9.0));

    this.velocity.addScaledVector(this.accelWorld, dt);
    if (this.grounded) {
      const lateral = this.bodyRight.setY(0).normalize();
      const slip = lateral.dot(this.velocity);
      this.velocity.addScaledVector(lateral, -clamp(slip, -7 * dt, 7 * dt));
      const speed = Math.hypot(this.velocity.x, this.velocity.z);
      const resistance = (this.onRunway ? 0.18 : 0.66) + (this.wheelBrake ? 5.8 : 0);
      const retained = Math.max(0, 1 - resistance * dt / Math.max(1e-6, speed));
      this.velocity.x *= retained;
      this.velocity.z *= retained;
    }

    // Terminal dive speed safety cap (authentic Catalina Vne ~112 m/s / ~218 kt)
    const maxDiveSpeed = Math.max(stats.maxSpeed * 1.45, 110);
    const speedNow = this.velocity.length();
    if (speedNow > maxDiveSpeed) {
      this.velocity.multiplyScalar(maxDiveSpeed / speedNow);
    }

    this.position.addScaledVector(this.velocity, dt);

    // Hard hull bottom safety clamp so waves never swallow the fuselage
    const minHullY = waveHeight + 0.65;
    if (pavement && this.position.y <= wheelLine) {
      const up = this.getUpVector(this.bodyUp);
      const nose = this.getForwardVector(this.bodyFwd);
      const slip = Math.abs(this.velocity.dot(this.getRightVector(this.bodyRight)));
      const sinkLimit = this.landModel === 'catalina' ? 4.5 : 5.5;
      if (this.gearExtension < 1 || this.position.y < wheelLine - 0.8 || this.velocity.y < -sinkLimit || up.y < 0.94 ||
          nose.y < -0.14 || slip > 8 || (!this.onRunway && horizSpeed > 18)) {
        terrainDamage = 100;
      }
      this.grounded = true;
      this.position.y = wheelLine;
      this.velocity.y = 0;
    } else if (!pavement && this.position.y < minHullY) {
      this.position.y = minHullY;
      if (this.velocity.y < 0) this.velocity.y *= -0.15;
    }

    // 13. Integrate Angular Velocity & Quaternion Orientation (Exact Exponential Map — ZERO Gimbal Lock!)
    this.angularVelocity.addScaledVector(this.angAccelBody, dt);
    // Clamp extreme tumble rates
    this.angularVelocity.x = clamp(this.angularVelocity.x, -3.2, 3.2);
    this.angularVelocity.y = clamp(this.angularVelocity.y, -2.5, 2.5);
    this.angularVelocity.z = clamp(this.angularVelocity.z, -4.2, 4.2);

    const omegaMag = this.angularVelocity.length();
    if (omegaMag > 1e-6) {
      const axis = this.tmpVec1.copy(this.angularVelocity).divideScalar(omegaMag);
      this.deltaQuat.setFromAxisAngle(axis, omegaMag * dt);
      this.quaternion.multiply(this.deltaQuat).normalize();
    }

    // 14. Island Terrain Clearance & Collision Handling
    if (!this.landModel && islandHeight > 0 && this.position.y < islandHeight + 7.0) {
      const impactPenetration = islandHeight + 7.0 - this.position.y;
      this.position.y = islandHeight + 7.0;
      if (this.velocity.y < 8) {
        this.velocity.y = Math.max(8, -this.velocity.y * 0.35 + 6);
      }
      // Pitch nose up gently away from slope
      this.angularVelocity.x = Math.max(this.angularVelocity.x, 0.55);
      terrainDamage = dt * 18 + Math.min(12, impactPenetration * 1.8);
    }

    // 15. Pacific map turnback. Vertical motion is never clipped.
    const sectorCenterZ = -250;
    const dxCenter = this.position.x;
    const dzCenter = this.position.z - sectorCenterZ;
    const distFromCenter = Math.hypot(dxCenter, dzCenter);
    if (!this.landModel && distFromCenter > 12000) {
      const pullStrength = clamp((distFromCenter - 12000) / 1500, 0, 1);
      // Turn the velocity vector with the hull. Opposing forward speed
      // with an inward force formerly stalled a climbing PBY at the edge.
      const desiredHeading = Math.atan2(dxCenter, dzCenter);
      const curHeading = this.getHeadingRad();
      const yawDiff = Math.atan2(Math.sin(desiredHeading - curHeading), Math.cos(desiredHeading - curHeading));
      this.deltaQuat.setFromAxisAngle(this.tmpVec1.set(0, 1, 0), clamp(yawDiff,-.22,.22)*pullStrength*dt);
      this.velocity.applyQuaternion(this.deltaQuat);
      this.quaternion.premultiply(this.deltaQuat).normalize();
    }

    // 16. Update Live Telemetry Snapshot
    this.updateTelemetry(
      airspeed,
      alpha,
      beta,
      isStalling,
      stallMargin,
      isOnWater,
      isPlaning,
      waveHeight
    );

    return { terrainDamage, splashDamage };
  }

  private updateTelemetry(
    airspeedMs: number,
    alphaRad: number,
    betaRad: number,
    isStalling: boolean,
    stallMargin: number,
    isOnWater: boolean,
    isPlaning: boolean,
    waveHeight: number
  ): void {
    const fwd = this.getForwardVector(this.bodyFwd);
    const right = this.getRightVector(this.bodyRight);
    const up = this.getUpVector(this.bodyUp);

    const headingRad = this.getHeadingRad();
    const headingDeg = (((-headingRad * 180) / Math.PI) % 360 + 360) % 360;
    const pitchDeg = THREE.MathUtils.radToDeg(Math.asin(clamp(fwd.y, -1, 1)));
    const bankDeg = THREE.MathUtils.radToDeg(Math.atan2(-right.y, up.y));
    const isInverted = up.y < -0.15;

    this.telemetry = {
      airspeedMs,
      airspeedKnots: airspeedMs * 1.94384,
      verticalSpeedMs: this.velocity.y,
      altitudeMeters: Math.max(0, this.position.y - (this.landModel && this.groundHeight !== null
        ? this.groundHeight + this.wheelHeight : waveHeight + 2.15)),
      aoaDeg: THREE.MathUtils.radToDeg(alphaRad),
      sideslipDeg: THREE.MathUtils.radToDeg(betaRad),
      gForce: this.smoothedGForce,
      bankDeg,
      pitchDeg,
      headingDeg,
      flaps: this.flaps,
      trimPitch: this.trimPitch,
      isStalling,
      stallMargin,
      isOnWater,
      isPlaning,
      isInverted,
      aileronDeflection: this.aileronDeflection,
      elevatorDeflection: this.elevatorDeflection,
      rudderDeflection: this.rudderDeflection,
    };
  }
}
