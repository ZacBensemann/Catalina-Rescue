export type CrewRole = 'pilot' | 'gunner' | 'ops';

export type SeatControlType = 'ai' | 'keyboard' | 'gamepad';

export interface SeatConfig {
  role: CrewRole;
  control: SeatControlType;
  gamepadIndex: number; // -1 if not gamepad
  label: string;
}

export type AirframeVariant = 'rescue' | 'gunship' | 'scout';
export type TurretVariant = 'fifty_cal' | 'autocannon' | 'flak';
export type EngineVariant = 'standard' | 'supercharged';
export type OpsGearVariant = 'fast_winch' | 'rapid_defuser' | 'reinforced_hull';

export interface LoadoutConfig {
  airframe: AirframeVariant;
  turret: TurretVariant;
  engines: EngineVariant;
  opsGear: OpsGearVariant;
}

export type Difficulty = 'cadet' | 'veteran' | 'ace';

export interface MissionConfig {
  seats: Record<CrewRole, SeatConfig>;
  loadout: LoadoutConfig;
  enemyFighters: number;
  enemyGunboats: number;
  rescueCount: number;
  mineCount: number;
  difficulty: Difficulty;
}

export interface AircraftStats {
  maxSpeed: number;
  cruiseSpeed: number;
  turnRate: number;
  pitchRate: number;
  maxHull: number;
  winchSpeed: number;
  defuseSpeed: number;
  fireRate: number;
  bulletDamage: number;
  bulletSpeed: number;
  splashRadius: number;
}

export interface PilotInput {
  pitch: number;    // -1..1 (positive = nose up)
  roll: number;     // -1..1 (positive = bank right)
  yaw: number;      // -1..1 (positive = yaw right)
  throttle: number; // 0..1
  throttleDelta: number; // -1..1 for keyboard/relative adjustment
  useAbsoluteThrottle: boolean;
}

export interface GunnerInput {
  aimX: number;     // -1..1 screen/turret horizontal
  aimY: number;     // -1..1 screen/turret vertical
  fire: boolean;
  altFire: boolean;
}

export interface OpsInput {
  interact: boolean; // winch / defuse hold
  repair: boolean;   // trigger hull/engine patch
  flare: boolean;    // drop decoy/smoke buoy
}

export interface ConnectedGamepadInfo {
  index: number;
  id: string;
  shortName: string;
  axes: number[];
  buttonsPressed: number;
  isFlightYoke: boolean;
}

export type ObjectiveType = 'rescue' | 'mine' | 'extract';

export interface ObjectiveMarker {
  id: string;
  type: ObjectiveType;
  label: string;
  x: number;
  y: number;
  z: number;
  progress: number; // 0..1
  completed: boolean;
  distance: number;
  screenX: number;
  screenY: number;
  inFront: boolean;
}

export interface EnemyHudTarget {
  id: string;
  kind: 'fighter' | 'gunboat';
  x: number;
  y: number;
  z: number;
  hpRatio: number;
  distance: number;
  screenX: number;
  screenY: number;
  leadScreenX: number;
  leadScreenY: number;
  inFront: boolean;
}

export interface IslandInfo {
  x: number;
  z: number;
  radius: number;
  peakHeight: number;
}

export type CameraMode = 'chase' | 'fpv';

export interface HudSnapshot {
  fps: number;
  speedKnots: number;
  altitudeMeters: number;
  headingDeg: number;
  throttlePct: number;
  hullRatio: number;
  engineHeat: number;
  isOnWater: boolean;
  isStalling: boolean;
  invertPitch: boolean;
  cameraMode: CameraMode;
  activeKeyboardRole: CrewRole;
  seats: Record<CrewRole, SeatConfig>;
  opsStatusText: string;
  opsActionProgress: number; // 0..1
  opsActionLabel: string;
  repairCooldown: number;
  rescued: number;
  totalRescues: number;
  defused: number;
  totalMines: number;
  enemiesDestroyed: number;
  totalEnemies: number;
  extractionReady: boolean;
  missionState: 'playing' | 'victory' | 'defeat';
  missionTime: number;
  score: number;
  objectives: ObjectiveMarker[];
  enemies: EnemyHudTarget[];
  shipX: number;
  shipZ: number;
  shipHeadingRad: number;
  reticleX: number; // 0..1 normalized screen
  reticleY: number; // 0..1 normalized screen
  muted: boolean;
}

export function computeAircraftStats(loadout: LoadoutConfig): AircraftStats {
  let maxSpeed = 68;
  let cruiseSpeed = 42;
  let turnRate = 1.15;
  let pitchRate = 1.05;
  let maxHull = 140;
  let winchSpeed = 0.24;
  let defuseSpeed = 0.22;
  let fireRate = 10;
  let bulletDamage = 14;
  let bulletSpeed = 240;
  let splashRadius = 0;

  if (loadout.airframe === 'gunship') {
    maxHull += 50;
    turnRate *= 0.88;
    maxSpeed -= 5;
  } else if (loadout.airframe === 'scout') {
    maxSpeed += 12;
    turnRate *= 1.2;
    pitchRate *= 1.18;
    maxHull -= 25;
  } else {
    // rescue
    winchSpeed *= 1.2;
    maxHull += 15;
  }

  if (loadout.turret === 'autocannon') {
    fireRate = 5.5;
    bulletDamage = 28;
    bulletSpeed = 270;
  } else if (loadout.turret === 'flak') {
    fireRate = 2.8;
    bulletDamage = 38;
    bulletSpeed = 210;
    splashRadius = 18;
  }

  if (loadout.engines === 'supercharged') {
    maxSpeed += 10;
    cruiseSpeed += 6;
  }

  if (loadout.opsGear === 'fast_winch') {
    winchSpeed *= 1.45;
  } else if (loadout.opsGear === 'rapid_defuser') {
    defuseSpeed *= 1.5;
  } else if (loadout.opsGear === 'reinforced_hull') {
    maxHull += 45;
  }

  return {
    maxSpeed,
    cruiseSpeed,
    turnRate,
    pitchRate,
    maxHull,
    winchSpeed,
    defuseSpeed,
    fireRate,
    bulletDamage,
    bulletSpeed,
    splashRadius,
  };
}
