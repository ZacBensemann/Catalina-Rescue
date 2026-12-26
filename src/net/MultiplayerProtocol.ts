/**
 * MAYDAY: PACIFIC — Multiplayer wire protocol.
 *
 * Every message is a compact JSON object with a short `t` (type) discriminator.
 * Hot-path messages (inputs @30Hz, snapshots @20Hz, wingman poses @20Hz) are
 * "binary-lean": floats are quantized and structs are packed into positional
 * number arrays, so a full world snapshot is typically < 1 KB on the wire.
 *
 * The relay (`server/relay.mjs`) understands exactly these `t` values.
 */
import type { CrewRole, GunnerInput, OpsInput, PilotInput, AirframeVariant } from '../types';
import type { ArenaModelId, ArenaWeaponId } from '../../server/weapons.mjs';

export const PROTOCOL_VERSION = 1;
export const DEFAULT_RELAY_PORT = 5174;
export const MAX_ROOM_PLAYERS = 16;

/** Target send rates (Hz). */
export const INPUT_SEND_HZ = 30;
export const SNAPSHOT_SEND_HZ = 20;
export const WINGMAN_SEND_HZ = 20;

export type RoomMode = 'multi_crew' | 'wingman';
/** Seat a player occupies in a room. `none` = spectator / unseated. */
export type SeatRole = CrewRole | 'wingman' | 'none';
export const CREW_ROLES: readonly CrewRole[] = ['pilot', 'gunner', 'ops'];

// ---------------------------------------------------------------------------
// Unpacked (game-facing) state structs
// ---------------------------------------------------------------------------

export interface Vec3 { x: number; y: number; z: number; }
export interface Quat { x: number; y: number; z: number; w: number; }

/** Full rigid-body pose of an aircraft (host Catalina or a wingman ship). */
export interface ShipPose {
  pos: Vec3;
  quat: Quat;
  vel: Vec3;       // m/s world space (used for extrapolation)
  throttle: number; // 0..1
  hull: number;     // 0..1 hull ratio
  flaps: number;    // 0..1
  gear?: number;    // fighter wheel extension, absent on legacy poses
}

export interface TurretState {
  yaw: number;   // radians, ship-local
  pitch: number; // radians
  firing: boolean;
}

export type EnemyKind = 'fighter' | 'gunboat';
export interface EnemySnapshot {
  id: string;
  kind: EnemyKind;
  pos: Vec3;
  yaw: number;
  hpRatio: number; // 0..1
  vel?: Vec3;
  pitch?: number;
  bank?: number;
}

export interface ObjectiveSnapshot {
  id: string;
  progress: number; // 0..1
  completed: boolean;
}

export type MissionStateCode = 'playing' | 'victory' | 'defeat';
export interface MissionSnapshot {
  state: MissionStateCode;
  missionTime: number;
  score: number;
  rescued: number;
  defused: number;
  enemiesDestroyed: number;
}

/** Authoritative world state broadcast by the host at ~20Hz. */
export interface WorldSnapshot {
  tick: number;
  ship: ShipPose;
  turret: TurretState;
  enemies: EnemySnapshot[];
  objectives: ObjectiveSnapshot[];
  mission: MissionSnapshot;
  /** Free-form extension slot for integration (weather, fx, etc). Keep it small. */
  extra?: Record<string, unknown>;
}

/** Pose of a remote wingman aircraft (each wingman simulates its own ship). */
export interface WingmanState {
  livery?: string;
  onWater?: boolean; // evacuation flights only
  flightId?: number;
  id: string;            // relay player id (filled in on receive)
  name: string;
  airframe: AirframeVariant | 'escort';
  pose: ShipPose;
  turret: TurretState;
}

export interface RoomPlayer {
  wingKit?: string;
  arenaLoadout?: { model: ArenaModelId; weapon: ArenaWeaponId };
  mapVote?: string;
  scoreId?:string;
  ready: boolean;
  aircraftId?: string;
  id: string;
  name: string;
  seat: SeatRole;
  host: boolean;
}

// ---------------------------------------------------------------------------
// Wire messages (client -> relay)
// ---------------------------------------------------------------------------

