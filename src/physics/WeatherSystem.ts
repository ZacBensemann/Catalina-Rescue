import * as THREE from 'three';
import type { Conditions, IslandInfo, WeatherPreset, WeatherState } from '../types';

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
 * Dynamic Pacific Weather System.
 * Simulates prevailing Pacific trade winds, multi-harmonic gusts, shifting crosswinds,
 * cloud cover, tropical squall rain cycles, sea-state swell scaling, and localized
 * orographic ridge-lift / thermal updrafts around volcanic islands.
 */
export class WeatherSystem {
  private preset: WeatherPreset;
  private state: WeatherState;

  // Smoothed internal envelopes so preset transitions and dynamic squalls never snap
  private currentCloudCover: number;
  private currentRain: number;
  private currentSeaState: number;
  private currentSunElev: number;
  private currentFog: number;
  private currentTurbulence: number;
  private currentWindX: number;
  private currentWindZ: number;

  // Prevailing Pacific trade wind direction (blowing roughly WSW, from ENE ~068 deg)
  private baseWindDirRad = THREE.MathUtils.degToRad(248);

  private conditions?: Conditions;
  private readonly frontOffset = Math.random()*Math.PI*2;
  public hour = 16.7;
  public get night(): boolean {
    return this.hour < 6 || this.hour >= 18;
  }

  constructor(preset: WeatherPreset = 'golden_clear', conditions?: Conditions) {
    if (conditions) preset = conditions.weather;
    this.preset = preset;

    const isSquall = preset === 'tropical_squall';
    this.currentCloudCover = isSquall ? 0.82 : 0.45;
    this.currentRain = isSquall ? 0.75 : 0.0;
    this.currentSeaState = isSquall ? 1.58 : 0.88;
    this.currentSunElev = isSquall ? 0.24 : 0.34;
    this.currentFog = isSquall ? 0.00058 : 0.00026;
    this.currentTurbulence = isSquall ? 0.62 : 0.12;

    const initSpeed = isSquall ? 12.2 : 5.4;
    this.currentWindX = Math.sin(this.baseWindDirRad) * initSpeed;
    this.currentWindZ = -Math.cos(this.baseWindDirRad) * initSpeed;

    this.state = this.buildState(isSquall ? 0.65 : 0.16);
    if (conditions) this.setConditions(conditions);
  }

  public setConditions(conditions: Conditions): void {
    this.conditions = { ...conditions };
    this.hour = ((conditions.hour % 24) + 24) % 24;
    this.preset = conditions.weather;
    this.baseWindDirRad = THREE.MathUtils.degToRad(conditions.windFrom + 180);
    const speed = Math.max(0,conditions.windSpeed) / 1.94384;
    this.currentWindX = Math.sin(this.baseWindDirRad) * speed;
    this.currentWindZ = -Math.cos(this.baseWindDirRad) * speed;
    this.currentSunElev = Math.asin(0.91 * Math.cos((this.hour - 12)*Math.PI/12));
    this.state = this.buildState(this.state.gustStrength);
  }

  // Relay measured weather so a joining pilot gets the same front immediately,
  // including its current transition, without replaying the host's entire flight.
  public formationSample(time:number){
    const w=this.state;
    return [time,this.hour,!!this.conditions,this.conditions?.windSpeed===0,this.preset,
      w.windX,w.windZ,w.gustStrength,w.turbulence,w.cloudCover,w.rainIntensity,
      w.seaState,w.sunElevation,w.visibilityFog];
  }

