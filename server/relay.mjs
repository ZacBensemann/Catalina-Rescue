#!/usr/bin/env node
/**
 * MAYDAY: PACIFIC — Zero-dependency RFC 6455 WebSocket Room Relay Server
 *
 * Uses ONLY Node.js built-ins (`node:http` and `node:crypto`).
 * Default port: 5174 (override via PORT env var).
 *
 * Supports:
 *  - 5-digit room codes
 *  - Multi-Crew Mode (Host simulates world @20Hz snapshots; remote crew stream inputs @30Hz)
 *  - Wingman Multi-Ship Mode (Remote players fly escort / second PBY Catalinas @20Hz poses)
 *  - RFC 6455 framing (fragmentation, masking, ping/pong, close)
 *  - REST endpoint `GET /rooms` & `GET /health` with CORS headers
 *
 * Usage:
 *   node server/relay.mjs
 *   PORT=5174 node server/relay.mjs
 */

import {arenaEvent,beforeSeatChange,isArenaMap,settleArenaDeadline,tickArena,updateArenaLoadout} from './arena.mjs';
import {isArenaLivery} from './arena-codec.mjs';
import {isArenaModelId} from './weapons.mjs';
import {leaveVoice,voiceEvent} from './voice.mjs';
import http from 'node:http';
import crypto from 'node:crypto';
import {performance} from 'node:perf_hooks';

const PORT = Number(process.env.PORT) || 5174;
const HOST = process.env.HOST || '0.0.0.0';
const PROTOCOL_VERSION = 1;
const MAX_ROOM_PLAYERS = 16;
const MAX_PAYLOAD_BYTES = 256 * 1024;
const HEARTBEAT_INTERVAL_MS = 15_000;
const CLIENT_TIMEOUT_MS = 35_000;
const BACKPRESSURE_LIMIT_BYTES = 64 * 1024;

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const CREW_ROLES = ['pilot', 'gunner', 'ops'];
const VALID_SEATS = new Set(['pilot', 'gunner', 'ops', 'wingman', 'none']);

// ---------------------------------------------------------------------------
// RFC 6455 WebSocket framing
// ---------------------------------------------------------------------------

const OP_CONT = 0x0;
const OP_TEXT = 0x1;
const OP_BINARY = 0x2;
const OP_CLOSE = 0x8;
const OP_PING = 0x9;
const OP_PONG = 0xa;

function encodeFrame(opcode, payload = Buffer.alloc(0)) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return len > 0 ? Buffer.concat([header, payload]) : header;
}

function sendCloseFrame(socket, code = 1000, reason = '') {
  if (socket.destroyed || !socket.writable) return;
  const reasonBuf = Buffer.from(reason, 'utf8').subarray(0, 123);
  const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
  payload.writeUInt16BE(code, 0);
  reasonBuf.copy(payload, 2);
  try {
    socket.write(encodeFrame(OP_CLOSE, payload));
  } catch {
    // ignore write error on closing socket
  }
}

// A shared cache belongs to exactly one multicast, never to a client or room.
export function writeTextFrame(socket,text,{droppable=false,queueLimit=BACKPRESSURE_LIMIT_BYTES,shared}={}){
  // Honor Node's drain signal independently for each connection. A result,
  // room change or other reliable packet must still pass through immediately.
  if(droppable && (socket.writableNeedDrain || socket.writableLength>=queueLimit))return false;
  const frame=shared?.frame ?? encodeFrame(OP_TEXT,Buffer.from(text,'utf8'));
  if(shared)shared.frame=frame;
  // Count the incoming frame too. Otherwise even one byte under the budget
  // admits another complete old snapshot. Always allow a first frame on an
  // empty queue, including an unusually large roster or wreck update.
  if(droppable && socket.writableLength>0 && socket.writableLength+frame.length>queueLimit)return false;
  socket.write(frame);
  return true;
}

class WsClient {
  constructor(socket, onMessage, onClose) {
    this.id = crypto.randomBytes(6).toString('hex');
    this.socket = socket;
    this.name = 'Crew';
    this.roomCode = null;
    this.seat = 'none';
    this.alive = true;
    this.closed = false;
    this.lastSeen = Date.now();
    this.nextCrewMark = 0;

    this._onMessage = onMessage;
    this._onClose = onClose;
    this._rx = Buffer.alloc(0);
    this._fragOpcode = 0;
    this._fragChunks = [];
    this._fragBytes = 0;

    socket.setNoDelay(true);
    socket.on('data', (chunk) => this._handleData(chunk));
    socket.on('error', () => this.terminate());
    socket.on('end', () => this.terminate());
    socket.on('close', () => this.terminate());
  }

  sendJson(obj, { droppable = false } = {}) {
    if (this.closed || this.socket.destroyed || !this.socket.writable) return false;
    if (droppable && this.socket.writableLength > BACKPRESSURE_LIMIT_BYTES) return false;
    try {
      const payload = Buffer.from(JSON.stringify(obj), 'utf8');
      this.socket.write(encodeFrame(OP_TEXT, payload));
      return true;
    } catch {
      this.terminate();
      return false;
    }
  }

  sendRawText(text, options) {
    if (this.closed || this.socket.destroyed || !this.socket.writable) return false;
    try {
      return writeTextFrame(this.socket,text,options);
    } catch {
      this.terminate();
      return false;
    }
  }

  ping() {
    if (this.closed || this.socket.destroyed || !this.socket.writable) return;
    try {
      this.socket.write(encodeFrame(OP_PING, Buffer.from('mp', 'utf8')));
    } catch {
      this.terminate();
    }
  }

  close(code = 1000, reason = '') {
    if (this.closed) return;
    sendCloseFrame(this.socket, code, reason);
    this.terminate();
  }

  terminate() {
    if (this.closed) return;
    this.closed = true;
    this._rx = Buffer.alloc(0);
    this._fragChunks = [];
    try {
      this.socket.destroy();
    } catch {
      // ignore
    }
    this._onClose(this);
  }

