export type CrewRole = 'pilot' | 'gunner' | 'ops';

export type SeatControlType = 'ai' | 'keyboard' | 'gamepad';

export interface SeatConfig {
  role: CrewRole;
  control: SeatControlType;
  gamepadIndex: number;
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
export type WeatherPreset = 'golden_clear' | 'tropical_squall' | 'dynamic';

// One entry per mirrored pair, in firing order. Coordinates are local metres.
export const fighters = {
  spitfire: { label:'Spitfire', tip:'Balanced handling. Keep the target between your wing guns.', ports:[[2.34,-.04,-2.04]] },
  corsair: { label:'F4U Corsair', tip:'Fast and heavy. Make a diving pass, then climb away.', ports:[[2.72,-.42,-1.6],[2.97,-.42,-1.6],[3.22,-.42,-1.6]] },
  mitchell: { label:'B-25 Mitchell', tip:'Twin-engine bomber. Bring a dorsal gunner and an Ops bombardier for Free Flight.', ports:[[.5,0,-8.35]] },
  mustang: { label:'P-51 Mustang', tip:'High-speed escort. Keep your speed through wide turns and climb after each pass.', ports:[[2.36,-.03,-1.57],[2.61,-.01,-1.53],[2.86,.01,-1.49]] },
  zero: { label:'A6M Zero', tip:'Tight turns at low speed. Roll response drops in a fast dive.', ports:[[.19,.75,-3.26],[2.48,-.035,-1.68]] },
} as const;
export type Fighter = keyof typeof fighters;
export function isFighter(model:unknown):model is Fighter {
  return typeof model==='string' && Object.prototype.hasOwnProperty.call(fighters,model);
}

export type NatureMode='cargo'|'precision'|'fire'|'hurricane'|'search'|'emergency'|'canyon'|'tag';

export interface MissionConfig {
  skydive?:boolean;
  jumpExit?:boolean;
  ghost?:boolean;
  qualification?:boolean;
  glideAssist?:boolean;
  nature?:NatureMode;
  natureSeed?:number;
  dispatchToken?:string;
  cloudBase?:number;
  volcano?:{seed:number, incident?:'Random'|import('./game/EvacMission').EvacCondition};
  navalLow?:boolean;
  tasmanArena?:boolean;
  tasmanBailout?:boolean;
  tasmanDrill?:boolean;
  alpineRescue?:{route:number,practice:boolean};
  fjord?:{route:number};
  tasmanAirRescue?:boolean;
  tasmanCover?:boolean;
  tasmanPilot?:import('./game/TasmanContact').RescueOrder;
  hullDrill?:boolean;
  carrierStart?:boolean;
  breakwater?:boolean;
  coastalStrike?:boolean;
  blackout?:boolean;
  pacificMap?:import('./world/PacificMaps').PacificMap;
  arena?:import('./game/Arena').ArenaState;
  localArena?:import('./game/LocalArena').LocalArenaOptions;
  duel?:boolean;
  series?:boolean;
  escorts?: number;
  allySkill?: Difficulty;
  conditions?: Conditions;
  airSpawn?: 'abel'|'mapua'|'bay'|'peaks'|'hawea'|'falls';
  milford?:boolean;
  wanaka?:boolean;
  queenstown?:boolean;
  region?: 'tasman'|'pacific';
  model?: 'cessna'|Fighter|'catalina';
  start?: 'cold'|'runway'|'air';
  rescueRun?: boolean;
  sortie?: 'dogfight' | 'free' | 'circuit';
  seats: Record<CrewRole, SeatConfig>;
  loadout: LoadoutConfig;
  enemyFighters: number;
  enemyGunboats: number;
  rescueCount: number;
  mineCount: number;
  difficulty: Difficulty;
  weather: WeatherPreset;
  invertPitch: boolean;
}

// Unopposed rescues, racing and civilian field flights use observation cameras.
export function gunsEnabled(mission:MissionConfig){
  if(mission.qualification || mission.nature || mission.volcano || mission.region==='tasman' || mission.sortie==='circuit')return false;
  return mission.sortie==='free' || mission.sortie==='dogfight' ||
    mission.enemyFighters>0 || mission.enemyGunboats>0;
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
  maxThrust: number;
  wingArea: number;
  massKg: number;
}

export interface PilotInput {
  pitch: number;         // -1..1 (positive = nose up / pull back)
  roll: number;          // -1..1 (positive = bank right)
  yaw: number;           // -1..1 (positive = rudder right)
  throttle: number;      // 0..1
  throttleDelta: number; // -1..1 for relative adjustment
  useAbsoluteThrottle: boolean;
  flaps: number;         // 0 (clean), 0.5 (takeoff), 1.0 (landing)
  trimPitch: number;     // -0.25..0.25 elevator trim
}

export interface GunnerInput {
  aimX: number; // -1..1
  aimY: number; // -1..1
  fire: boolean;
  altFire: boolean;
}

export interface OpsInput {
  interact: boolean;
  repair: boolean;
  flare: boolean;
}

export interface ConnectedGamepadInfo {
  index: number;
  id: string;
  shortName: string;
  axes: number[];
  buttonsPressed: number;
  isFlightYoke: boolean;
  standard?: boolean;
  driverId?: string;
  deviceRole?: 'yoke' | 'stick' | 'throttle' | 'pedals' | 'gamepad';
  telemetryText?: string;
  controlsHint?: string;
}

export type ObjectiveType = 'rescue' | 'mine' | 'extract';

export interface ObjectiveMarker {
  id: string;
  type: ObjectiveType;
  label: string;
  x: number;
  y: number;
  z: number;
  progress: number;
  completed: boolean;
  distance: number;
  bearingDeg: number;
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
  summit?: {x:number,z:number,metres:number};
}

export interface WeatherState {
  preset: WeatherPreset;
  windX: number;        // m/s
  windZ: number;        // m/s
  windSpeedKnots: number;
  windFromDeg: number;
  gustStrength: number; // 0..1
  turbulence: number;   // 0..1
  cloudCover: number;   // 0.35..0.85
  rainIntensity: number; // 0..1
  seaState: number;     // 0.7..1.8 wave height multiplier
  sunElevation: number; // radians
  visibilityFog: number;
}

export interface FlightTelemetry {
  airspeedMs: number;
  airspeedKnots: number;
  verticalSpeedMs: number;
  altitudeMeters: number;
  aoaDeg: number;
  sideslipDeg: number;
  gForce: number;
  bankDeg: number;
  pitchDeg: number;
  headingDeg: number;
  flaps: number;
  trimPitch: number;
  isStalling: boolean;
  stallMargin: number; // 0 = stalled, 1 = plenty of margin
  isOnWater: boolean;
  isPlaning: boolean;
  isInverted: boolean;
  aileronDeflection: number;  // -1..1
  elevatorDeflection: number; // -1..1
  rudderDeflection: number;   // -1..1
}

export interface CockpitRadarBlip {
  nx: number; // -1..1 ship-relative radar X
  nz: number; // -1..1 ship-relative radar Z
  kind: 'rescue' | 'mine' | 'enemy' | 'extract' | 'island';
  radius?: number;
}

export type CameraMode = 'locked' | 'chase' | 'fpv' | 'blister_gunner' | 'winch_cam';

export interface HudSnapshot {
  crewSignals?: import('./ui/CrewSignals').CrewSignalsFrame;
  director?:{act:number,title:string,hint:string,notice:string,cover:boolean};
  debrief?:import('./coop/MissionDirector').Debrief;
  jumpResult?:{safe:boolean,distance:number,score:number};
  nature?:NatureMode;
  trial?:import('./game/CircuitTrial').TrialHud;
  deckFlight?:import('./game/DeckQualification').DeckHud;
  dispatchResult?:import('./game/DispatchChain').DispatchState;
  rangeChart?:HTMLCanvasElement;
  canyonRace?:import('./game/CanyonRound').RaceFrame & {local:string};
  canyonRoute?:ReadonlyArray<import('./game/NatureRoutes').Passage>;
  natureFlight?:import('./game/NatureMission').NatureHud | import('./game/FormationChallenge').FormationChallenge['hud'];
  wildfire?:import('./game/FireMission').FireHud;
  icing?:number;
  volcano?:import('./game/EvacMission').EvacHud;
  peekBehind?:boolean;
  carrier?:{x:number,z:number};
  teamCarriers?:ReturnType<typeof import('./game/CarrierLaunch').teamCarrierSites>;
  launchHint?:string;
  careerChange?:import('./game/Career').CareerChange;
  pacificMap?:import('./world/PacificMaps').PacificMap;
  armed:boolean;
  inspection?:boolean;
  gunHits?:number;
  stallRatio?:number;
  limitingPitch?:boolean;
  fixedGuns?:boolean;
  breakwater?:import('./game/Breakwater').Breakwater['state'] & {
    order:string;
    pursuers:number;
    fuel?:{x:number,z:number,distance:number,screenX:number,screenY:number,visible:boolean};
    radar:{x:number,z:number,distance:number,screenX:number,screenY:number,visible:boolean};
    target?:{x:number,z:number,bearing:number,distance:number};
  };
  mitchell?:boolean;
  standings?:{rejoin?:number,rows:import('./game/FlightScores').FlightScore[],pilot:string|null,lead:boolean};
  duel?:{damage?:string,series?:{kills:number,own:number,other:number,round:number,seconds:number,complete:boolean},hits:number,opponent:string,hull:number,lead:boolean,result?:'draw'|'cancelled'|'forfeit'};
  arena?:import('./game/Arena').Arena['hud'];
  /** Clock relative to the pilot's nose. Positive altitude means above the pilot, in metres. */
  rearThreat?:{id:string,slot:number,clock:number,altitude:number,distance:number};
  allies?: {x:number,z:number,integrity:number,slot?:number,friendly?:boolean,
    pilotId?:string,pilotName?:string,y?:number,lead?:boolean}[];
  torpedo?:import('./game/TorpedoLead').TorpedoCue;
  torpedoSelected?:boolean;
  ordnanceKey?:string;
  dropKey?:string;
  ordnanceNote?:string;
  ordnanceCooldown?:number;
  bombs?:{ordnance?:'bomb'|'torpedo';flightId?:number;x:number;y:number;inFront:boolean;reload:number;boats:number;leads?:import('./ui/NavalLead').NavalCue[]};
  flightGear?:string;
  queenstown?:boolean;
  wanaka?:boolean;
  milford?:boolean;
  airfield?: {milford?:boolean;wanaka?:boolean;queenstown?:boolean;asl?:number;gear?:string; destination:number; model:string; running:boolean; grounded:boolean; brake:boolean; hint:string; clock:string};
  gate?: ReturnType<import('./game/LagoonCircuit').LagoonCircuit['guidance']>;
  impactReason?: string;
  approachAssist: boolean;
  trimPitch: number;
  rescueRun?: boolean;
  sortie?: 'dogfight' | 'free' | 'circuit';
  fps: number;
  speedKnots: number;
  groundSpeedMs?:number;
  altitudeMeters: number;
  verticalSpeedMs: number;
  headingDeg: number;
  throttlePct: number;
  flaps: number;
  aoaDeg: number;
  gForce: number;
  hullRatio: number;
  engineHeat: number;
  formationEngineHint?:string;
  engineControls?:import('./game/EngineControls').EngineControls;
  isOnWater: boolean;
  isPlaning: boolean;
  isStalling: boolean;
  isInverted: boolean;
  invertPitch: boolean;
  weather: WeatherState;
  cameraMode: CameraMode;
  pilotModel?: MissionConfig['model'];
  /** Local aircraft coordinates to clip space, reused for this frame's HUD only. */
  pilotView?: import('three').Matrix4;
  activeKeyboardRole: CrewRole;
  seats: Record<CrewRole, SeatConfig>;
  opsStatusText: string;
  opsActionProgress: number;
  opsActionLabel: string;
  repairCooldown: number;
  tasmanBail?:{altitude:number,ready:boolean,descending:boolean};
  fjord?:import('./game/FjordPursuit').FjordView & {
    screen:{x:number,y:number,inFront:boolean};
    pilotId:string;
    pilotAsl:number;
    targetName?:string;
    contacts?:{x:number,y:number,distance:number}[];
  };
  alpineRescue?:import('./game/AlpineRescue').AlpineRescueView & {
    screen:{x:number,y:number,inFront:boolean};
    scoutName?:string;
    pickupName?:string;
  };
  tasmanRescue?:import('./game/TasmanRescue').TasmanRescueStatus;
  crewFlood?:import('./game/CrewFlood').CrewFloodStatus;
  hullDrill?:boolean;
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
  reticleX: number;
  gunFiring?: boolean;
  gunBlocked?: boolean;
  touchWaist?: boolean;
  reticleY: number;
  muted: boolean;
}

export function computeAircraftStats(loadout: LoadoutConfig): AircraftStats {
  let maxSpeed = 76;
  let cruiseSpeed = 48;
  let turnRate = 1.25;
  let pitchRate = 1.15;
  let maxHull = 145;
  let winchSpeed = 0.25;
  let defuseSpeed = 0.23;
  let fireRate = 10;
  let bulletDamage = 14;
  let bulletSpeed = 250;
  let splashRadius = 0;
  let maxThrust = 34000; // Newtons (twin Pratt & Whitney R-1830 Twin Wasps scaled for fun+realism)
  let wingArea = 130;    // m^2 (real PBY Catalina wing area = 130 m^2!)
  let massKg = 11800;    // kg (loaded Catalina mass)

  if (loadout.airframe === 'gunship') {
    maxHull += 55;
    turnRate *= 0.88;
    maxSpeed -= 5;
    massKg += 1400;
  } else if (loadout.airframe === 'scout') {
    maxSpeed += 14;
    turnRate *= 1.24;
    pitchRate *= 1.22;
    maxHull -= 25;
    massKg -= 1300;
    maxThrust += 3500;
  } else {
    winchSpeed *= 1.22;
    maxHull += 15;
  }

  if (loadout.turret === 'autocannon') {
    fireRate = 5.5;
    bulletDamage = 28;
    bulletSpeed = 280;
  } else if (loadout.turret === 'flak') {
    fireRate = 2.8;
    bulletDamage = 40;
    bulletSpeed = 215;
    splashRadius = 20;
  }

  if (loadout.engines === 'supercharged') {
    maxSpeed += 11;
    cruiseSpeed += 7;
    maxThrust += 7500;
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
    maxThrust,
    wingArea,
    massKg,
  };
}

export interface Conditions {
  hour: number;
  timeRate: number;
  windSpeed: number;
  windFrom: number;
  weather: WeatherPreset;
}