  private sharedCalm=false;
  public sharedClock=false;
  public applyFormationSample(sample:unknown):number|null {
    if(!Array.isArray(sample)||sample.length!==14)return null;
    const [time,hour,clock,calm,preset,x,z,gust,turb,cloud,rain,sea,sun,fog]=sample;
    if(!Number.isFinite(time)||time<0||!Number.isFinite(hour)||hour<0||hour>=24
      ||typeof clock!=='boolean'||typeof calm!=='boolean'
      ||!['dynamic','golden_clear','tropical_squall'].includes(preset)
      ||!sample.slice(5).every(Number.isFinite)||Math.abs(x)>100||Math.abs(z)>100
      ||[gust,turb,cloud,rain].some(n=>n<0||n>1)||sea<0||sea>3||Math.abs(sun)>2||fog<0||fog>.01)return null;
    this.hour=hour;
    this.sharedClock=clock;
    this.sharedCalm=calm;
    this.preset=preset;
    this.currentWindX=x;
    this.currentWindZ=z;
    this.currentCloudCover=cloud;
    this.currentTurbulence=turb;
    this.currentRain=rain;
    this.currentSeaState=sea;
    this.currentSunElev=sun;
    this.currentFog=fog;
    this.state=this.buildState(gust);
    return time;
  }

  public getPreset(): WeatherPreset {
    return this.preset;
  }

  public setPreset(preset: WeatherPreset): void {
    this.preset = preset;
  }

  public getState(): WeatherState {
    return this.state;
  }

  /**
   * Advances Pacific weather conditions smoothly and returns the updated WeatherState.
   */
  public update(dt: number, time: number, position?: THREE.Vector3): WeatherState {
    const controls = this.conditions;
    if (controls) this.hour = (this.hour + Math.max(0,dt) * controls.timeRate / 3600 + 24) % 24;
    const safeDt = clamp(dt, 0.0001, 0.1);
    const blendRate = Math.min(1, safeDt * 0.45);

    // Determine storminess factor (0 = golden clear, 1 = tropical squall)
    let stormFactor = 0;
    if (this.preset === 'golden_clear') {
      stormFactor = 0.0;
    } else if (this.preset === 'tropical_squall') {
      stormFactor = 1.0;
    } else {
      // Smooth dynamic tropical weather cycle (~180s full period: golden -> building -> squall -> clearing)
      const cycle = 0.5 - 0.5 * Math.cos(time * 0.034 + Math.sin(time * 0.013) * 0.45);
      stormFactor = smoothstep(0.18, 0.86, cycle);
    }

    // Advect an irregular front across the map. Two waves create successive
    // showers with dry gaps, so changing course can avoid the band of rain.
    if (controls && this.preset !== 'golden_clear') {
      const x = position?.x ?? 0, z = position?.z ?? 0;
      const along = x*Math.sin(this.baseWindDirRad) - z*Math.cos(this.baseWindDirRad);
      const across = x*Math.cos(this.baseWindDirRad) + z*Math.sin(this.baseWindDirRad);
      const phase = this.frontOffset + time * (0.015 + controls.windSpeed*0.001) - along/2150;
      const bank = Math.cos(phase + 0.57*Math.sin(across/1550 + time*0.007));
      const streak = Math.sin(phase*2.33 + across/820);
      const front = smoothstep(-0.7,0.66,-bank + 0.31*streak);
      stormFactor = this.preset === 'dynamic' ? front : 0.74 + 0.26*front;
    }

    // Multi-sine gust envelope (smooth, organic Pacific trade wind pulses)
    const gustWave1 = Math.sin(time * 0.27) * 0.45;
    const gustWave2 = Math.sin(time * 0.63 + 1.3) * 0.32;
    const gustWave3 = Math.cos(time * 1.17 + 2.7) * 0.23;
    const rawGust = clamp(0.5 + 0.5 * (gustWave1 + gustWave2 + gustWave3), 0, 1);
    const gustStrength = clamp(lerp(0.12, 0.55, stormFactor) + rawGust * lerp(0.18, 0.42, stormFactor), 0, 1);

    // Slowly backing/veering wind direction with crosswind shifts during squalls
    const dirDrift =
      Math.sin(time * 0.042) * 0.24 +
      Math.sin(time * 0.115 + 0.9) * (0.09 + stormFactor * 0.16);
    const windDirRad = this.baseWindDirRad + dirDrift * (controls ? stormFactor : 1);

    // Base trade wind speed (m/s) + gust surge
    const baseSpeed = lerp(5.2, 11.8, stormFactor);
    const gustBonus = gustStrength * lerp(2.2, 6.4, stormFactor);
    const windSpeed = controls
      ? Math.max(0,controls.windSpeed) / 1.94384 * (1 + stormFactor * (0.1 + gustStrength*0.38))
      : baseSpeed + gustBonus;

    // In Three.js world space: +X = East, -Z = North
    const targetWindX = Math.sin(windDirRad) * windSpeed;
    const targetWindZ = -Math.cos(windDirRad) * windSpeed;

    // Target atmospheric parameters
    const cloudBreath = Math.sin(time * 0.055) * 0.025;
    const targetCloudCover = clamp(lerp(0.45, 0.82, stormFactor) + cloudBreath, 0.35, 0.85);

    // Rain only starts once cloud cover builds into squall threshold
    const rainBand = 0.84 + 0.16 * Math.sin(time * 0.31 + 0.7);
    const targetRain =
      this.preset === 'golden_clear'
        ? 0.0
        : clamp(smoothstep(0.28, 0.92, stormFactor) * 0.78 * rainBand, 0, 0.95);

    const seaPulse = Math.sin(time * 0.07) * 0.04;
    const targetSeaState = clamp(lerp(0.88, 1.62, stormFactor) + seaPulse, 0.85, 1.65);

    const targetSunElev = lerp(0.34, 0.23, stormFactor);
    const targetFog = lerp(0.00026, 0.00062, stormFactor);
    const targetTurbulence = clamp(
      lerp(0.1, 0.62, stormFactor) + gustStrength * lerp(0.08, 0.28, stormFactor),
      0.05,
      1.0
    );

    this.currentWindX = lerp(this.currentWindX, targetWindX, Math.min(1, safeDt * 1.4));
    this.currentWindZ = lerp(this.currentWindZ, targetWindZ, Math.min(1, safeDt * 1.4));
    this.currentCloudCover = lerp(this.currentCloudCover, targetCloudCover, blendRate);
    this.currentRain = lerp(this.currentRain, targetRain, blendRate * 1.25);
    this.currentSeaState = lerp(this.currentSeaState, targetSeaState, blendRate * 0.8);
    this.currentSunElev = controls
      ? Math.asin(0.91 * Math.cos((this.hour - 12)*Math.PI/12))
      : lerp(this.currentSunElev, targetSunElev, blendRate);
    this.currentFog = lerp(this.currentFog, targetFog, blendRate);
    this.currentTurbulence = lerp(this.currentTurbulence, targetTurbulence, Math.min(1, safeDt * 1.2));

    this.state = this.buildState(gustStrength);
    return this.state;
  }