  _handleData(chunk) {
    if (this.closed) return;
    this.lastSeen = Date.now();
    this.alive = true;
    this._rx = this._rx.length === 0 ? chunk : Buffer.concat([this._rx, chunk]);

    while (this._rx.length >= 2) {
      const b0 = this._rx[0];
      const b1 = this._rx[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this._rx.length < 4) return;
        payloadLen = this._rx.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this._rx.length < 10) return;
        const bigLen = this._rx.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_PAYLOAD_BYTES)) {
          this.close(1009, 'payload_too_large');
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_PAYLOAD_BYTES) {
        this.close(1009, 'payload_too_large');
        return;
      }

      const maskLen = masked ? 4 : 0;
      const frameLen = offset + maskLen + payloadLen;
      if (this._rx.length < frameLen) return;

      let payload;
      if (masked) {
        const m0 = this._rx[offset];
        const m1 = this._rx[offset + 1];
        const m2 = this._rx[offset + 2];
        const m3 = this._rx[offset + 3];
        const dataStart = offset + 4;
        payload = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          const m = (i & 3) === 0 ? m0 : (i & 3) === 1 ? m1 : (i & 3) === 2 ? m2 : m3;
          payload[i] = this._rx[dataStart + i] ^ m;
        }
      } else {
        // RFC 6455 §5.1 requires client frames to be masked; tolerate unmasked for local tooling
        payload = this._rx.subarray(offset, offset + payloadLen);
      }

      this._rx = frameLen === this._rx.length ? Buffer.alloc(0) : this._rx.subarray(frameLen);

      // Control frames (opcode >= 0x8) may appear in the middle of fragmented messages
      if (opcode === OP_CLOSE) {
        sendCloseFrame(this.socket, 1000, 'bye');
        this.terminate();
        return;
      }
      if (opcode === OP_PING) {
        if (!this.socket.destroyed && this.socket.writable) {
          try {
            this.socket.write(encodeFrame(OP_PONG, payload.subarray(0, 125)));
          } catch {
            this.terminate();
            return;
          }
        }
        continue;
      }
      if (opcode === OP_PONG) {
        this.alive = true;
        continue;
      }

      // Data frames
      if (opcode === OP_TEXT || opcode === OP_BINARY) {
        if (fin) {
          if (opcode === OP_TEXT) this._onMessage(this, payload.toString('utf8'));
        } else {
          this._fragOpcode = opcode;
          this._fragChunks = [payload];
          this._fragBytes = payload.length;
        }
      } else if (opcode === OP_CONT) {
        if (this._fragOpcode === 0) {
          this.close(1002, 'unexpected_continuation');
          return;
        }
        this._fragBytes += payload.length;
        if (this._fragBytes > MAX_PAYLOAD_BYTES) {
          this.close(1009, 'payload_too_large');
          return;
        }
        this._fragChunks.push(payload);
        if (fin) {
          const full = Buffer.concat(this._fragChunks);
          const op = this._fragOpcode;
          this._fragOpcode = 0;
          this._fragChunks = [];
          this._fragBytes = 0;
          if (op === OP_TEXT) this._onMessage(this, full.toString('utf8'));
        }
      } else {
        this.close(1002, 'unsupported_opcode');
        return;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Room management
// ---------------------------------------------------------------------------

/** @type {Map<string, WsClient>} */
const clients = new Map();

/**
 * @typedef {{
 *   code: string,
 *   mode: 'multi_crew' | 'wingman',
 *   hostId: string,
 *   locked: boolean,
 *   listing?: string,
 *   preview?: {mode:string,map:string},
 *   createdAt: number,
 *   betaEndsAt?: number,
 *   arenaClock: ReturnType<typeof createArenaClock>,
 *   players: Map<string, WsClient>,
 *   scoreReturns: Map<string, string>,
 *   seats: { pilot: string | null, gunner: string | null, ops: string | null }
 * }} Room
 */

/** @type {Map<string, Room>} */
const rooms = new Map();
/** @type {Map<string, Room>} */
const listings = new Map();

function unpublish(room) {
  if (!room.listing) return;
  listings.delete(room.listing);
  room.listing = undefined;
}

// Browsing and joining evaluate the same live conditions. A directory
// result can be stale by the time the pilot clicks Join.
function available(room, client) {
  return room?.listing && room.arenaClock === client.arenaClock && !room.locked && !room.alpineDebrief &&
    room.players.size < MAX_ROOM_PLAYERS && betaSeconds(room.betaEndsAt) !== 0;
}

// Only known menu IDs can appear in a public listing. The full flight plan
// contains player-specific details that belong inside the room.
const publicModes=new Map(Object.entries({
  arena:'ffa',teams:'teams',quick:'quick',control:'control',hop:'rotating',flags:'flags',
  duel:'duel',series:'series',coop:'coop',formation:'free',free:'free',deck:'deck',
  naval:'naval',breakwater:'breakwater',coastal:'coastal','coop-coastal':'coastal','coop-custom':'rescue',
  blackout:'blackout','coop-blackout':'blackout',
  'coop-volcano':'volcano','coop-fire':'fire','coop-tag':'tag','coop-canyon':'canyon'
}));
function publicDirectory(client) {
  const results = [];
  for (const room of listings.values()) {
    if (!available(room, client)) continue;
    const arena = room.arena;
    const active = !!arena && !arena.winner || !!room.alpineFlight || !!room.wanakaTag;
    const summary = { listing: room.listing, players: room.players.size, capacity: MAX_ROOM_PLAYERS, active };
    // Never forward arbitrary flight plans, player names, codes or identifiers.
    if (room.wanakaTag) {
      summary.map='wanaka';
      summary.mode='tag';
    } else if (room.alpineFlight) {
      summary.map=room.milford?'milford':room.wanaka?'wanaka':'queenstown';
      summary.mode=room.fjord?'fjord':room.alpineRescue?'alpine':'free';
    } else if (active && isArenaMap(arena.map)) {
      const rules = arena.settings;
      // Listings show the actual scenery. The arena keeps its Pacific
      // fallback ID for older launch protocols.
      summary.map = arena.wanaka ? 'wanaka' : arena.queenstown ? 'queenstown' : arena.tasmanArena ? 'tasman' : arena.map;
      summary.mode = rules.quickPlay ? 'quick' : rules.flags ? 'flags' :
        rules.rotating ? 'rotating' : rules.control ? 'control' : rules.teams ? 'teams' : 'ffa';
    }
    if(!active && room.preview)Object.assign(summary,room.preview);
    if(summary.mode==='canyon'){
      summary.capacity=Math.min(summary.capacity,12);
      if(summary.players>=summary.capacity)continue;
    }
    results.push(summary);
  }
  return results;
}

function betaSeconds(endsAt) {
  if (endsAt === undefined) return undefined;
  return Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
}

function sanitizeName(name) {
  const s = typeof name === 'string' ? name.trim().replace(/[\r\n\t]/g, ' ') : '';
  return (s || 'Aviator').slice(0, 20);
}

function normalizeCode(code) {
  const digits = String(code ?? '').trim();
  return /^[0-9]{5}$/.test(digits) ? digits : '';
}

function generateRoomCode() {
  let code;
  do {
    code = String(crypto.randomInt(10000,100000));
  } while (rooms.has(code));
  return code;
}

function isArenaPilot(room, player) {
  return player.seat === 'wingman' || (player.seat === 'pilot' && player.id === room.hostId);
}

// Alpine flights retain the lagoon wire map. Every client must know the
// selected scenery, even when both regions support the same aircraft.
function alpineCapabilities(client,msg) {
  client.milford = msg.milford === true && msg.alpineFlight === true;
  client.fjord = client.milford && msg.fjord === true;
  client.wanaka = msg.wanaka === true && msg.alpineFlight === true;
  client.wanakaBattle = client.wanaka && msg.wanakaBattle === true;
  client.queenstown = msg.queenstown === true;
  client.alpineFlight = client.queenstown && msg.alpineFlight === true;
  client.alpineRescue = client.alpineFlight && msg.alpineRescue === true;
}
function missingSceneryCapability(room, capability='queenstown') {
  for (const p of room.players.values()) if (!p[capability]) return true;
  return false;
}
const rescuePhases=new Set(['search','approach','pickup','saved','lost']);
function validAlpineRescue(x) {
  const r=x.alpineRescue;
  return x.alpineFlight===true && x.alpineModel==='catalina' &&
    Number.isInteger(r?.routeIndex) && r.routeIndex>=0 && r.routeIndex<=2 &&
    typeof r.practice==='boolean' && rescuePhases.has(r.phase);
}
function validMilfordFlight(x) {
  if (x.alpineFlight!==true || x.alpineRescue!==undefined || x.duelist || x.volcano ||
      x.carrierStart || x.skydive || x.breakwater || x.airTag) return false;
  if (x.alpineModel!=='cessna' && x.alpineModel!=='mitchell' && !isArenaModelId(x.alpineModel))return false;
  if (x.alpineStart!=='air' && x.alpineStart!=='cold' && x.alpineStart!=='runway')return false;
  return x.alpineSpawn===undefined || (x.alpineStart==='air' &&
    (x.alpineSpawn==='bay' || x.alpineSpawn==='peaks' || x.alpineSpawn==='falls'));
}
const pursuitPhases=new Set(['recon','escape','safe','lost']);
function validPursuit(x){
  const f=x.fjord;
  if(x.milford!==true || x.alpineModel!=='corsair' || x.alpineStart!=='air' ||
      x.alpineSpawn!==undefined || x.milfordQueue!==undefined || !pursuitPhases.has(f?.phase))return false;
  // The route engine checks the exact waypoint count. Keep malformed snapshots
  // from activating a compatibility lock or being multiplied across a room.
  return Number.isInteger(f.routeIndex) && f.routeIndex>=0 && f.routeIndex<=2 &&
    Number.isInteger(f.point) && f.point>=0 && f.point<32 &&
    Number.isFinite(f.seconds) && f.seconds>=0 && f.seconds<=360 &&
    Number.isInteger(f.score) && f.score>=0 &&
    Number.isFinite(f.lock) && f.lock>=0 && f.lock<=1 &&
    (f.lock>0 ? typeof f.lockTarget==='string' && f.lockTarget.length>0 && f.lockTarget.length<=128 : f.lockTarget===undefined) &&
    (f.reason===undefined || f.reason==='timeout' || f.reason==='tagged') &&
    (f.point===0 ? (f.phase==='recon' || f.phase==='lost') : f.phase!=='recon') &&
    Array.isArray(f.hunters) && f.hunters.length===(f.point===0?0:2) &&
    f.hunters.every(h=>Number.isFinite(h?.x) && Number.isFinite(h.y) && Number.isFinite(h.z) &&
      Number.isFinite(h.heading) && Number.isFinite(h.pitch) && Number.isFinite(h.bank));
}
function clearScenery(room){
  room.fjord=room.milford=room.wanaka=room.queenstownTag=room.wanakaTag=false;
  room.alpineRescue=room.alpineDebrief=room.alpineFlight=false;
  room.sceneryWarning=false;
}
const refreshQueenstown='Refresh the game on every device before flying Queenstown.';
const refreshWanaka='Refresh the game on every device before flying Wānaka.';
const refreshMilford='Refresh the game on every device before flying Milford Sound.';
const refreshFjord='Refresh the game on every device before flying Fjord Pursuit.';

function serializeRoomState(room) {
  const players = [];
  for (const p of room.players.values()) {
    players.push({
      id: p.id,
      scoreId: p.scoreId,
      name: p.name,
      seat: p.seat,
      host: p.id === room.hostId,
      aircraftId: p.aircraftId,
      ready: p.id===room.hostId || !!p.ready,
      mapVote: p.mapVote,
      wingKit: p.seat==='wingman' ? p.wingKit ?? 'standard' : undefined,
      arenaLoadout: isArenaPilot(room, p) ? p.arenaLoadout : undefined,
    });
  }
  return {
    t: 'room',
    code: room.code,
    mode: room.mode,
    hostId: room.hostId,
    locked: room.locked,
    listed: !!room.listing,
    queenstownBlocked: room.players.get(room.hostId)?.queenstown && missingSceneryCapability(room) || undefined,
    wanakaBlocked: room.players.get(room.hostId)?.wanaka && missingSceneryCapability(room,'wanaka') || undefined,
    wanakaBattleBlocked: room.players.get(room.hostId)?.wanakaBattle && missingSceneryCapability(room,'wanakaBattle') || undefined,
    milfordBlocked: room.players.get(room.hostId)?.milford && missingSceneryCapability(room,'milford') || undefined,
    fjordBlocked: room.players.get(room.hostId)?.fjord && missingSceneryCapability(room,'fjord') || undefined,
    alpineFlightBlocked: room.players.get(room.hostId)?.alpineFlight && missingSceneryCapability(room,'alpineFlight') || undefined,
    alpineRescueBlocked: room.players.get(room.hostId)?.alpineRescue && missingSceneryCapability(room,'alpineRescue') || undefined,
    betaSeconds: betaSeconds(room.betaEndsAt),
    maxPlayers: MAX_ROOM_PLAYERS,
    players,
    seats: { ...room.seats },
  };
}

function getRoomSummaries() {
  const list = [];
  for (const room of rooms.values()) {
    if (room.locked) continue;
    const host = room.players.get(room.hostId);
    const openSeats = CREW_ROLES.filter((r) => room.seats[r] === null);
    list.push({
      code: room.code,
      mode: room.mode,
      hostName: host ? host.name : 'Host',
      players: room.players.size,
      maxPlayers: MAX_ROOM_PLAYERS,
      openSeats,
      createdAt: room.createdAt,
      betaSeconds: betaSeconds(room.betaEndsAt),
    });
  }
  list.sort((a, b) => b.createdAt - a.createdAt);
  return list;
}

function broadcastRoomState(room) {
  const raw = JSON.stringify(serializeRoomState(room));
  for (const p of room.players.values()) {
    p.sendRawText(raw);
  }
}

function clearClientSeats(room, clientId) {
  // Losing a wing pilot releases their passengers to the seat picker.
  for (const player of room.players.values()) {
    if (player.aircraftId === clientId) {
      player.seat = 'none';
      player.arenaLoadout = undefined;
      player.ready = false;
      player.aircraftId = undefined;
    }
  }
  for (const r of CREW_ROLES) {
    if (room.seats[r] === clientId) room.seats[r] = null;
  }
}

function leaveCurrentRoom(client, reason = 'host_left') {
  if (!client.roomCode) return;
  const code = client.roomCode;
  const room = rooms.get(code);
  if (room) beforeSeatChange(room,client);
  client.roomCode = null;
  client.mapVote = undefined;
  client.wingKit = undefined;
  client.arenaLoadout = undefined;
  client.aircraftId = undefined;
  client.seat = 'none';
  if (!room) return;

  // Only a departed player's private ticket can restore their scoreboard row.
  // This never restores a seat, connection identity or room access.
  if(client.scoreTicket && client.scoreId){
    room.scoreReturns.set(client.scoreTicket,client.scoreId);
    if(room.scoreReturns.size>64)room.scoreReturns.delete(room.scoreReturns.keys().next().value);
    client.scoreTicket=client.scoreId=undefined;
  }
  leaveVoice(room,client);
  room.players.delete(client.id);
  clearClientSeats(room, client.id);
  // The original host's choice must not survive a promotion or room closure.
  if (room.hostId === client.id || room.players.size === 0) unpublish(room);

  // Only the relay-owned arena can outlive the original lead. Promote the
  // longest-connected ready wing pilot in place, preserving their life,
  // scoreboard row and anyone already seated on their aircraft.
  if (room.hostId === client.id && room.arena) {
    const next = [...room.players.values()].find(p => p.seat === 'wingman' && p.ready);
    if (next) {
      room.preview=undefined;
      room.hostId = next.id;
      next.seat = 'pilot';
      room.seats = { pilot: next.id, gunner: null, ops: null };
      for (const p of room.players.values()) {
        if (p.aircraftId === next.id && (p.seat === 'gunner' || p.seat === 'ops')) {
          room.seats[p.seat] = p.id;
        }
      }
      log(`Room ${code} transferred to ${next.id}`);
    }
  }

  if (room.hostId === client.id || room.players.size === 0) {
    const closedMsg = JSON.stringify({ t: 'closed', reason });
    for (const p of room.players.values()) {
      p.roomCode = null;
      p.mapVote = undefined;
      p.wingKit = undefined;
      p.arenaLoadout = undefined;
      p.aircraftId = undefined;
      p.seat = 'none';
      p.sendRawText(closedMsg);
    }
    rooms.delete(code);
    room.arenaClock.remove(room);
    log(`Room ${code} closed (${reason})`);
  } else {
    broadcastRoomState(room);
  }
}

function sendError(client, code, message) {
  client.sendJson({ t: 'error', code, message });
}

// ---------------------------------------------------------------------------
// Message dispatcher
// ---------------------------------------------------------------------------

function handleMessage(client, rawText) {
  let msg;
  try {
    msg = JSON.parse(rawText);
  } catch {
    return;
  }
  if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;

  // Check before leaving the current room. Existing pilots can still read
  // the final standings and talk to their crew during the shutdown grace period.
  if ((msg.t === 'host' || msg.t === 'join') && betaSeconds(client.betaEndsAt) === 0) {
    sendError(client, 'BETA_ENDED', 'This beta session has ended. Try again in a minute or fly solo.');
    return;
  }

  switch (msg.t) {
    case 'ping': {
      client.sendJson({ t: 'pong', ts: typeof msg.ts === 'number' ? msg.ts : 0, st: Date.now() });
      return;
    }

    case 'list': {
      client.sendJson({ t: 'rooms', rooms: client.hosted ? [] : getRoomSummaries() });
      return;
    }

    case 'browse': {
      client.sendJson({ t: 'directory', rooms: publicDirectory(client) }, { droppable: true });
      return;
    }

    case 'publish': {
      const room = rooms.get(client.roomCode);
      if (!room || room.hostId !== client.id || typeof msg.listed !== 'boolean') {
        sendError(client, 'HOST_ONLY', 'Only the pilot hosting this room can change access.');
        return;
      }
      if (msg.listed && room.locked) {
        sendError(client, 'ROOM_LOCKED', 'Unlock the room before listing it.');
        return;
      }
      if (!!room.listing === msg.listed) {
        client.sendJson(serializeRoomState(room));
        return;
      }
      if (msg.listed) {
        room.listing = crypto.randomBytes(16).toString('hex');
        listings.set(room.listing, room);
      } else unpublish(room);
      broadcastRoomState(room);
      return;
    }

    case 'host': {
      leaveCurrentRoom(client, 'host_left');
      const mode = msg.mode === 'wingman' ? 'wingman' : 'multi_crew';
      const code = generateRoomCode();
      client.name = sanitizeName(msg.name);
      client.roomCode = code;
      client.arenaCodec = msg.arenaCodec===2 || msg.arenaCodec===1 ? msg.arenaCodec : 0;
      alpineCapabilities(client,msg);
      client.seat = 'pilot';
      // A lead can rejoin as a wingman after an arena host transfer.
      client.scoreId=client.id;
      client.scoreTicket=crypto.randomBytes(24).toString('hex');

      /** @type {Room} */
      const room = {
        code,
        mode,
        hostId: client.id,
        locked: false,
        createdAt: Date.now(),
        betaEndsAt: client.betaEndsAt,
        arenaClock: client.arenaClock,
        players: new Map([[client.id, client]]),
        scoreReturns: new Map(),
        seats: { pilot: client.id, gunner: null, ops: null },
      };
      rooms.set(code, room);
      client.sendJson({ t: 'welcome', id: client.id, code, scoreTicket:client.scoreTicket, host: true, v: PROTOCOL_VERSION });
      broadcastRoomState(room);
      log(`Room ${code} hosted by "${client.name}" (${mode})`);
      return;
    }

    case 'remove': {
      const room = rooms.get(client.roomCode);
      if (!room || room.hostId !== client.id || room.players.get(client.id) !== client) {
        sendError(client, 'HOST_ONLY', 'Only the pilot hosting this room can remove a player.');
        return;
      }
      const target = room.players.get(msg.playerId);
      if (typeof msg.playerId !== 'string' || !target || target === client || target.roomCode !== room.code ||
          (msg.lock !== undefined && typeof msg.lock !== 'boolean') ||
          Object.keys(msg).some(key => key !== 't' && key !== 'playerId' && key !== 'lock')) {
        sendError(client, 'INVALID_REMOVE', 'Select another player in this room.');
        return;
      }
      // One roster broadcast includes both the departure and the access change.
      if (msg.lock === true) {
        room.locked = true;
        unpublish(room);
      }
      leaveCurrentRoom(target);
      target.sendJson({ t: 'closed', reason: 'removed' });
      return;
    }

    case 'lock': {
      const room = rooms.get(client.roomCode);
      if (!room || room.hostId !== client.id || typeof msg.locked !== 'boolean') {
        sendError(client, 'HOST_ONLY', 'Only the pilot hosting this room can change access.');
        return;
      }
      if (room.locked !== msg.locked) {
        room.locked = msg.locked;
        if (room.locked) unpublish(room);
        broadcastRoomState(room);
      }
      return;
    }

    case 'join': {
      if (client.hosted) {
        const now = Date.now();
        client.joinAttempts = client.joinAttempts.filter(time => now - time < 30000);
        if (client.joinAttempts.length >= 8) {
          sendError(client, 'JOIN_LIMIT', 'Too many attempts. Wait 30 seconds before retrying.');
          return;
        }
        client.joinAttempts.push(now);
      }
      const byListing = Object.hasOwn(msg, 'listing');
      const room = byListing ? listings.get(msg.listing) : rooms.get(normalizeCode(msg.code));
      if (byListing && !available(room, client)) {
        sendError(client, 'ROOM_NOT_FOUND', 'This public room is no longer available.');
        return;
      }
      if (!room) {
        sendError(client, 'ROOM_NOT_FOUND', `Room ${normalizeCode(msg.code) || '?????'} does not exist.`);
        return;
      }
      const code = room.code;
      if (room.locked && !room.players.has(client.id)) {
        sendError(client, 'ROOM_LOCKED', 'Room locked. Ask the pilot to unlock it, then retry.');
        return;
      }
      if (client.roomCode !== code && room.players.size >= MAX_ROOM_PLAYERS) {
        sendError(client, 'ROOM_FULL', `Room ${code} is full (${MAX_ROOM_PLAYERS}/${MAX_ROOM_PLAYERS}).`);
        return;
      }

      if (room.players.has(client.id)) {
        client.sendJson(serializeRoomState(room));
        return;
      }
      if(room.fjord && msg.fjord!==true){
        sendError(client,'NOT_READY',refreshFjord);
        return;
      }
      if(room.milford && (msg.milford!==true || msg.alpineFlight!==true)){
        sendError(client,'NOT_READY',refreshMilford);
        return;
      }
      const wanakaBattle=room.arena?.wanaka || room.wanakaTag;
      if ((room.wanaka || wanakaBattle) && (msg.wanaka !== true || msg.alpineFlight !== true ||
          (wanakaBattle && msg.wanakaBattle !== true))) {
        sendError(client,'NOT_READY',refreshWanaka);
        return;
      }
      if (((room.arena?.queenstown || room.queenstownTag) && msg.queenstown !== true) ||
          (room.alpineFlight && !room.wanaka && !room.milford && (msg.queenstown !== true || msg.alpineFlight !== true)) ||
          (room.alpineRescue && msg.alpineRescue !== true)) {
        sendError(client,'NOT_READY',refreshQueenstown);
        return;
      }
      leaveCurrentRoom(client, 'host_left');
      client.name = sanitizeName(msg.name);
      client.roomCode = code;
      client.arenaCodec = msg.arenaCodec===2 || msg.arenaCodec===1 ? msg.arenaCodec : 0;
      alpineCapabilities(client,msg);
      client.ready = false;

      const previous=room.scoreReturns.get(msg.scoreTicket);
      if(previous)room.scoreReturns.delete(msg.scoreTicket);
      client.scoreId=previous ?? crypto.randomBytes(12).toString('hex');
      client.scoreTicket=crypto.randomBytes(24).toString('hex');

      if (room.mode === 'wingman') {
        client.seat = 'wingman';
      } else if (byListing) {
        // A visitor browsing public flights chooses a crew station explicitly.
        client.seat = 'none';
      } else {
        // Auto-seat into first available crew role (gunner -> ops -> pilot -> none)
        const preferred = ['gunner', 'ops', 'pilot'];
        const open = preferred.find((r) => room.seats[r] === null);
        if (open) {
          room.seats[open] = client.id;
          client.aircraftId = room.hostId;
          client.seat = open;
        } else {
          client.seat = 'none';
        }
      }

      room.players.set(client.id, client);
      client.sendJson({ t: 'welcome', id: client.id, code, scoreTicket:client.scoreTicket, host: false, v: PROTOCOL_VERSION });
      broadcastRoomState(room);
      log(`"${client.name}" joined ${code} as ${client.seat} (${room.players.size}/${MAX_ROOM_PLAYERS})`);
      return;
    }

    case 'leave': {
      leaveCurrentRoom(client, 'host_left');
      return;
    }

    case 'rename': {
      const room=rooms.get(client.roomCode);
      if(!room || typeof msg.name!=='string' || !msg.name.trim())return;
      const name=sanitizeName(msg.name);
      if(client.name!==name){
        settleArenaDeadline(room);
        client.name=name;
        broadcastRoomState(room);
      }
      return;
    }

    case 'wingKit': {
      const room=rooms.get(client.roomCode);
      if(!room || room.players.get(client.id)!==client || client.seat!=='wingman' ||
        !['standard','gunship','scout'].includes(msg.kit))return;
      if((client.wingKit ?? 'standard')!==msg.kit){
        client.wingKit=msg.kit;
        broadcastRoomState(room);
      }
      return;
    }

    case 'arenaLoadout': {
      const room = rooms.get(client.roomCode);
      if (!room || room.players.get(client.id) !== client || !isArenaPilot(room, client)) return;
      // Ordinary results stay in the room while pilots prepare the next flight.
      if (room.arena && (!room.arena.winner || room.arena.settings.quickPlay)) return;
      if (updateArenaLoadout(client,msg)) broadcastRoomState(room);
      return;
    }

    case 'voteMap': {
      const room=rooms.get(client.roomCode);
      if(!room || !room.players.has(client.id) ||
        (msg.map!==null && !isArenaMap(msg.map)))return;
      const vote=msg.map ?? undefined;
      if(client.mapVote!==vote){
        client.mapVote=vote;
        broadcastRoomState(room);
      }
      return;
    }

    case 'ready': {
      const room=rooms.get(client.roomCode);
      if(!room || client.id===room.hostId || client.seat==='none' || typeof msg.ready!=='boolean')return;
      if(client.ready!==msg.ready){
        beforeSeatChange(room,client);
        client.ready=msg.ready;
        broadcastRoomState(room);
      }
      return;
    }

    case 'claim': {
      const room = client.roomCode ? rooms.get(client.roomCode) : null;
      if (!room) {
        sendError(client, 'NOT_IN_ROOM', 'Join a room before claiming a seat.');
        return;
      }
      const role = msg.role;
      if (!VALID_SEATS.has(role)) {
        sendError(client, 'INVALID_SEAT', `Unknown seat "${String(role)}".`);
        return;
      }
      if (client.id === room.hostId || role === 'pilot') {
        sendError(client, 'HOST_PILOT', 'The lead pilot stays in the host seat.');
        return;
      }
      const aircraftId = CREW_ROLES.includes(role) ? msg.aircraftId ?? room.hostId : undefined;
      if (aircraftId !== undefined) {
        const pilot = room.players.get(aircraftId);
        if (!pilot || pilot === client || (pilot.id !== room.hostId && pilot.seat !== 'wingman')) {
          sendError(client, 'NO_AIRCRAFT', 'Choose an active aircraft.');
          return;
        }
        for (const other of room.players.values()) {
          if (other !== client && other.aircraftId === aircraftId && other.seat === role) {
            sendError(client, 'SEAT_TAKEN', 'That seat is already occupied.');
            return;
          }
        }
      }
      if (client.seat !== role || client.aircraftId !== aircraftId) {
        beforeSeatChange(room,client);
        clearClientSeats(room, client.id);
        client.ready = role!=='none';
        client.aircraftId = aircraftId;
        client.seat = role;
        client.arenaLoadout = undefined;
        if (aircraftId === room.hostId) room.seats[role] = client.id;
      }
      broadcastRoomState(room);
      return;
    }

    case 'input': {
      const room = client.roomCode ? rooms.get(client.roomCode) : null;
      if (!room || client.id === room.hostId) return;
      if (!CREW_ROLES.includes(client.seat)) return;
      const host = room.players.get(client.aircraftId);
      if (!host) return;
      msg.from = client.id;
      msg.role = client.seat;
      host.sendJson(msg, { droppable: true });
      return;
    }

    case 'snap': {
      const room = client.roomCode ? rooms.get(client.roomCode) : null;
      if (!room || client.id !== room.hostId) return;
      const free=msg.x?.alpineFlight === true;
      const rescue=msg.x?.alpineRescue!==undefined;
      const wanaka=msg.x?.wanaka === true;
      const milford=msg.x?.milford === true;
      const fjord=msg.x?.fjord!==undefined;
      if(fjord && !validPursuit(msg.x))return;
      const queenstown=msg.x?.queenstown === true;
      const queue=msg.x?.milfordQueue;
      if(queue!==undefined && (!milford || !Number.isInteger(queue) || queue<5 || queue>15))return;
      if(rescue && !validAlpineRescue(msg.x))return;
      if (queenstown || free || wanaka || milford) {
        const x=msg.x;
        if (x.map!=='lagoon' || Number(milford)+Number(wanaka)+Number(queenstown)!==1)return;
        if (milford && !validMilfordFlight(x))return;
        if (!milford && x.alpineSpawn==='falls')return;
        if (wanaka && (room.arena || rescue || x.sortie!=='free' || (x.alpineSpawn!==undefined &&
            x.alpineSpawn!=='bay' && x.alpineSpawn!=='peaks' && x.alpineSpawn!=='hawea')))return;
        if (!wanaka && x.alpineSpawn==='hawea')return;
        if (free ? (x.sortie!=='free' || x.nature!=null || x.tasmanArena || room.arena)
                 : (x.tasmanArena!==true || x.nature!=='tag')) return;
        const capability=fjord?'fjord':milford?'milford':wanaka ? (free?'wanaka':'wanakaBattle') :
          rescue?'alpineRescue':free?'alpineFlight':'queenstown';
        if (missingSceneryCapability(room,capability)) {
          const warning=fjord?refreshFjord:milford?refreshMilford:wanaka?refreshWanaka:refreshQueenstown;
          if (room.sceneryWarning!==warning) sendError(client,'NOT_READY',warning);
          room.sceneryWarning=warning;
          return;
        }
      }
      room.queenstownTag=!free && queenstown;
      room.wanakaTag=!free && wanaka;
      room.alpineFlight=free;
      room.wanaka=free && wanaka;
      room.milford=milford;
      room.fjord=fjord;
      room.alpineRescue=rescue;
      // Keep existing wings and the terrain guard through the result screen,
      // but don't advertise an ended flight or admit a stale public listing.
      room.alpineDebrief=(free || room.wanakaTag) && (msg.m?.[0]===1 || msg.m?.[0]===2 ||
        (fjord && (msg.x.fjord.phase==='safe' || msg.x.fjord.phase==='lost')) ||
        (rescue && (msg.x.alpineRescue.phase==='saved' || msg.x.alpineRescue.phase==='lost')));
      room.sceneryWarning=false;
      if (room.players.size < 2) return;
      if (msg.x?.livery !== undefined && !isArenaLivery(msg.x.livery)) {
        delete msg.x.livery;
        rawText = JSON.stringify(msg);
      }
      for (const p of room.players.values()) {
        // Controller phones receive the compact instruments event at 5 Hz.
        // Send formation data only to devices rendering the 3D scene.
        if (msg.x?.sortie && p.seat !== 'wingman') continue;
        if (p.id !== client.id) p.sendRawText(rawText, { droppable: true });
      }
      return;
    }

    case 'wing': {
      if (client.seat !== 'wingman') return;
      const room = client.roomCode ? rooms.get(client.roomCode) : null;
      if (!room || room.players.size < 2) return;
      if (msg.livery !== undefined && !isArenaLivery(msg.livery)) delete msg.livery;
      msg.from = client.id;
      const out = JSON.stringify(msg);
      for (const p of room.players.values()) {
        if (p.id !== room.hostId && p.seat !== 'wingman') continue;
        if (p.id !== client.id) p.sendRawText(out, { droppable: true });
      }
      return;
    }

    case 'chat': {
      const room = client.roomCode ? rooms.get(client.roomCode) : null;
      if (!room) return;
      const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 200) : '';
      if (!text) return;
      const out = JSON.stringify({
        t: 'chat',
        text,
        ch: msg.ch === 'crew' ? 'crew' : 'all',
        ts: Date.now(),
        from: client.id,
        name: client.name,
      });
      for (const p of room.players.values()) {
        p.sendRawText(out);
      }
      return;
    }

    case 'evt': {
      const room = client.roomCode ? rooms.get(client.roomCode) : null;
      if (!room) return;
      if(voiceEvent(room,client,msg))return;
      if(msg.kind==='flightPlan' && (msg.data?.choice==='coop-fjord' || msg.data?.fjord===true ||
         msg.data?.choice==='coop-milford' || msg.data?.milford===true || msg.data?.map==='milford')){
        const plan=msg.data;
        const pursuit=plan.choice==='coop-fjord';
        if(room.hostId!==client.id || (pursuit?plan.fjord!==true:plan.choice!=='coop-milford' || plan.fjord) || plan.map!=='milford' ||
           plan.milford!==true || plan.queenstown || plan.wanaka || plan.alpineRescue || plan.tasmanArena ||
           plan.selectable!==false || plan.wingMode!=='locked')return;
        if(pursuit && plan.fields && (plan.fields['nz-plane']!=='corsair' || plan.fields['nz-start']!=='air' ||
            !['0','1','2'].includes(plan.fields['fjord-route'])))return;
        room.preview={mode:pursuit?'fjord':'free',map:'milford'};
      } else if(msg.kind==='flightPlan' && msg.data?.wanaka===true && msg.data.tasmanArena===true){
        const plan=msg.data,mode=publicModes.get(plan.choice);
        if(room.hostId!==client.id || plan.map!=='lagoon' || plan.queenstown || plan.alpineRescue ||
           plan.alpineFlight || (mode!=='ffa' && mode!=='teams' && mode!=='tag'))return;
        room.preview={mode,map:'wanaka'};
      } else if(msg.kind==='flightPlan' && (msg.data?.choice==='coop-wanaka' || msg.data?.wanaka===true || msg.data?.map==='wanaka')){
        const plan=msg.data;
        if(room.hostId!==client.id || plan.choice!=='coop-wanaka' || plan.map!=='wanaka' ||
           plan.wanaka!==true || plan.queenstown || plan.alpineRescue || plan.tasmanArena ||
           plan.selectable!==false || plan.wingMode!=='locked')return;
        room.preview={mode:'free',map:'wanaka'};
      } else if(msg.kind==='flightPlan' && (msg.data?.choice==='coop-queenstown' || msg.data?.choice==='coop-alpine')){
        const plan=msg.data;
        if(room.hostId!==client.id || plan.map!=='queenstown' || plan.queenstown!==true ||
           plan.selectable!==false || plan.wingMode!=='locked' || plan.tasmanArena)return;
        room.preview={mode:plan.choice==='coop-alpine'?'alpine':'free',map:'queenstown'};
      } else if(msg.kind==='flightPlan' && room.hostId===client.id){
        const mode=publicModes.get(msg.data?.choice);
        const tasman=msg.data?.tasmanArena===true && msg.data.map==='lagoon' &&
          (mode==='ffa' || mode==='teams' || mode==='tag');
        room.preview=mode && isArenaMap(msg.data.map)?
          {mode,map:tasman?(msg.data.queenstown===true?'queenstown':'tasman'):msg.data.map}:undefined;
      }
      if(msg.kind==='crewMark'){
        // The pilot resolves the target from the crew station's current sight.
        // Never forward a supplied target, coordinates or sender identity.
        if(room.arena || room.players.get(client.id)!==client || !client.ready ||
           (client.seat!=='gunner' && client.seat!=='ops') ||
           rawText.length>256 || !msg.data || typeof msg.data!=='object' ||
           Array.isArray(msg.data) || Object.keys(msg.data).length)return;
        const pilot=room.players.get(client.aircraftId);
        if(!pilot || msg.to!==pilot.id ||
           (pilot.id!==room.hostId && (pilot.seat!=='wingman' || !pilot.ready)))return;
        const now=Date.now();
        if(now<client.nextCrewMark)return;
        client.nextCrewMark=now+750;
        pilot.sendJson({t:'evt',kind:'crewMark',from:client.id,to:pilot.id,data:{}});
        return;
      }
      if(msg.kind==='selectOrdnance' || msg.kind==='wingBomb' || msg.kind==='flightBomb'){
        // Crew members request a rack setting from their own pilot. Only
        // the lead aircraft can publish the actual release coordinates.
        const {flightId,ordnance,drop}=msg.data??{};
        if(room.arena || rawText.length>512 || room.players.get(client.id)!==client ||
           !Number.isSafeInteger(flightId) || flightId<1 ||
           (ordnance!==undefined && ordnance!=='bomb' && ordnance!=='torpedo'))return;
        const event={t:'evt',kind:msg.kind,from:client.id,data:{flightId,ordnance}};
        if(msg.kind==='selectOrdnance'){
          const pilot=room.players.get(client.aircraftId);
          if(client.seat!=='ops' || !client.ready || !pilot || msg.to!==pilot.id || !ordnance ||
             (pilot.id!==room.hostId && (pilot.seat!=='wingman' || !pilot.ready)))return;
          pilot.sendJson({...event,to:pilot.id});
        }else if(msg.kind==='wingBomb'){
          if(client.seat!=='wingman' || !client.ready || msg.to!==room.hostId)return;
          room.players.get(room.hostId)?.sendJson({...event,to:room.hostId});
        }else{
          if(client.id!==room.hostId || !Array.isArray(drop) || drop.length!==6 ||
             !drop.every(v=>Number.isFinite(v) && Math.abs(v)<1e5))return;
          event.data.drop=drop;
          const wire=JSON.stringify(event);
          for(const pilot of room.players.values()){
            if(pilot.seat==='wingman' && pilot.ready)pilot.sendRawText(wire);
          }
        }
        return;
      }
      if(msg.kind==='waterDrop'){
        if(client.seat!=='wingman' || !client.ready || msg.to!==room.hostId ||
            !Number.isSafeInteger(msg.data?.flightId) || rawText.length>1024)return;
        room.players.get(room.hostId)?.sendJson({t:'evt',kind:'waterDrop',from:client.id,data:msg.data});
        return;
      }
      if(msg.kind==='returnToLobby'){
        if(room.hostId!==client.id){
          sendError(client,'HOST_ONLY','Only the host can return everyone to the lobby.');
          return;
        }
        returnToLobby(room);
        return;
      }
      const previous=room.arena;
      const previousKit=client.arenaLoadout;
      if(msg.kind==='arenaOpen' && (msg.data?.milford===true || msg.data?.fjord))return;
      if(msg.kind==='arenaOpen' && msg.data?.wanaka===true){
        if(room.hostId!==client.id || msg.data.map!=='lagoon' || msg.data.tasmanArena!==true ||
            msg.data.queenstown || msg.data.alpineFlight || msg.data.alpineRescue)return;
        if(missingSceneryCapability(room,'wanakaBattle')){
          sendError(client,'NOT_READY',refreshWanaka);
          return;
        }
      }
      if(msg.kind==='arenaOpen' && room.hostId===client.id && msg.data?.map==='lagoon' &&
         msg.data.tasmanArena===true && msg.data.queenstown===true && missingSceneryCapability(room)){
        sendError(client,'NOT_READY',refreshQueenstown);
        return;
      }
      if(arenaEvent(room,client,msg.kind,msg.data)){
        if(previous!==room.arena){
          clearScenery(room);
          if(previousKit!==client.arenaLoadout)broadcastRoomState(room);
          if(room.arena && rooms.get(room.code)===room)room.arenaClock.add(room);
          else room.arenaClock.remove(room);
        }
        return;
      }
      if (msg.kind === 'stationFrame') {
        const target = room.players.get(msg.to);
        if (target?.aircraftId !== client.id) return;
        msg.from = client.id;
        target.sendRawText(JSON.stringify(msg), {droppable:true});
        return;
      }
      msg.from = client.id;
      const out = JSON.stringify(msg);
      if (typeof msg.to === 'string' && msg.to) {
        const target = room.players.get(msg.to);
        if (target && target.id !== client.id) target.sendRawText(out);
      } else {
        for (const p of room.players.values()) {
          if (p.id !== client.id) p.sendRawText(out);
        }
      }
      return;
    }

    default:
      return;
  }
}