interface RoomCapabilities { queenstown?:true; wanaka?:true; wanakaBattle?:true; milford?:true; fjord?:true; alpineFlight?:true; alpineRescue?:true; arenaCodec?:1|2; }
export interface HostRoomMsg extends RoomCapabilities { t: 'host'; v: number; name: string; mode: RoomMode; }
export type JoinRoomMsg = RoomCapabilities & {t:'join'; v:number; name:string} & (
  | {code:string; scoreTicket?:string; listing?:never}
  | {listing:string; code?:never; scoreTicket?:never}
);
export interface LeaveRoomMsg { t: 'leave'; }
export interface RoomLockMsg { t: 'lock'; locked: boolean; }
export interface RemovePlayerMsg { t:'remove'; playerId:string; lock:boolean; }
export interface CrewSeatClaimMsg { t: 'claim'; role: SeatRole; aircraftId?: string; }
export interface PingMsg { t: 'ping'; ts: number; }
export interface ListRoomsMsg { t: 'list'; }
export interface BrowseRoomsMsg { t:'browse'; }
export interface PublishRoomMsg { t:'publish'; listed:boolean; }

/** Packed pilot: [pitch, roll, yaw, throttle, throttleDelta, absThrottle(0|1), flaps, trimPitch] */
export type PackedPilot = number[];
/** Packed gunner: [aimX, aimY, bits(fire=1, altFire=2)] */
export type PackedGunner = number[];
/** Packed ops bitmask: interact=1, repair=2, flare=4 */
export type PackedOps = number;

/** Remote crew input, crew client -> relay -> host. `from`/`role` stamped by relay. */
export interface RemoteInputMsg {
  t: 'input';
  ts: number;  // sender clock (ms)
  seq: number;
  p?: PackedPilot;
  g?: PackedGunner;
  o?: PackedOps;
  from?: string;
  role?: CrewRole;
}

/**
 * Packed world snapshot, host -> relay -> everyone.
 *  s: ship  [x,y,z, qx,qy,qz,qw, vx,vy,vz, throttle, hull, flaps, gear?]
 *  u: turret [yaw, pitch, firing(0|1)]
 *  e: enemies [[id, kind(0=fighter,1=gunboat), x,y,z, yaw, hp, optional vx,vy,vz,pitch,bank], ...]
 *  o: objectives [[id, progress, completed(0|1)], ...]
 *  m: mission [state(0 play,1 win,2 lose), missionTime, score, rescued, defused, destroyed]
 */
export interface WorldSnapshotMsg {
  t: 'snap';
  ts: number;
  k: number;
  s: number[];
  u: number[];
  e: (string | number)[][];
  o: (string | number)[][];
  m: number[];
  x?: Record<string, unknown>;
}

/** Wingman pose, wingman -> relay -> everyone else. */
export interface WingmanStateMsg {
  livery?: string;
  wet?: boolean;
  flightId?: number;
  t: 'wing';
  ts: number;
  n: string;           // display name
  a: string;           // airframe
  s: number[];         // packed ShipPose (same layout as snapshot `s`)
  u: number[];         // packed turret
  from?: string;
}

export type RadioChannel = 'crew' | 'all';
export interface RadioChatMsg {
  t: 'chat';
  text: string;
  ch?: RadioChannel;
  ts?: number;
  from?: string;
  name?: string;
}

/** Generic one-off gameplay event (hit reports, explosions, flares...). */
export interface GameEventMsg {
  t: 'evt';
  kind: string;
  data?: Record<string, unknown>;
  to?: string;   // optional target player id
  from?: string;
}

// ---------------------------------------------------------------------------
// Wire messages (relay -> client)
// ---------------------------------------------------------------------------

export interface WelcomeMsg { scoreTicket?:string; t: 'welcome'; id: string; code: string; host: boolean; v: number; }
export interface RoomStateMsg {
  queenstownBlocked?:true;
  wanakaBlocked?:true;
  wanakaBattleBlocked?:true;
  milfordBlocked?:true;
  fjordBlocked?:true;
  alpineFlightBlocked?:true;
  alpineRescueBlocked?:true;
  betaSeconds?:number;
  listed?:boolean;
  t: 'room';
  code: string;
  mode: RoomMode;
  hostId: string;
  locked: boolean;
  maxPlayers: number;
  players: RoomPlayer[];
  seats: Record<CrewRole, string | null>;
}
export interface ErrorMsg { t: 'error'; code: string; message: string; }
export interface RoomClosedMsg { t: 'closed'; reason: string; }
export interface PongMsg { t: 'pong'; ts: number; st: number; }
export interface RoomSummary {
  code: string;
  mode: RoomMode;
  hostName: string;
  players: number;
  maxPlayers: number;
  openSeats: CrewRole[];
  createdAt: number;
}
export interface RoomListMsg { t: 'rooms'; rooms: RoomSummary[]; }
/** Public discovery deliberately excludes room codes, callsigns and tickets. */
export interface PublicRoom {
  listing:string;
  players:number;
  capacity:number;
  active:boolean;
  map?:string;
  mode?:string;
}
export interface DirectoryMsg { t:'directory'; rooms:PublicRoom[]; }