  /**
   * Computes localized 3D wind vector (m/s) at `pos`, including:
   * - Altitude boundary-layer wind shear
   * - Orographic ridge-lift on windward volcanic island slopes & lee-side downdrafts/rotors
   * - Sun-warmed tropical island thermal updrafts
   * - Smooth 3D turbulent eddies scaled by current turbulence & squall intensity
   */
  public getWindAt(
    pos: THREE.Vector3,
    time: number,
    islands: IslandInfo[],
    out = new THREE.Vector3()
  ): THREE.Vector3 {
    if (this.sharedCalm || this.conditions?.windSpeed === 0) return out.set(0,0,0);
    // Altitude boundary-layer shear: slightly calmer right on wave surface, fuller aloft
    const altShear = 0.78 + 0.32 * smoothstep(2, 95, Math.max(0, pos.y));
    let wx = this.currentWindX * altShear;
    let wy = 0;
    let wz = this.currentWindZ * altShear;

    const horizSpeed = Math.hypot(wx, wz);
    const windDirX = horizSpeed > 0.01 ? wx / horizSpeed : 1;
    const windDirZ = horizSpeed > 0.01 ? wz / horizSpeed : 0;

    // Orographic ridge lift & thermal updrafts near volcanic islands
    const sunHeating = this.night ? 0 : clamp(1.15 - this.currentCloudCover * 1.25, 0.15, 0.85);
    for (let i = 0; i < islands.length; i++) {
      const isl = islands[i];
      const dx = pos.x - isl.x;
      const dz = pos.z - isl.z;
      const distSq = dx * dx + dz * dz;
      const influenceR = isl.radius * 1.85;
      if (distSq > influenceR * influenceR) continue;

      const maxAlt = isl.peakHeight * 2.1 + 45;
      if (pos.y > maxAlt) continue;

      const dist = Math.sqrt(distSq);
      const radialFalloff = 1 - smoothstep(isl.radius * 0.2, influenceR, dist);
      const altFalloff = 1 - smoothstep(isl.peakHeight * 0.35, maxAlt, pos.y);
      const slopeProximity = radialFalloff * altFalloff;

      if (slopeProximity > 0.001) {
        const nx = dist > 1 ? dx / dist : 0;
        const nz = dist > 1 ? dz / dist : 0;

        // Positive when craft is on the windward side of the volcanic slope
        const windward = -(nx * windDirX + nz * windDirZ);
        const slopeSteepness = clamp(isl.peakHeight / Math.max(80, isl.radius), 0.35, 1.25);

        if (windward > 0) {
          // Strong smooth orographic ridge-lift rising up the windward cliff
          wy += windward * horizSpeed * 0.36 * slopeSteepness * slopeProximity;
        } else {
          // Leeward sink + subtle rotor eddy behind the volcanic peak
          const leeFactor = -windward;
          const rotor = Math.sin(time * 2.1 + dist * 0.045 + i * 1.7);
          wy -= leeFactor * horizSpeed * 0.22 * slopeSteepness * slopeProximity;
          wy += rotor * leeFactor * 1.45 * slopeProximity;
          wx += rotor * nz * 1.8 * leeFactor * slopeProximity;
          wz -= rotor * nx * 1.8 * leeFactor * slopeProximity;
        }

        // Tropical sunlit thermal column rising over warm island jungles & craters
        const thermalPulse = 0.65 + 0.35 * Math.sin(time * 0.42 + i * 2.3);
        const innerCore = 1 - smoothstep(0, isl.radius * 1.15, dist);
        wy += sunHeating * thermalPulse * 2.4 * innerCore * altFalloff;
      }
    }

    // 3D turbulent eddies (smooth multi-frequency spatial + temporal curl-like flow)
    const turbAmp = this.currentTurbulence * (1.35 + this.state.gustStrength * 2.1);
    const sx = pos.x * 0.014;
    const sy = pos.y * 0.022;
    const sz = pos.z * 0.014;

    const eddyX =
      Math.sin(sz + time * 1.35) * Math.cos(sy * 1.4 - time * 0.82) +
      0.5 * Math.sin(sx * 2.1 - sz * 1.7 + time * 2.4);
    const eddyY =
      Math.sin(sx * 1.2 + sz * 0.9 + time * 1.65) * 0.8 +
      0.45 * Math.cos(sx * 2.3 - sy * 1.8 + time * 2.85);
    const eddyZ =
      Math.cos(sx - time * 1.22) * Math.sin(sy * 1.3 + time * 0.94) +
      0.5 * Math.cos(sz * 2.2 + sx * 1.5 - time * 2.15);

    wx += eddyX * turbAmp;
    wy += eddyY * turbAmp * 0.72;
    wz += eddyZ * turbAmp;

    return out.set(wx, wy, wz);
  }

  private buildState(gustStrength: number): WeatherState {
    const windSpeedMs = Math.hypot(this.currentWindX, this.currentWindZ);
    const windSpeedKnots = windSpeedMs * 1.94384;
    // Aviation convention: compass bearing the wind blows FROM (0 = North, 90 = East)
    const windFromRad = Math.atan2(-this.currentWindX, this.currentWindZ);
    const windFromDeg = (((windFromRad * 180) / Math.PI) % 360 + 360) % 360;

    return {
      preset: this.preset,
      windX: this.currentWindX,
      windZ: this.currentWindZ,
      windSpeedKnots,
      windFromDeg,
      gustStrength,
      turbulence: this.currentTurbulence,
      cloudCover: this.currentCloudCover,
      rainIntensity: this.currentRain,
      seaState: this.currentSeaState,
      sunElevation: this.currentSunElev,
      visibilityFog: this.currentFog,
    };
  }
}