function handleDisconnect(client) {
  clients.delete(client.id);
  leaveCurrentRoom(client, 'host_disconnected');
}

// ---------------------------------------------------------------------------
// HTTP + WebSocket Upgrade Server
// ---------------------------------------------------------------------------

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function log(msg) {
  const ts = new Date().toISOString().slice(11, 19);
  console.log(`[relay ${ts}] ${msg}`);
}

const startedAt = Date.now();

function returnToLobby(room){
  clearScenery(room);
  // Co-op, duel and free flight have no relay arena. Acknowledge to
  // everyone first, including the host, without changing seats or kits.
  let notice,from;
  for(const player of room.players.values()){
    // A failed socket write can synchronously promote another host.
    if(from!==room.hostId){
      from=room.hostId;
      notice=JSON.stringify({t:'evt',kind:'returnToLobby',from,data:{}});
    }
    player.sendRawText(notice);
  }
  const host=room.players.get(room.hostId);
  if(room.arena && host){
    arenaEvent(room,host,'arenaStop',{});
    room.arenaClock.remove(room);
  }
}

// Keep the 20 Hz phase through small timer delays. After a stall, leave at
// least half a frame for incoming messages instead of bursting catch-up ticks.
// Only scheduling uses monotonic time. Simulation and trial expiry use Date.now.
export function createArenaClock(now=()=>performance.now()){
  const active=new Set();
  let timer, due, closed=false;
  function schedule(delay){
    timer=setTimeout(step,delay);
    timer.unref();
  }
  function step(){
    for(const room of active){
      tickArena(room);
      const round=room.arena;
      // Store the deadline on this round so a rematch always cancels it.
      if(round?.winner && !round.settings.quickPlay && !round.betaEnded){
        const time=now();
        round.returnAt??=time+12000;
        if(time>=round.returnAt)returnToLobby(room);
      }
    }
    if(!active.size)return;
    const end=now();
    due=Math.max(due+50,end+25);
    schedule(Math.ceil(due-end));
  }
  function stop(){
    clearTimeout(timer);
    timer=undefined;
  }
  return {
    add(room){
      if(closed)return;
      active.add(room);
      if(!timer){
        due=now()+50;
        schedule(50);
      }
    },
    remove(room){
      if(active.delete(room) && !active.size)stop();
    },
    close(){
      closed=true;
      active.clear();
      stop();
    }
  };
}