export function isRoomListing(value:unknown):value is string {
  return typeof value==='string' && /^[0-9a-f]{32}$/.test(value);
}

export type ClientToRelayMsg =
  | BrowseRoomsMsg | PublishRoomMsg | RemovePlayerMsg
  | { t:'voteMap'; map:string|null }
  | { t:'wingKit'; kit:string }
  | { t:'arenaLoadout'; model:ArenaModelId; weapon:ArenaWeaponId }
  | { t:'rename'; name:string } | { t:'ready'; ready:boolean } | HostRoomMsg | JoinRoomMsg | LeaveRoomMsg | RoomLockMsg | CrewSeatClaimMsg | PingMsg | ListRoomsMsg
  | RemoteInputMsg | WorldSnapshotMsg | WingmanStateMsg | RadioChatMsg | GameEventMsg;

export type RelayToClientMsg =
  | WelcomeMsg | RoomStateMsg | ErrorMsg | RoomClosedMsg | PongMsg | RoomListMsg | DirectoryMsg
  | RemoteInputMsg | WorldSnapshotMsg | WingmanStateMsg | RadioChatMsg | GameEventMsg;

export type ProtocolMsg = ClientToRelayMsg | RelayToClientMsg;

const KNOWN_TYPES = new Set([
  'host', 'join', 'leave', 'rename', 'ready', 'lock', 'claim', 'ping', 'list', 'input', 'snap', 'wing', 'chat', 'evt',
  'welcome', 'room', 'error', 'closed', 'pong', 'rooms', 'browse', 'publish', 'directory', 'remove',
]);

// ---------------------------------------------------------------------------
// Serialization helpers
// ---------------------------------------------------------------------------

const POW10 = [1, 10, 100, 1000, 10000, 100000];

/** Quantize to `digits` decimals (shortens JSON number text). NaN/Infinity -> 0. */
export function q(n: number, digits = 2): number {
  if (!Number.isFinite(n)) return 0;
  const f = POW10[digits] ?? Math.pow(10, digits);
  return Math.round(n * f) / f;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export function encodeMsg(msg: ProtocolMsg): string {
  return JSON.stringify(msg);
}

/** Safe decode: returns null for malformed / unknown messages (never throws). */
export function decodeMsg(raw: unknown): ProtocolMsg | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 262144) return null;
  try {
    const obj = JSON.parse(raw) as { t?: unknown };
    if (!obj || typeof obj !== 'object' || typeof obj.t !== 'string' || !KNOWN_TYPES.has(obj.t)) return null;
    return obj as ProtocolMsg;
  } catch {
    return null;
  }
}

// --- crew inputs ---

export function packPilotInput(i: PilotInput): PackedPilot {
  return [
    q(i.pitch, 3), q(i.roll, 3), q(i.yaw, 3), q(i.throttle, 3), q(i.throttleDelta, 3),
    i.useAbsoluteThrottle ? 1 : 0, q(i.flaps, 2), q(i.trimPitch, 3),
  ];
}

export function unpackPilotInput(p: PackedPilot | undefined): PilotInput {
  const a = Array.isArray(p) ? p : [];
  return {
    pitch: clamp(num(a[0]), -1, 1),
    roll: clamp(num(a[1]), -1, 1),
    yaw: clamp(num(a[2]), -1, 1),
    throttle: clamp(num(a[3]), 0, 1),
    throttleDelta: clamp(num(a[4]), -1, 1),
    useAbsoluteThrottle: num(a[5]) === 1,
    flaps: clamp(num(a[6]), 0, 1),
    trimPitch: clamp(num(a[7]), -0.25, 0.25),
  };
}

export function packGunnerInput(i: GunnerInput): PackedGunner {
  return [q(i.aimX, 3), q(i.aimY, 3), (i.fire ? 1 : 0) | (i.altFire ? 2 : 0)];
}

