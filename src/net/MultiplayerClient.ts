import {unpackArenaRows} from '../../server/arena-codec.mjs';
/**
 * MAYDAY: PACIFIC — Multiplayer client (browser / Quest 3 / phone).
 *
 * - Talks to `server/relay.mjs` over a plain WebSocket.
 * - Multi-Crew: the host simulates the Catalina + world and calls
 *   `broadcastWorldSnapshot()` every frame (auto-throttled to 20Hz). Remote crew
 *   call `sendRemoteInput()` every frame (auto-throttled to 30Hz). The host reads
 *   `getLatestRemoteInputs()` each frame and feeds them into the matching seats.
 * - Wingman: each wingman simulates its own aircraft locally and calls
 *   `sendWingmanState()` every frame (auto-throttled to 20Hz). Everyone renders
 *   remote ships via `getInterpolatedWingmen(performance.now())`.
 * - Offline play needs no relay. Only an explicit public room search rejects
 *   when disconnected, to distinguish a search failure from an empty lobby.
 *
 * All `nowMs` parameters use the `performance.now()` clock.
 */
import type { CrewRole, GunnerInput, OpsInput, PilotInput } from '../types';
import type { ArenaModelId, ArenaWeaponId } from '../../server/weapons.mjs';
import {activeProfile} from '../game/Profiles.ts';
import {
  CREW_ROLES, INPUT_SEND_HZ, MAX_ROOM_PLAYERS, PROTOCOL_VERSION, SNAPSHOT_SEND_HZ, WINGMAN_SEND_HZ,
  decodeMsg, defaultRelayUrl, encodeMsg, isCrewRole, isRoomListing, normalizeRoomCode, relayHttpUrl,
  packGunnerInput, packOpsInput, packPilotInput, packWingmanState, packWorldSnapshot,
  unpackGunnerInput, unpackOpsInput, unpackPilotInput, unpackWingmanState, unpackWorldSnapshot,
} from './MultiplayerProtocol';
import type {
  ClientToRelayMsg, ErrorMsg, GameEventMsg, Quat, RadioChannel, RadioChatMsg, RelayToClientMsg,
  PublicRoom, RemoteInputMsg, RoomMode, RoomPlayer, RoomStateMsg, RoomSummary, SeatRole, ShipPose,
  TurretState, Vec3, WelcomeMsg, WingmanState, WorldSnapshot,
} from './MultiplayerProtocol';
export type {PublicRoom} from './MultiplayerProtocol';

export type ConnectionStatus = 'offline' | 'connecting' | 'connected' | 'in_room' | 'error';

export interface MultiplayerEventMap {
  status: ConnectionStatus;
  welcome: WelcomeMsg;
  room: RoomStateMsg;
  roomClosed: string;
  error: ErrorMsg;
  chat: RadioChatMsg;
  snapshot: WorldSnapshot;
  wingman: WingmanState;
  wingmanLeft: string;
  gameEvent: GameEventMsg;
}

/** Inputs a remote crew member can stream. Only the field matching your seat is sent. */
export interface RemoteInputPayload {
  pilot?: PilotInput;
  gunner?: GunnerInput;
  ops?: OpsInput;
}

export interface RemoteSeatInput<T> {
  playerId: string;
  playerName: string;
  input: T;
  /** ms since the newest packet for this seat arrived. */
  ageMs: number;
}

/** What the host sees from remote crew. `null` = seat not remotely controlled (or stale) -> use local/AI. */
export interface RemoteCrewInputs {
  pilot: RemoteSeatInput<PilotInput> | null;
  gunner: RemoteSeatInput<GunnerInput> | null;
  ops: RemoteSeatInput<OpsInput> | null;
}

export interface MultiplayerClientOptions {
  /** Inputs older than this are treated as disconnected (default 600ms). */
  inputStaleMs?: number;
  /** Max extrapolation when packets are late (default 250ms). */
  maxExtrapolateMs?: number;
  /** Connect / request timeout (default 3500ms). */
  timeoutMs?: number;
  /** Log diagnostics to console (default false). */
  debug?: boolean;
}

// ---------------------------------------------------------------------------
// Math helpers
// ---------------------------------------------------------------------------

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const lerpAngle = (a: number, b: number, t: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
const lerpVec = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) });