export function createRelayServer({serveGame, allowedOrigin} = {}) {
  // The trial runtime belongs to the process, including startup and asset loading.
  const duration = Number(process.env.MAYDAY_BETA_SECONDS);
  const deadline = Math.floor(performance.timeOrigin) + duration * 1000;
  const betaEndsAt = Number.isSafeInteger(duration) && duration > 0 && Number.isSafeInteger(deadline)
    ? deadline : undefined;
  const server = http.createServer((req, res) => {
    if (serveGame && req.url?.split('?')[0] !== '/health') {
      serveGame(req,res);
      return;
    }
    if (!serveGame) setCors(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const urlPath = (req.url || '/').split('?')[0];
    if (req.method === 'GET' && urlPath === '/rooms') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ rooms: getRoomSummaries() }));
      return;
    }

    if (req.method === 'GET' && urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({
        ok: true,
        protocol: PROTOCOL_VERSION,
        rooms: rooms.size,
        clients: clients.size,
        uptimeSec: Math.round((Date.now() - startedAt) / 1000),
        betaSeconds: betaSeconds(betaEndsAt),
      }));
      return;
    }

    if (req.method === 'GET' && urlPath === '/') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        service: 'MAYDAY: PACIFIC WebSocket Relay',
        protocol: PROTOCOL_VERSION,
        endpoints: ['/rooms', '/health'],
        ws: `ws://localhost:${PORT}`,
      }));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'not_found' }));
  });

  const arenaClock=createArenaClock();
  server.on('close',arenaClock.close);
  server.on('upgrade', (req, socket, head) => {
    if (allowedOrigin && (req.headers.origin !== allowedOrigin || req.url !== '/')) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    if (serveGame && clients.size >= 128) {
      socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      return;
    }
    const upgrade = String(req.headers.upgrade || '').toLowerCase();
    const key = req.headers['sec-websocket-key'];
    if (upgrade !== 'websocket' || typeof key !== 'string' || !key.trim()) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto.createHash('sha1').update(key.trim() + WS_GUID).digest('base64');
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n` +
      '\r\n',
    );

    const client = new WsClient(socket, handleMessage, handleDisconnect);
    client.arenaClock = arenaClock;
    client.betaEndsAt = betaEndsAt;
    client.hosted = !!serveGame;
    client.joinAttempts = [];
    clients.set(client.id, client);

    if (head && head.length > 0) {
      client._handleData(head);
    }
  });

  const heartbeatTimer = setInterval(() => {
    const nowMs = Date.now();
    for (const client of clients.values()) {
      if (nowMs - client.lastSeen > CLIENT_TIMEOUT_MS) {
        client.close(1001, 'heartbeat_timeout');
      } else {
        client.ping();
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref();

  server.on('close', () => clearInterval(heartbeatTimer));
  return server;
}

// Start server when executed directly
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  const server = createRelayServer();
  server.listen(PORT, HOST, () => {
    log(`MAYDAY: PACIFIC relay listening on ws://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT} (LAN: ws://<your-ip>:${PORT})`);
    log(`Room list endpoint: http://localhost:${PORT}/rooms`);
  });
}