export function unpackGunnerInput(p: PackedGunner | undefined): GunnerInput {
  const a = Array.isArray(p) ? p : [];
  const bits = num(a[2]) | 0;
  return {
    aimX: clamp(num(a[0]), -1, 1),
    aimY: clamp(num(a[1]), -1, 1),
    fire: (bits & 1) !== 0,
    altFire: (bits & 2) !== 0,
  };
}

export function packOpsInput(i: OpsInput): PackedOps {
  return (i.interact ? 1 : 0) | (i.repair ? 2 : 0) | (i.flare ? 4 : 0);
}

export function unpackOpsInput(p: PackedOps | undefined): OpsInput {
  const bits = num(p) | 0;
  return { interact: (bits & 1) !== 0, repair: (bits & 2) !== 0, flare: (bits & 4) !== 0 };
}

// --- poses ---

export function packShipPose(s: ShipPose): number[] {
  const pose = [
    q(s.pos.x, 2), q(s.pos.y, 2), q(s.pos.z, 2),
    q(s.quat.x, 4), q(s.quat.y, 4), q(s.quat.z, 4), q(s.quat.w, 4),
    q(s.vel.x, 2), q(s.vel.y, 2), q(s.vel.z, 2),
    q(s.throttle, 3), q(s.hull, 3), q(s.flaps, 2),
  ];
  if(s.gear!==undefined)pose.push(q(s.gear,2));
  return pose;
}

export function unpackShipPose(a: unknown): ShipPose {
  const p = Array.isArray(a) ? a : [];
  let qx = num(p[3]), qy = num(p[4]), qz = num(p[5]), qw = num(p[6], 1);
  const len = Math.hypot(qx, qy, qz, qw) || 1;
  qx /= len; qy /= len; qz /= len; qw /= len;
  return {
    pos: { x: num(p[0]), y: num(p[1]), z: num(p[2]) },
    quat: { x: qx, y: qy, z: qz, w: qw },
    vel: { x: num(p[7]), y: num(p[8]), z: num(p[9]) },
    throttle: clamp(num(p[10]), 0, 1),
    hull: clamp(num(p[11], 1), 0, 1),
    flaps: clamp(num(p[12]), 0, 1),
    gear: clamp(num(p[13]), 0, 1),
  };
}

export function packTurret(t: TurretState): number[] {
  return [q(t.yaw, 3), q(t.pitch, 3), t.firing ? 1 : 0];
}

export function unpackTurret(a: unknown): TurretState {
  const p = Array.isArray(a) ? a : [];
  return { yaw: num(p[0]), pitch: num(p[1]), firing: num(p[2]) === 1 };
}

// --- world snapshot ---

const MISSION_CODES: MissionStateCode[] = ['playing', 'victory', 'defeat'];

function formationLivery(value:unknown):string|undefined{
  return value==='stock' || value==='rescue' || value==='lagoon' || value==='night' ? value : undefined;
}

// Preserve the rest of the extension data and avoid copying valid frames.
function formationExtra(extra:Record<string,unknown>){
  if(extra.livery===undefined || formationLivery(extra.livery))return extra;
  const {livery,...rest}=extra;
  return rest;
}

export function packWorldSnapshot(s: WorldSnapshot, ts: number): WorldSnapshotMsg {
  const msg: WorldSnapshotMsg = {
    t: 'snap',
    ts: Math.round(ts),
    k: s.tick | 0,
    s: packShipPose(s.ship),
    u: packTurret(s.turret),
    e: s.enemies.map((e) => {
      const row = [e.id, e.kind === 'gunboat' ? 1 : 0, q(e.pos.x, 1), q(e.pos.y, 1), q(e.pos.z, 1), q(e.yaw, 3), q(e.hpRatio, 2)];
      if (e.vel) row.push(q(e.vel.x, 1), q(e.vel.y, 1), q(e.vel.z, 1), q(e.pitch ?? 0, 3), q(e.bank ?? 0, 3));
      return row;
    }),
    o: s.objectives.map((o) => [o.id, q(o.progress, 3), o.completed ? 1 : 0]),
    m: [
      Math.max(0, MISSION_CODES.indexOf(s.mission.state)),
      q(s.mission.missionTime, 1), Math.round(s.mission.score),
      s.mission.rescued | 0, s.mission.defused | 0, s.mission.enemiesDestroyed | 0,
    ],
  };
  if (s.extra) msg.x = formationExtra(s.extra);
  return msg;
}