function slerpQuat(a: Quat, b: Quat, t: number): Quat {
  let bx = b.x, by = b.y, bz = b.z, bw = b.w;
  let cos = a.x * bx + a.y * by + a.z * bz + a.w * bw;
  if (cos < 0) { cos = -cos; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let s0: number, s1: number;
  if (cos > 0.9995) {
    s0 = 1 - t; s1 = t;
  } else {
    const theta = Math.acos(clamp(cos, -1, 1));
    const sin = Math.sin(theta);
    s0 = Math.sin((1 - t) * theta) / sin;
    s1 = Math.sin(t * theta) / sin;
  }
  const x = a.x * s0 + bx * s1, y = a.y * s0 + by * s1, z = a.z * s0 + bz * s1, w = a.w * s0 + bw * s1;
  const len = Math.hypot(x, y, z, w) || 1;
  return { x: x / len, y: y / len, z: z / len, w: w / len };
}

function lerpPose(a: ShipPose, b: ShipPose, t: number): ShipPose {
  return {
    pos: lerpVec(a.pos, b.pos, t),
    quat: slerpQuat(a.quat, b.quat, t),
    vel: lerpVec(a.vel, b.vel, t),
    throttle: lerp(a.throttle, b.throttle, t),
    hull: lerp(a.hull, b.hull, t),
    flaps: lerp(a.flaps, b.flaps, t),
    gear: lerp(a.gear ?? 0, b.gear ?? 0, t),
  };
}

function extrapolatePose(p: ShipPose, dtSec: number): ShipPose {
  return {
    ...p,
    pos: { x: p.pos.x + p.vel.x * dtSec, y: p.pos.y + p.vel.y * dtSec, z: p.pos.z + p.vel.z * dtSec },
  };
}

function lerpTurret(a: TurretState, b: TurretState, t: number): TurretState {
  return { yaw: lerpAngle(a.yaw, b.yaw, t), pitch: lerp(a.pitch, b.pitch, t), firing: t < 0.5 ? a.firing : b.firing };
}

function escortPose(row: unknown): row is number[] {
  return Array.isArray(row) && row.length === 7 && row.every(Number.isFinite);
}

function lerpEscorts(a: WorldSnapshot['extra'], b: WorldSnapshot['extra'], t: number) {
  const before = a?.escorts, after = b?.escorts;
  // Formation packs only survivors in slot order. A loss shifts later rows,
  // so take the new roster intact instead of flying one ship into another.
  if (!Array.isArray(after) || !after.length || after.length > 3 ||
      !Array.isArray(before) || before.length !== after.length ||
      !Number.isFinite(b?.flightId) || a?.flightId !== b?.flightId) return b;
  const escorts = after.map((end, i) => {
    const start = before[i];
    if (!escortPose(start) || !escortPose(end)) return end;
    const q = slerpQuat(
      { x:start[3], y:start[4], z:start[5], w:start[6] },
      { x:end[3], y:end[4], z:end[5], w:end[6] }, t);
    return [lerp(start[0],end[0],t), lerp(start[1],end[1],t), lerp(start[2],end[2],t), q.x,q.y,q.z,q.w];
  });
  return { ...b, escorts };
}

function lerpWorld(a: WorldSnapshot, b: WorldSnapshot, t: number): WorldSnapshot {
  const prev = new Map(a.enemies.map((e) => [e.id, e]));
  return {
    ...b,
    extra: lerpEscorts(a.extra, b.extra, t),
    ship: lerpPose(a.ship, b.ship, t),
    turret: lerpTurret(a.turret, b.turret, t),
    enemies: b.enemies.map((e) => {
      const pe = prev.get(e.id);
      if (!pe) return e;
      const enemy = { ...e, pos: lerpVec(pe.pos, e.pos, t), yaw: lerpAngle(pe.yaw, e.yaw, t), hpRatio: lerp(pe.hpRatio, e.hpRatio, t) };
      if (pe.vel && e.vel) {
        enemy.vel = lerpVec(pe.vel, e.vel, t);
        enemy.pitch = lerpAngle(pe.pitch ?? 0, e.pitch ?? 0, t);
        enemy.bank = lerpAngle(pe.bank ?? 0, e.bank ?? 0, t);
      }
      return enemy;
    }),
  };
}

function extrapolateWorld(s: WorldSnapshot, dtSec: number): WorldSnapshot {
  return { ...s, ship: extrapolatePose(s.ship, dtSec) };
}

// ---------------------------------------------------------------------------
// Adaptive jitter-buffer interpolation
// ---------------------------------------------------------------------------

interface Sample<T> { st: number; rt: number; v: T; }

/**
 * Timestamped snapshot buffer. Maps the sender's clock onto ours (min-offset
 * tracking, so clocks never need to be synced), adapts render delay to measured
 * jitter, interpolates between bracketing samples and extrapolates briefly when
 * packets are late. Result: 60fps-smooth motion from 20Hz Wi-Fi packets.
 */
export class SnapshotBuffer<T> {
  private samples: Sample<T>[] = [];
  private offset = NaN;
  private jitter = 0;
  private interval = 50;
  private stableIntervals = 0;
  private delayReductionMs = 0;
  lastRecvMs = -Infinity;

  constructor(
    private readonly lerpFn: (a: T, b: T, t: number) => T,
    private readonly extrapolateFn: (v: T, dtSec: number) => T,
    private readonly maxExtrapolateMs = 250,
  ) {}

  push(senderTs: number, recvTs: number, v: T): void {
    const last = this.samples[this.samples.length - 1];
    if (last) {
      // A paused sender skips many ticks. Start from the resumed pose without
      // inflating the cadence estimate or blending across the missing interval.
      const gap = senderTs - last.st;
      if (gap > 500 || gap < -5000) this.reset();
      else if (gap <= 0) return; // duplicate / out-of-order
    }
    const o = recvTs - senderTs;
    if (Number.isNaN(this.offset) || o < this.offset) this.offset = o;
    else this.offset += (o - this.offset) * 0.002; // follow slow clock drift
    this.jitter += (Math.abs(o - this.offset) - this.jitter) * 0.1;
    const prev = this.samples[this.samples.length - 1];
    if (prev) {
      const gap = senderTs - prev.st;
      // Require three seconds of clean 20 Hz traffic before trimming the buffer.
      // A skipped send or delayed delivery restores the normal safety margin.
      this.stableIntervals = gap > this.interval + 20 || recvTs - prev.rt > this.interval + 25
        ? 0 : this.stableIntervals + 1;
      this.interval += (clamp(gap, 5, 500) - this.interval) * 0.1;
      const reduction = this.stableIntervals > 60 ? clamp(24 - 2 * this.jitter, 0, 20) : 0;
      // Ease the change so the render clock doesn't jump a frame at the threshold.
      this.delayReductionMs += clamp(reduction - this.delayReductionMs, -2, 2);
    }
    this.samples.push({ st: senderTs, rt: recvTs, v });
    if (this.samples.length > 64) this.samples.splice(0, this.samples.length - 64);
    this.lastRecvMs = recvTs;
  }

  /** Current adaptive render delay (ms). */
  get delayMs(): number {
    return clamp(this.interval * 1.5 + this.jitter * 2 + 8 - this.delayReductionMs, 50, 300);
  }

  get size(): number { return this.samples.length; }

  reset(): void {
    this.samples = [];
    this.offset = NaN;
    this.jitter = 0;
    this.interval = 50;
    this.stableIntervals = 0;
    this.delayReductionMs = 0;
    this.lastRecvMs = -Infinity;
  }

  sample(nowMs: number): T | null {
    const s = this.samples;
    if (s.length === 0) return null;
    const target = nowMs - this.delayMs - this.offset; // in sender clock
    if (s.length === 1 || target <= s[0].st) return s[0].v;
    const last = s[s.length - 1];
    if (target >= last.st) {
      const dt = Math.min(target - last.st, this.maxExtrapolateMs);
      return dt > 0 ? this.extrapolateFn(last.v, dt / 1000) : last.v;
    }
    // Drop samples we'll never need again (keep one before target).
    let i = 0;
    while (i < s.length - 2 && s[i + 1].st <= target) i++;
    if (i > 0) s.splice(0, i);
    const a = s[0], b = s[1];
    const t = clamp((target - a.st) / Math.max(1, b.st - a.st), 0, 1);
    return this.lerpFn(a.v, b.v, t);
  }
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

interface InputSample { rt: number; pilot?: PilotInput; gunner?: GunnerInput; ops?: OpsInput; }
interface SeatInputTrack { from: string; prev: InputSample | null; last: InputSample; }

type Waiter = { match: (m: RelayToClientMsg) => unknown; resolve: (v: unknown) => void; timer: ReturnType<typeof setTimeout> };
type Listener<K extends keyof MultiplayerEventMap> = (payload: MultiplayerEventMap[K]) => void;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
// Heartbeats arrive every two seconds. Tolerate one missed reply and scheduling jitter.
const AIM_RTT_TTL_MS = 5000;

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private serverUrl: string | null = null;
  private _status: ConnectionStatus = 'offline';
  // Kept only in this tab's memory. Never put private return tickets in URLs.
  private readonly scoreReturns = new Map<string,{server:string|null,code:string,ticket:string}>();
  private roomProfile?:string;
  private joining = false;
  private _playerId: string | null = null;
  private _room: RoomStateMsg | null = null;
  private lostHost = false;
  private betaDeadline?: number;
  private _rttMs = 0;
  private lastAimReply = -Infinity;
  private aimValidSince = 0;
  private readonly resetAimTiming = () => {
    this.lastAimReply = -Infinity;
    this.aimValidSince = now();
  };
  private lastMsgAt = 0;
  private wakeProbePending = false;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private waiters: Waiter[] = [];
  private listeners: { [K in keyof MultiplayerEventMap]?: Set<Listener<K>> } = {};

  private inputSeq = 0;
  private lastInputSentAt = -Infinity;
  private lastInputBits = -1;
  private lastSnapSentAt = -Infinity;
  private loneAlpineSnapshot?: {flightId:unknown; at:number};
  private lastWingSentAt = -Infinity;
  private lastArenaPoseAt = -Infinity;
  private lastArenaId?: unknown;
  private lastArenaLife?: unknown;
  private snapTick = 0;

  private readonly worldBuffer: SnapshotBuffer<WorldSnapshot>;
  private latestWorld: WorldSnapshot | null = null;
  private readonly wingmen = new Map<string, { buf: SnapshotBuffer<WingmanState>; latest: WingmanState }>();
  private readonly seatInputs = new Map<CrewRole, SeatInputTrack>();

  private readonly opts: Required<MultiplayerClientOptions>;

  constructor(options: MultiplayerClientOptions = {}) {
    this.opts = {
      inputStaleMs: options.inputStaleMs ?? 600,
      maxExtrapolateMs: options.maxExtrapolateMs ?? 250,
      timeoutMs: options.timeoutMs ?? 3500,
      debug: options.debug ?? false,
    };
    this.worldBuffer = new SnapshotBuffer<WorldSnapshot>(lerpWorld, extrapolateWorld, this.opts.maxExtrapolateMs);
  }

  // ----- state getters -----

  get status(): ConnectionStatus { return this._status; }
  get joiningRoom(): boolean { return this.joining; }
  get isConnected(): boolean { return this._status === 'connected' || this._status === 'in_room'; }
  get inRoom(): boolean { return this._status === 'in_room' && this._room !== null; }
  get playerId(): string | null { return this._playerId; }
  get room(): RoomStateMsg | null { return this._room; }
  get betaSeconds(): number | undefined {
    return this.betaDeadline===undefined ? undefined : Math.max(0,Math.ceil((this.betaDeadline-now())/1000));
  }
  get roomCode(): string | null { return this._room?.code ?? null; }
  get mode(): RoomMode | null { return this._room?.mode ?? null; }
  get isHost(): boolean { return !!this._room && this._room.hostId === this._playerId; }
  /** Role at the last unexpected room loss, available during offline events. */
  get lastLostHost(): boolean { return this.lostHost; }
  scoreId(id:string){
    return this.players.find(p=>p.id===id)?.scoreId ?? id;
  }
  get players(): RoomPlayer[] { return this._room?.players ?? []; }
  get mySeat(): SeatRole { return this.players.find((p) => p.id === this._playerId)?.seat ?? 'none'; }
  get rttMs(): number { return this._rttMs; }
  /** Keep the last reading in room stats, but never aim from stale timing. */
  get aimRttMs(): number {
    const age = now() - this.lastAimReply;
    return this.isConnected && age >= 0 && age < AIM_RTT_TTL_MS ? this._rttMs : 0;
  }
  get url(): string | null { return this.serverUrl; }

  // ----- events -----

  on<K extends keyof MultiplayerEventMap>(type: K, cb: Listener<K>): () => void {
    let set = this.listeners[type] as Set<Listener<K>> | undefined;
    if (!set) { set = new Set(); (this.listeners as Record<string, unknown>)[type] = set; }
    set.add(cb);
    return () => { set!.delete(cb); };
  }

  off<K extends keyof MultiplayerEventMap>(type: K, cb: Listener<K>): void {
    (this.listeners[type] as Set<Listener<K>> | undefined)?.delete(cb);
  }

  private emit<K extends keyof MultiplayerEventMap>(type: K, payload: MultiplayerEventMap[K]): void {
    const set = this.listeners[type] as Set<Listener<K>> | undefined;
    if (!set) return;
    for (const cb of Array.from(set)) {
      try { cb(payload); } catch (err) { console.error('[mp] listener error', err); }
    }
  }

  private setStatus(s: ConnectionStatus): void {
    if (this._status === s) return;
    this._status = s;
    this.emit('status', s);
  }

  private log(...args: unknown[]): void {
    if (this.opts.debug) console.log('[mp]', ...args);
  }

  // ----- connection -----

  /** Connect to a relay (e.g. `ws://192.168.1.20:5174`). Resolves false (never throws) if unreachable. */
  connect(serverUrl: string = defaultRelayUrl()): Promise<boolean> {
    if (this.ws?.readyState === 1 && this.serverUrl === serverUrl && this.isConnected) return Promise.resolve(true);
    this.closeSocket();
    this.resetRoomState();
    this.serverUrl = serverUrl;
    if (typeof WebSocket === 'undefined') { this.setStatus('offline'); return Promise.resolve(false); }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      let timer:ReturnType<typeof setTimeout>|undefined;
      const done = (ok: boolean) => { if (!settled) { settled = true; clearTimeout(timer); resolve(ok); } };
      let sock: WebSocket;
      try {
        sock = new WebSocket(serverUrl);
      } catch (err) {
        this.log('bad url', err);
        this.setStatus('error');
        done(false);
        return;
      }
      this.ws = sock;
      this.setStatus('connecting');
      timer = setTimeout(() => {
        if (this.ws === sock) { this.closeSocket(); this.setStatus('offline'); }
        done(false);
      }, this.opts.timeoutMs);

      sock.onopen = () => {
        if (this.ws !== sock) return;
        this.lastMsgAt = now();
        this.startHeartbeat();
        this.setStatus('connected');
        done(true);
      };
      sock.onmessage = (ev: MessageEvent) => {
        if (this.ws !== sock) return;
        this.lastMsgAt = now();
        this.wakeProbePending=false;
        const msg = decodeMsg(ev.data) as RelayToClientMsg | null;
        if (msg) this.handle(msg);
      };
      sock.onerror = () => { /* onclose follows; swallow so nothing is thrown */ };
      sock.onclose = () => {
        this.connectionLost(sock);
        done(false);
      };
    });
  }

  /** Leave room, close the socket and go fully offline. Safe to call any time. */
  disconnect(): void {
    if (this.inRoom) this.send({ t: 'leave' });
    this.closeSocket();
    this.resetRoomState();
    this.setStatus('offline');
  }

  private connectionLost(sock:WebSocket):void {
    if(this.ws!==sock)return;
    const wasInRoom=this.inRoom;
    if(wasInRoom)this.lostHost=this.isHost;
    // Detach and shut down the original socket before notifying listeners.
    // A reconnect started by either listener must survive this callback.
    this.closeSocket();
    this.resetRoomState();
    this.setStatus('offline');
    if(wasInRoom)this.emit('roomClosed','connection_lost');
  }

  private closeSocket(): void {
    this.stopHeartbeat();
    const sock = this.ws;
    this.ws = null;
    this._playerId = null;
    if (sock) {
      sock.onopen = sock.onmessage = sock.onerror = sock.onclose = null;
      if(sock.readyState<2)try { sock.close(1000, 'bye'); } catch { /* ignore */ }
    }
    for (const w of this.waiters.splice(0)) { clearTimeout(w.timer); w.resolve(null); }
  }

  private resetRoomState(): void {
    this._room = null;
    this.betaDeadline = undefined;
    this.resetFlightState();
  }

  private resetFlightState(): void {
    this.lastInputSentAt = this.lastSnapSentAt = this.lastWingSentAt = -Infinity;
    this.loneAlpineSnapshot = undefined;
    this.lastArenaPoseAt = -Infinity;
    this.lastArenaId = this.lastArenaLife = undefined;
    this.latestWorld = null;
    this.worldBuffer.reset();
    this.wingmen.clear();
    this.seatInputs.clear();
    this.lastInputBits = -1;
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    const sock=this.ws;
    let lastTick=now();
    this.wakeProbePending=false;
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.resetAimTiming);
    this.heartbeat = setInterval(() => {
      if (!sock || this.ws!==sock) return;
      const time=now();
      if(time-this.lastMsgAt>9000){
        // A suspended tab may run this timer before queued socket messages.
        // Probe once on wake. A second overdue tick must not extend the grace.
        if(time-lastTick<=9000 || this.wakeProbePending){
          this.log('heartbeat timeout');
          this.connectionLost(sock);
          return;
        }
        this.wakeProbePending=true;
      }
      lastTick=time;
      if(!this.send({t:'ping',ts:time}))this.connectionLost(sock);
    }, 2000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeat) { clearInterval(this.heartbeat); this.heartbeat = null; }
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.resetAimTiming);
    this._rttMs = 0;
    this.resetAimTiming();
  }

  private send(msg: ClientToRelayMsg): boolean {
    const sock = this.ws;
    if (!sock || sock.readyState !== 1) return false;
    try { sock.send(encodeMsg(msg)); return true; } catch { return false; }
  }

  /** Drop hot-path traffic when the socket is congested (keeps latency low). */
  congested(limit=64 * 1024): boolean {
    return !this.ws || this.ws.readyState !== 1 || this.ws.bufferedAmount > limit;
  }

  private awaitReply<T>(match: (m: RelayToClientMsg) => T | undefined, request?:ClientToRelayMsg): Promise<T | null> {
    return new Promise<T | null>((resolve) => {
      const w: Waiter = {
        match,
        resolve: resolve as (v: unknown) => void,
        timer: setTimeout(() => {
          this.waiters = this.waiters.filter((x) => x !== w);
          resolve(null);
        }, this.opts.timeoutMs),
      };
      this.waiters.push(w);
      if(request && !this.send(request)){
        clearTimeout(w.timer);
        this.waiters=this.waiters.filter(x=>x!==w);
        resolve(null);
      }
    });
  }

  private async ensureConnected(): Promise<boolean> {
    if (this.isConnected) return true;
    return this.connect(this.serverUrl ?? defaultRelayUrl());
  }

  // ----- rooms -----

  /** Create a room; you become host (seat defaults to `pilot`). Resolves null when offline/failed. */
  async hostRoom(playerName: string, mode: RoomMode): Promise<RoomStateMsg | null> {
    return this.enterRoom({ t: 'host', v: PROTOCOL_VERSION, name: playerName, mode });
  }

  /** Join a room by five-digit code. Resolves null on bad code / full room / offline. */
  async joinRoom(code: string, playerName: string): Promise<RoomStateMsg | null> {
    return this.enterRoom({ t: 'join', v: PROTOCOL_VERSION, code:normalizeRoomCode(code), name:playerName });
  }

  /** Resolve an opaque invitation on the relay. Only its welcome supplies a
   * private room code and a return ticket, never the public directory. */
  async joinListing(listing:string,name:string):Promise<RoomStateMsg|null> {
    if(!isRoomListing(listing))return null;
    return this.enterRoom({t:'join',v:PROTOCOL_VERSION,listing,name});
  }

  /** Search the current relay only. Errors must not look like zero results. */
  async browseRooms():Promise<PublicRoom[]> {
    if(!this.isConnected)throw new Error('Connect to the relay before searching for rooms.');
    const response=await this.awaitReply(m=>m.t==='directory'||m.t==='error'?m:undefined,{t:'browse'});
    if(!response)throw new Error(this.isConnected?'Room search timed out. Try again.':'Room search disconnected.');
    if(response.t==='error')throw new Error(response.message || 'Room search unavailable.');
    if(!Array.isArray(response.rooms))throw new Error('Invalid room directory.');
    return response.rooms.map(entry=>{
      if(!isRoomListing(entry?.listing) || !Number.isInteger(entry.players) || !Number.isInteger(entry.capacity) ||
         entry.players<1 || entry.capacity>MAX_ROOM_PLAYERS || entry.players>=entry.capacity || typeof entry.active!=='boolean'){
        throw new Error('Invalid room listing.');
      }
      // Copy only public fields, even if a different relay includes extras.
      const {listing,players,capacity,active,map,mode}=entry;
      const view:PublicRoom={listing,players,capacity,active};
      if(typeof map==='string' && ['lagoon','spires','coral','reach','fjord','rift','tasman','queenstown','wanaka','milford'].includes(map))view.map=map;
      if(typeof mode==='string' && ['quick','ffa','teams','flags','rotating','control','duel','series','coop','free','deck','naval','breakwater','coastal','blackout','rescue','volcano','fire','tag','canyon','alpine','fjord'].includes(mode))view.mode=mode;
      return view;
    });
  }

  private async enterRoom(request: Extract<ClientToRelayMsg,{t:'host'|'join'}>): Promise<RoomStateMsg | null> {
    if(this.joining)return null;
    this.joining=true;
    // Capture the local owner before the asynchronous handshake. Profile IDs
    // never enter the room protocol and callsign changes keep the same owner.
    const owner=activeProfile().id;
    try {
      if (!(await this.ensureConnected()) || owner!==activeProfile().id) return null;
      this.roomProfile=owner;
      if(request.t==='join' && request.code!==undefined){
        const previous=this.scoreReturns.get(owner);
        if(previous && previous.server===this.serverUrl && previous.code===request.code){
          request.scoreTicket=previous.ticket;
        }
      }
      const reply=await this.awaitReply<RoomStateMsg|false>(
        m=>m.t==='room'?m:m.t==='error'?false:undefined,{...request,arenaCodec:2,queenstown:true,wanaka:true,wanakaBattle:true,milford:true,fjord:true,alpineFlight:true,alpineRescue:true});
      return reply || null;
    } finally {
      this.joining=false;
    }
  }

  /** Claim a crew seat, `wingman`, or `none` (spectate). Resolves true once the relay confirms. */
  rename(name:string){
    return this.inRoom && !!name.trim() && this.send({t:'rename',name:name.trim().slice(0,20)});
  }

  setWingKit(kit:string){
    return this.inRoom && this.mySeat==='wingman' && this.send({t:'wingKit',kit});
  }

  setArenaLoadout(model:ArenaModelId, weapon:ArenaWeaponId):boolean {
    return this.inRoom && (this.isHost || this.mySeat==='wingman') &&
      this.send({t:'arenaLoadout',model,weapon});
  }

  voteMap(map:string|null){
    return this.inRoom && this.send({t:'voteMap',map});
  }

  setReady(ready:boolean){
    return this.inRoom && !this.isHost && this.mySeat!=='none' && this.send({t:'ready',ready});
  }

  setRoomLocked(locked:boolean):boolean {
    return this.isHost && this.send({t:'lock',locked});
  }

  /** Wait for the authoritative roster before changing either membership or access. */
  removePlayer(playerId:string,lock:boolean):boolean {
    return this.inRoom && this.isHost && typeof lock==='boolean' && typeof playerId==='string' &&
      !!playerId && playerId!==this.playerId && this.players.some(p=>p.id===playerId) &&
      this.send({t:'remove',playerId,lock});
  }

  setRoomListed(listed:boolean):boolean {
    return this.inRoom && this.isHost && typeof listed==='boolean' && this.send({t:'publish',listed});
  }

  crewSeats(id:string):Record<CrewRole,string|null> {
    if (this._room?.hostId === id) return this._room.seats;
    const seats:Record<CrewRole,string|null> = {pilot:null,gunner:null,ops:null};
    for (const p of this.players) {
      if (p.id === id && p.seat === 'wingman') seats.pilot = id;
      if (p.aircraftId === id && (p.seat === 'gunner' || p.seat === 'ops')) seats[p.seat] = p.id;
    }
    return seats;
  }

  async claimSeat(role: SeatRole, aircraftId?:string): Promise<boolean> {
    if (!this.inRoom || !this._room) return false;
    const target = isCrewRole(role) ? aircraftId ?? this._room.hostId : undefined;
    const matches = (room:RoomStateMsg) => room.players.some(p =>
      p.id === this._playerId && p.seat === role && (!target || (p.aircraftId ?? room.hostId) === target));
    if (matches(this._room)) return true;
    const reply = this.awaitReply<boolean>((m) => {
      if (m.t === 'error' || m.t === 'closed') return false;
      if (m.t === 'room' && matches(m)) return true;
      return undefined;
    });
    this.send({ t: 'claim', role, aircraftId:target });
    return (await reply) === true;
  }

  leaveRoom(): void {
    if (!this._room) return;
    this.send({ t: 'leave' });
    this.resetRoomState();
    if (this.isConnected) this.setStatus('connected');
  }

  /** REST room list (`GET /rooms`). Works without an open socket; [] when offline. */
  async listRooms(serverUrl: string = this.serverUrl ?? defaultRelayUrl()): Promise<RoomSummary[]> {
    return MultiplayerClient.fetchRoomList(serverUrl, this.opts.timeoutMs);
  }

  static async fetchRoomList(serverUrl: string, timeoutMs = 3000): Promise<RoomSummary[]> {
    if (typeof fetch === 'undefined') return [];
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => ctl?.abort(), timeoutMs);
    try {
      const res = await fetch(`${relayHttpUrl(serverUrl)}/rooms`, { signal: ctl?.signal });
      if (!res.ok) return [];
      const body = (await res.json()) as { rooms?: RoomSummary[] };
      return Array.isArray(body.rooms) ? body.rooms : [];
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  // ----- hot path: sending -----

  /**
   * Remote crew: stream your seat's live input. Call every frame; it is
   * throttled to 30Hz (button changes are sent immediately). Returns true if sent.
   */
  sendRemoteInput(input: RemoteInputPayload, nowMs: number = now()): boolean {
    if (!this.inRoom || this.isHost) return false;
    const seat = this.mySeat;
    if (!isCrewRole(seat)) return false;
    const msg: RemoteInputMsg = { t: 'input', ts: Math.round(nowMs), seq: 0 };
    let bits = 0;
    if (seat === 'pilot' && input.pilot) {
      msg.p = packPilotInput(input.pilot);
      bits = msg.p[5];
    } else if (seat === 'gunner' && input.gunner) {
      msg.g = packGunnerInput(input.gunner);
      bits = msg.g[2];
    } else if (seat === 'ops' && input.ops) {
      msg.o = packOpsInput(input.ops);
      bits = msg.o;
    } else {
      return false;
    }
    const elapsed = nowMs - this.lastInputSentAt;
    const buttonsChanged = bits !== this.lastInputBits;
    if (elapsed < 1000 / INPUT_SEND_HZ - 2 && !(buttonsChanged && elapsed >= 8)) return false;
    if (this.congested()) return false;
    msg.seq = ++this.inputSeq;
    if (!this.send(msg)) return false;
    this.lastInputSentAt = nowMs;
    this.lastInputBits = bits;
    return true;
  }

  /** Host: 20 Hz for guests, 1 Hz for the lone alpine host's relay registration. */
  broadcastWorldSnapshot(snapshot: Omit<WorldSnapshot, 'tick'> & { tick?: number }, nowMs: number = now()): boolean {
    if (!this.inRoom || !this.isHost) return false;
    const alone = this.players.length < 2;
    if (alone) {
      // Register new flights immediately, even before a compatible guest joins.
      if (snapshot.extra?.alpineFlight !== true) return false;
      const last = this.loneAlpineSnapshot;
      if (last && last.flightId === snapshot.extra.flightId && nowMs - last.at < 1000) return false;
    } else if (nowMs - this.lastSnapSentAt < 1000 / SNAPSHOT_SEND_HZ - 2) return false;
    if (this.congested()) return false;
    const tick = snapshot.tick ?? ++this.snapTick;
    if (!this.send(packWorldSnapshot({ ...snapshot, tick }, nowMs))) return false;
    if (alone) {
      this.loneAlpineSnapshot = {flightId:snapshot.extra?.flightId,at:nowMs};
      this.lastSnapSentAt = -Infinity; // No wait for the first guest frame.
    } else this.lastSnapSentAt = nowMs;
    return true;
  }

  /** Wingman (or host lead ship in wingman mode): broadcast your own aircraft pose. Throttled to 20Hz. */
  sendWingmanState(state: Omit<WingmanState, 'id'>, nowMs: number = now()): boolean {
    if (!this.inRoom) return false;
    if (nowMs - this.lastWingSentAt < 1000 / WINGMAN_SEND_HZ - 2) return false;
    if (this.players.length < 2 || this.congested()) return false;
    if (!this.send(packWingmanState(state, nowMs))) return false;
    this.lastWingSentAt = nowMs;
    return true;
  }

  sendChat(text: string, ch: RadioChannel = 'all'): boolean {
    const clean = String(text ?? '').trim().slice(0, 200);
    if (!clean || !this.inRoom) return false;
    return this.send({ t: 'chat', text: clean, ch, ts: Date.now() });
  }

  /** One-off gameplay event (e.g. wingman hit report `{kind:'hit', data:{enemyId, dmg}}`, to host id). */
  sendGameEvent(kind: string, data?: Record<string, unknown>, to?: string): boolean {
    if (!this.inRoom) return false;
    // Never retain a pose for a later flush. The next flight tick supplies
    // a fresher one. A trickle of other traffic must not starve the referee
    // of positions, so allow a periodic refresh under the existing hard cap.
    const msg: GameEventMsg = { t: 'evt', kind, data };
    if (to) msg.to = to;
    if(kind==='arenaPose'){
      if(this.congested(1024))return false;
      const at=now();
      if(this.congested(0) && data?.id===this.lastArenaId && data?.life===this.lastArenaLife &&
         at-this.lastArenaPoseAt<125)return false;
      if(!this.send(msg))return false;
      this.lastArenaPoseAt=at;
      this.lastArenaId=data?.id;
      this.lastArenaLife=data?.life;
      return true;
    }
    if(kind==='stationFrame' && this.congested())return false;
    return this.send(msg);
  }

  // ----- hot path: receiving -----

  /** Remote wingmen interpolated for this render frame (excludes yourself). */
  getInterpolatedWingmen(nowMs: number = now(), maxAgeMs = 5000): WingmanState[] {
    const out: WingmanState[] = [];
    for (const [id, w] of this.wingmen) {
      if (nowMs - w.buf.lastRecvMs > 5000) { this.wingmen.delete(id); this.emit('wingmanLeft', id); continue; }
      if(nowMs - w.buf.lastRecvMs > maxAgeMs) continue;
      const s = w.buf.sample(nowMs);
      if (s) out.push(s);
    }
    return out;
  }

  /** Host world state interpolated for this render frame (remote crew / wingmen). null until first snapshot. */
  getInterpolatedSnapshot(nowMs: number = now()): WorldSnapshot | null {
    return this.worldBuffer.sample(nowMs);
  }

  /** Newest raw (non-interpolated) host snapshot. */
  getLatestSnapshot(): WorldSnapshot | null {
    return this.latestWorld;
  }

  /**
   * Pilot: latest remote crew inputs, smoothed between packets so remote turret
   * aim and stick motion look silky at 60fps. Seats that are local/AI, or whose
   * remote player went silent (> inputStaleMs), return null.
   */
  getLatestRemoteInputs(nowMs: number = now()): RemoteCrewInputs {
    const res: RemoteCrewInputs = { pilot: null, gunner: null, ops: null };
    const room = this._room;
    if (!room || !this._playerId || (!this.isHost && this.mySeat !== 'wingman')) return res;
    const seats = this.crewSeats(this._playerId);
    for (const role of CREW_ROLES) {
      const holder = seats[role];
      const track = this.seatInputs.get(role);
      if (!holder || holder === this._playerId || !track || track.from !== holder) continue;
      const age = nowMs - track.last.rt;
      if (age > this.opts.inputStaleMs) continue;
      const name = room.players.find((p) => p.id === holder)?.name ?? 'Crew';
      const prev = track.prev;
      // Blend from previous to newest sample across one packet interval.
      const span = prev ? Math.max(16, track.last.rt - prev.rt) : 1;
      const t = prev ? clamp(age / span, 0, 1) : 1;
      if (role === 'pilot' && track.last.pilot) {
        const b = track.last.pilot, a = prev?.pilot ?? b;
        res.pilot = {
          playerId: holder, playerName: name, ageMs: age,
          input: { ...b, pitch: lerp(a.pitch, b.pitch, t), roll: lerp(a.roll, b.roll, t), yaw: lerp(a.yaw, b.yaw, t), throttle: lerp(a.throttle, b.throttle, t) },
        };
      } else if (role === 'gunner' && track.last.gunner) {
        const b = track.last.gunner, a = prev?.gunner ?? b;
        res.gunner = {
          playerId: holder, playerName: name, ageMs: age,
          // Keep trigger and sight on the same sample. Interpolating the
          // first shot from the previous pointer position fires behind a flick.
          input: b.fire || b.altFire ? { ...b } :
            { ...b, aimX: lerp(a.aimX, b.aimX, t), aimY: lerp(a.aimY, b.aimY, t) },
        };
      } else if (role === 'ops' && track.last.ops) {
        res.ops = { playerId: holder, playerName: name, ageMs: age, input: { ...track.last.ops } };
      }
    }
    return res;
  }

  // ----- dispatch -----

  private handle(msg: RelayToClientMsg): void {
    const rt = now();
    switch (msg.t) {
      case 'welcome':
        this._playerId = msg.id;
        if(this.roomProfile){
          if(msg.scoreTicket)this.scoreReturns.set(this.roomProfile,{server:this.serverUrl,code:msg.code,ticket:msg.scoreTicket});
          else this.scoreReturns.delete(this.roomProfile);
        }
        this.emit('welcome', msg);
        break;
      case 'room': {
        this.lostHost=false;
        const prevCode = this._room?.code;
        if (prevCode && prevCode !== msg.code) this.resetRoomState();
        this._room = msg;
        // A room has a fixed deadline. Rounded-up seconds on a roster
        // update must never push the countdown back up or reopen launch.
        const seconds=msg.betaSeconds;
        this.betaDeadline=typeof seconds==='number' && Number.isFinite(seconds)
          ? Math.min(this.betaDeadline??Infinity,now()+Math.max(0,seconds)*1000) : undefined;
        const seats = this.crewSeats(this._playerId ?? '');
        for (const [role, track] of this.seatInputs) {
          if (seats[role] !== track.from) this.seatInputs.delete(role);
        }
        this.setStatus('in_room');
        const present = new Set(msg.players.filter(p=>p.seat==='wingman').map(p=>p.id));
        for (const id of Array.from(this.wingmen.keys())) {
          if (!present.has(id)) { this.wingmen.delete(id); this.emit('wingmanLeft', id); }
        }
        this.emit('room', msg);
        break;
      }
      case 'closed':
        // Removal also ends the right to resume this pilot's score. The
        // socket and its ID remain valid for browsing and joining elsewhere.
        if(this.roomProfile)this.scoreReturns.delete(this.roomProfile);
        this.roomProfile=undefined;
        this.resetRoomState();
        if (this.isConnected) this.setStatus('connected');
        this.emit('roomClosed', msg.reason);
        break;
      case 'error':
        this.log('relay error', msg.code, msg.message);
        this.emit('error', msg);
        break;
      case 'pong': {
        if (!Number.isFinite(msg.ts) || msg.ts < 0 || msg.ts >= rt) break;
        const sample = rt - msg.ts;
        // A delayed pre-background ping is useful for diagnostics only. Re-seed
        // from the first clean reply so a long pause never biases the next shot.
        const fresh = msg.ts >= this.aimValidSince && sample <= 1000 &&
          (typeof document === 'undefined' || !document.hidden);
        this._rttMs = this._rttMs && (!fresh || rt - this.lastAimReply < AIM_RTT_TTL_MS)
          ? lerp(this._rttMs, sample, 0.3) : sample;
        this.lastAimReply = fresh ? rt : -Infinity;
        break;
      }
      case 'snap': {
        const snap = unpackWorldSnapshot(msg);
        // Never interpolate from the final frame of the previous flight.
        if(this.latestWorld?.extra?.flightId!==snap.extra?.flightId){
          this.worldBuffer.reset();
          this.wingmen.clear();
        }else if(snap.extra?.nature==='fire' && snap.extra.fire===undefined && this.latestWorld?.extra?.nature==='fire'){
          // Fire state updates less frequently than positions. Keep the last
          // report available when multiple pose packets arrive in one frame.
          snap.extra.fire=this.latestWorld.extra.fire;
        }
        this.latestWorld = snap;
        this.worldBuffer.push(msg.ts, rt, snap);
        this.emit('snapshot', snap);
        break;
      }
      case 'wing': {
        if (!msg.from || msg.from === this._playerId) break;
        const state = unpackWingmanState(msg);
        let w = this.wingmen.get(msg.from);
        if (!w) {
          w = { buf: new SnapshotBuffer<WingmanState>(lerpWingman, extrapolateWingman, this.opts.maxExtrapolateMs), latest: state };
          this.wingmen.set(msg.from, w);
        }
        // A replacement aircraft starts at a new formation slot. Never interpolate
        // a moving target or a collision path between that slot and the wreck.
        if(w.latest.flightId!==state.flightId || (w.latest.pose.hull<=0)!==(state.pose.hull<=0))w.buf.reset();
        w.latest = state;
        w.buf.push(msg.ts, rt, state);
        this.emit('wingman', state);
        break;
      }
      case 'input': {
        if (!this._playerId || !msg.from || !isCrewRole(msg.role) ||
          this.crewSeats(this._playerId)[msg.role] !== msg.from) break;
        const sample: InputSample = { rt };
        if (msg.role === 'pilot') sample.pilot = unpackPilotInput(msg.p);
        else if (msg.role === 'gunner') sample.gunner = unpackGunnerInput(msg.g);
        else sample.ops = unpackOpsInput(msg.o);
        const track = this.seatInputs.get(msg.role);
        if (track && track.from === msg.from) { track.prev = track.last; track.last = sample; }
        else this.seatInputs.set(msg.role, { from: msg.from, prev: null, last: sample });
        break;
      }
      case 'chat':
        this.emit('chat', msg);
        break;
      case 'evt':
        if(msg.kind==='returnToLobby'){
          if(!this._room || msg.from!==this._room.hostId)return;
          // Keep the roster and connection, but never carry held controls
          // or the previous formation into a second launch.
          this.resetFlightState();
        }
        if(msg.kind==='arenaState' && msg.data && 'packedRows' in msg.data){
          const rows=unpackArenaRows(msg.data.packedRows);
          if(!rows)return;
          delete msg.data.packedRows;
          msg.data.rows=rows;
        }
        this.emit('gameEvent', msg);
        break;
      default:
        break;
    }
    if (this.waiters.length) {
      for (const w of this.waiters.slice()) {
        const v = w.match(msg);
        if (v !== undefined) {
          clearTimeout(w.timer);
          this.waiters = this.waiters.filter((x) => x !== w);
          w.resolve(v);
          // The relay answers each search in socket order. A rapid reopen
          // must wait for its own directory instead of sharing the old one.
          if (msg.t === 'directory') break;
        }
      }
    }
  }
}

function lerpWingman(a: WingmanState, b: WingmanState, t: number): WingmanState {
  return { ...b, pose: lerpPose(a.pose, b.pose, t), turret: lerpTurret(a.turret, b.turret, t) };
}

function extrapolateWingman(w: WingmanState, dtSec: number): WingmanState {
  return { ...w, pose: extrapolatePose(w.pose, dtSec) };
}

/** Shared singleton for convenience (game + lobby UI can both import it). */
export const multiplayer = new MultiplayerClient();