export function unpackWorldSnapshot(m: WorldSnapshotMsg): WorldSnapshot {
  const enemies: EnemySnapshot[] = (Array.isArray(m.e) ? m.e : []).map((r) => {
    const enemy: EnemySnapshot = {
      id: String(r[0]),
      kind: num(r[1]) === 1 ? 'gunboat' : 'fighter',
      pos: { x: num(r[2]), y: num(r[3]), z: num(r[4]) },
      yaw: num(r[5]),
      hpRatio: clamp(num(r[6], 1), 0, 1),
    };
    // Original seven-field rows retain the guest's position-delta fallback.
    if (Number.isFinite(r[7]) && Number.isFinite(r[8]) && Number.isFinite(r[9])) {
      enemy.vel = { x: num(r[7]), y: num(r[8]), z: num(r[9]) };
      enemy.pitch = num(r[10]);
      enemy.bank = num(r[11]);
    }
    return enemy;
  });
  const objectives: ObjectiveSnapshot[] = (Array.isArray(m.o) ? m.o : []).map((r) => ({
    id: String(r[0]),
    progress: clamp(num(r[1]), 0, 1),
    completed: num(r[2]) === 1,
  }));
  const mm = Array.isArray(m.m) ? m.m : [];
  return {
    tick: num(m.k),
    ship: unpackShipPose(m.s),
    turret: unpackTurret(m.u),
    enemies,
    objectives,
    mission: {
      state: MISSION_CODES[num(mm[0]) | 0] ?? 'playing',
      missionTime: num(mm[1]),
      score: num(mm[2]),
      rescued: num(mm[3]),
      defused: num(mm[4]),
      enemiesDestroyed: num(mm[5]),
    },
    extra: m.x && typeof m.x === 'object' ? formationExtra(m.x) : undefined,
  };
}

// --- wingman ---

export function packWingmanState(w: Omit<WingmanState, 'id'>, ts: number): WingmanStateMsg {
  return {
    t: 'wing',
    livery:formationLivery(w.livery),
    flightId:w.flightId,
    wet:w.onWater || undefined,
    ts: Math.round(ts),
    n: w.name.slice(0, 20),
    a: w.airframe,
    s: packShipPose(w.pose),
    u: packTurret(w.turret),
  };
}

export function unpackWingmanState(m: WingmanStateMsg): WingmanState {
  const a = m.a;
  const airframe: WingmanState['airframe'] =
    a === 'rescue' || a === 'gunship' || a === 'scout' || a === 'escort' ? a : 'rescue';
  return {
    id: String(m.from ?? ''),
    livery:formationLivery(m.livery),
    flightId:m.flightId,
    onWater:m.wet===true || undefined,
    name: typeof m.n === 'string' ? m.n : 'Wingman',
    airframe,
    pose: unpackShipPose(m.s),
    turret: unpackTurret(m.u),
  };
}

// --- misc ---

/** Accept exactly five decimal digits, ignoring surrounding whitespace. */
export function normalizeRoomCode(code: string): string {
  const digits = String(code ?? '').trim();
  return /^[0-9]{5}$/.test(digits) ? digits : '';
}

export function isCrewRole(r: unknown): r is CrewRole {
  return r === 'pilot' || r === 'gunner' || r === 'ops';
}

export function hostedRelay():boolean {
  return typeof document !== 'undefined' && !!document.querySelector('meta[name="crew-same-origin"]');
}

/** The hosted game shares one listener. LAN and Vite use the separate relay. */
export function defaultRelayUrl(): string {
  const loc = typeof location !== 'undefined' ? location : undefined;
  const host = loc && loc.hostname ? loc.hostname : 'localhost';
  const scheme = loc && loc.protocol === 'https:' ? 'wss' : 'ws';
  if(loc && hostedRelay())return `${scheme}://${loc.host}`;
  return `${scheme}://${host}:${DEFAULT_RELAY_PORT}`;
}

/** ws://host:port -> http://host:port (for the REST room list). */
export function relayHttpUrl(serverUrl: string): string {
  return serverUrl.replace(/^ws(s?):\/\//i, 'http$1://').replace(/\/+$/, '');
}
