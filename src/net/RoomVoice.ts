import { multiplayer as net } from './MultiplayerClient';
import type { GameEventMsg } from './MultiplayerProtocol';
import type { ArenaState } from '../game/Arena';

type Peer = {
  pc: RTCPeerConnection;
  outgoing: MediaStreamTrack;
  incoming?: MediaStreamTrack;
  audio: HTMLAudioElement;
  state: 'connecting' | 'connected' | 'failed';
  blocked: boolean;
  speaking: boolean;
  sampling: boolean;
  candidates: RTCIceCandidateInit[];
  chain: Promise<void>;
};

// Used only by opted-in players when no room ICE configuration is available.
// Google public STUN discovers routes. Audio goes directly between peers unless
// the room operator supplies a TURN relay.
const fallback: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

export class RoomVoice {
  readonly peers = new Map<string, Peer>();
  onChange?: () => void;
  enabled = false;
  pending = false;
  openMic = false;
  talking = false;
  private teamScope = false;
  private teamArena?: string;
  private teamRoom?: string | null;
  private teamExpiry = 0;
  private teamTimer?: number;
  private allies = new Set<string>();
  error = '';
  private room: string | null = null;
  private stream?: MediaStream;
  private generation = 0;
  private disposed = false;
  private muted = new Set<string>();
  private iceServers = fallback;
  private meter?: number;
  private lastInput = -Infinity;
  private measured = false;
  private shownSignal?:boolean;
  get inputSignal() {
    if(!this.talking || !this.measured)return undefined;
    return performance.now()-this.lastInput < 1350;
  }
  private unsubscribe: (() => void)[];

  constructor() {
    this.unsubscribe = [
      net.on('status', state => {
        if (state !== 'in_room') {
          this.disable();
          this.updateTeam();
        }
      }),
      net.on('room', room => {
        // Only pilots receive arena snapshots. A seat change can remove us
        // from the broadcast before we ever receive an arenaClosed event.
        if (this.teamArena) {
          const eligible = room.players.filter(p => p.id === room.hostId || (p.seat === 'wingman' && p.ready));
          if (room.code !== this.teamRoom || !eligible.some(p => p.id === net.playerId)) this.updateTeam();
          else {
            const count = this.allies.size;
            for (const id of this.allies) {
              if (!eligible.some(p => p.id === id)) this.allies.delete(id);
            }
            if (count !== this.allies.size) {
              this.routeTracks();
              this.onChange?.();
            }
          }
        }
        if (this.room !== room.code) {
          if (this.room) this.disable();
          return;
        }
        for (const id of this.peers.keys()) {
          if (!room.players.some(p => p.id === id)) this.remove(id);
        }
      }),
      net.on('gameEvent', event => this.receive(event)),
    ];
    window.addEventListener('pagehide', this.disable);
    window.addEventListener('blur', this.release);
  }

  get blocked() {
    for (const p of this.peers.values()) if (p.blocked) return true;
    return false;
  }

  async enable() {
    if (this.disposed || this.pending || this.enabled || !net.inRoom) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      this.error = 'Voice needs HTTPS or localhost and a browser with microphone support.';
      this.onChange?.();
      return;
    }
    const generation = ++this.generation;
    this.room = net.roomCode;
    this.pending = true;
    this.error = '';
    this.onChange?.();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      const [mic] = stream.getAudioTracks();
      if (generation !== this.generation || !net.inRoom || net.roomCode !== this.room || !mic) {
        stream.getTracks().forEach(track => track.stop());
        if (generation === this.generation) this.disable();
        return;
      }
      mic.enabled = false;
      this.stream = stream;
      mic.onended = () => this.stop('Microphone disconnected. Reconnect and enable voice again.');
      this.pending = false;
      this.enabled = true;
      if (!net.sendGameEvent('voicePresence', { enabled: true })) {
        this.stop('Could not connect voice. Rejoin the room and try again.');
        return;
      }
      this.meter = window.setInterval(() => this.sample(), 350);
      this.onChange?.();
    } catch (err) {
      if (generation === this.generation) this.stop(err instanceof DOMException && err.name === 'NotAllowedError'
        ? 'Allow microphone access in your browser and try again.'
        : 'Microphone unavailable. Check your input device and try again.');
    }
  }

  private release = () => { if (!this.openMic) this.setTalking(false); };

  get teamOnly() { return this.teamScope; }
  get teamAvailable() { return this.teamArena !== undefined; }
  get canTransmit() { return this.enabled && (!this.teamOnly || this.teamAvailable); }
  teammate(id: string) { return this.allies.has(id); }

  setTeamOnly(value: boolean) {
    if (value === this.teamScope) return;
    this.teamScope = value;
    this.disarm();
  }

  private disarm() {
    this.measured=false;
    this.shownSignal=undefined;
    this.openMic = this.talking = false;
    this.routeTracks();
    this.onChange?.();
  }

  private routeTracks() {
    const active = this.canTransmit && this.talking;
    for (const [id, peer] of this.peers) {
      peer.outgoing.enabled = active && (!this.teamOnly || this.teammate(id));
    }
    this.stream?.getAudioTracks().forEach(track => { track.enabled = active; });
  }

  // One watchdog for the whole roster. Refresh only the deadline at 20 Hz.
  private checkTeam = () => {
    const left = this.teamExpiry - performance.now();
    if (left > 0) this.teamTimer = window.setTimeout(this.checkTeam, left);
    else this.updateTeam();
  };

  private updateTeam(state?: ArenaState) {
    const own = state?.teams && Array.isArray(state.rows) ? state.rows.find(row => row.id === net.playerId) : undefined;
    const side = own?.team;
    if (!state?.id || !net.inRoom || (side !== 'red' && side !== 'blue')) {
      if (!this.teamAvailable) return;
      clearTimeout(this.teamTimer);
      this.teamTimer = undefined;
      this.teamRoom = undefined;
      this.teamArena = undefined;
      this.allies.clear();
      if (this.teamOnly) this.disarm();
      else this.onChange?.();
      return;
    }
    this.teamExpiry = performance.now() + 3000;
    if (this.teamTimer === undefined) this.checkTeam();
    const allies = new Set<string>();
    for (const row of state.rows) {
      if (row.team === side && !row.bot && row !== own) allies.add(row.id);
    }
    const newBattle = state.id !== this.teamArena;
    if (!newBattle && allies.size === this.allies.size && [...allies].every(id => this.allies.has(id))) return;
    this.teamArena = state.id;
    this.teamRoom = net.roomCode;
    this.allies = allies;
    if (newBattle && this.teamOnly) this.disarm();
    else {
      this.routeTracks();
      this.onChange?.();
    }
  }

  setTalking(pressed: boolean) {
    const active = this.canTransmit && (this.openMic || pressed);
    if (active === this.talking) return;
    this.measured=false;
    this.shownSignal=undefined;
    this.lastInput=-Infinity;
    this.talking = active;
    this.routeTracks();
    this.onChange?.();
  }

  setOpenMic(value: boolean) {
    if (!this.canTransmit || this.openMic === value) return;
    this.openMic = value;
    if (this.talking === value) this.onChange?.();
    else this.setTalking(false);
  }

  isMuted(id: string) { return this.muted.has(id); }

  setMuted(id: string, value: boolean) {
    if (value) this.muted.add(id);
    else this.muted.delete(id);
    const peer = this.peers.get(id);
    if (peer) peer.audio.muted = value;
    this.onChange?.();
  }

  // Reintroduce both sides after a lost direct connection. Keep the user's
  // microphone grant, audience and peer mutes, but never resume transmission.
  reconnect() {
    if (!this.enabled || !net.inRoom || this.room !== net.roomCode) return;
    this.disarm();
    if (!net.sendGameEvent('voicePresence', {enabled:false})) {
      this.stop('Voice connection lost. Rejoin the room.');
      return;
    }
    for (const id of this.peers.keys()) this.remove(id);
    this.error = '';
    if (!net.sendGameEvent('voicePresence', {enabled:true})) {
      this.stop('Could not reconnect voice. Join voice again.');
    }
  }

  resumePlayback() {
    for (const p of this.peers.values()) if (p.blocked) void this.play(p);
  }

  private async play(p: Peer) {
    const source = p.audio.srcObject;
    let blocked = false;
    try { await p.audio.play(); }
    catch { blocked = true; }
    if (!source || source !== p.audio.srcObject) return;
    p.blocked = blocked;
    if (p.audio.isConnected) this.onChange?.();
  }

  private receive({ from: id, kind, data }: GameEventMsg) {
    // Arena messages originate at the relay and have no player sender.
    // Keep the current audience even when voice has not yet been enabled.
    if (!id && kind === 'arenaState') {
      this.updateTeam(data as unknown as ArenaState);
      return;
    }
    if (!id && kind === 'arenaClosed' && data?.id === this.teamArena) {
      this.updateTeam();
      return;
    }
    if (!this.enabled || !id || !data || this.room !== net.roomCode) return;
    if (kind === 'voiceConfig' && id === 'relay') {
      this.iceServers = Array.isArray(data.iceServers) && data.iceServers.length ? data.iceServers : fallback;
      return;
    }
    if (kind !== 'voiceSignal' && kind !== 'voicePresence') return;
    if (!net.playerId || id === net.playerId || !net.players.some(p => p.id === id)) return;
    let peer = this.peers.get(id);
    const initiator = net.playerId < id;
    if (kind === 'voicePresence') {
      if (data.enabled !== true) { this.remove(id); return; }
      if (peer) return;
      try { peer = this.create(id); }
      catch { this.error = 'Unable to initialize a voice connection.'; this.onChange?.(); return; }
      if (!initiator) return;
    }
    if (!peer) return;
    const p = peer;
    const { pc } = p;
    // Serialize SDP and trickle ICE. Candidates can arrive while the remote
    // description is still being applied or before the answer is sent.
    p.chain = p.chain.then(async () => {
      if (this.peers.get(id) !== p) return;
      if (kind === 'voicePresence') {
        await pc.setLocalDescription(await pc.createOffer());
        if (this.peers.get(id) === p) net.sendGameEvent('voiceSignal', { description: pc.localDescription }, id);
      } else if (data.description) {
        const desc = data.description as RTCSessionDescriptionInit;
        if (desc.type !== (initiator ? 'answer' : 'offer')) return;
        await pc.setRemoteDescription(desc);
        if (!initiator) {
          await pc.setLocalDescription(await pc.createAnswer());
          if (this.peers.get(id) === p) net.sendGameEvent('voiceSignal', { description: pc.localDescription }, id);
        }
        for (const ice of p.candidates.splice(0)) await pc.addIceCandidate(ice);
      } else if (data.candidate) {
        const ice = data.candidate as RTCIceCandidateInit;
        if (pc.remoteDescription) await pc.addIceCandidate(ice);
        else if (p.candidates.length < 64) p.candidates.push(ice);
      }
    }).catch(() => {
      if (this.peers.get(id) !== p) return;
      p.state = 'failed';
      this.onChange?.();
    });
  }

  private create(id: string): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const audio = new Audio();
    audio.dataset.voicePeer = id;
    audio.muted = this.isMuted(id);
    audio.hidden = true;
    document.body.append(audio);
    // Independent tracks gate outgoing audio without renegotiating WebRTC
    // or muting incoming room traffic. Gate before attaching a new sender.
    const outgoing = this.stream!.getAudioTracks()[0].clone();
    outgoing.enabled = this.talking && this.canTransmit && (!this.teamOnly || this.teammate(id));
    const p: Peer = { pc, audio, outgoing, state: 'connecting', speaking: false, sampling: false,
      blocked: false, chain: Promise.resolve(), candidates: [] };
    this.peers.set(id, p);
    pc.onicecandidate = ({ candidate }) => {
      if (candidate && this.peers.get(id) === p) net.sendGameEvent('voiceSignal', { candidate: candidate.toJSON() }, id);
    };
    const updateState = () => {
      p.state = p.incoming?.readyState === 'ended' || pc.connectionState === 'failed' ? 'failed'
        : pc.connectionState === 'connected' ? 'connected' : 'connecting';
      if (p.state !== 'connected') p.speaking = false;
      this.onChange?.();
    };
    pc.onconnectionstatechange = updateState;
    audio.onpause = () => {
      if (this.peers.get(id)!==p || !audio.srcObject || !audio.paused) return;
      p.blocked=true;
      this.onChange?.();
    };
    pc.ontrack = ({ track }) => {
      if (track.kind !== 'audio' || this.peers.get(id) !== p) return;
      if (p.incoming) p.incoming.onended = null;
      p.incoming = track;
      // The transport may remain connected after its audio has permanently ended.
      track.onended = () => {
        if (this.peers.get(id) !== p || p.incoming !== track) return;
        audio.srcObject = null;
        p.blocked = false;
        updateState();
      };
      audio.srcObject = new MediaStream([track]);
      updateState();
      void this.play(p);
    };
    const sender = pc.addTrack(outgoing, this.stream!);
    // Keep 15 outgoing mono streams within a modest upload budget. Older
    // engines without encoding controls retain their negotiated default.
    const params = sender.getParameters();
    if (params.encodings?.length) {
      params.encodings[0].maxBitrate = 24000;
      void sender.setParameters(params).catch(() => {});
    }
    this.onChange?.();
    return p;
  }

  private sample() {
    for (const p of this.peers.values()) {
      if (p.sampling || p.state !== 'connected') continue;
      p.sampling = true;
      void p.pc.getStats().then(stats => {
        if (!p.audio.isConnected || p.state !== 'connected') return;
        let speaking = false;
        stats.forEach(r => {
          // Observe the existing sender only while transmitting. No extra
          // microphone capture, audio graph or network messages.
          if (this.talking && p.outgoing.enabled && r.type==='media-source' &&
              r.kind==='audio' && Number.isFinite(r.audioLevel)) {
            this.measured=true;
            if(r.audioLevel>.005)this.lastInput=performance.now();
          }
          if (r.type === 'inbound-rtp' && r.kind === 'audio' && r.audioLevel > .025) speaking = true;
        });
        if (p.speaking !== speaking || this.shownSignal!==this.inputSignal) {
          this.shownSignal=this.inputSignal;
          p.speaking = speaking;
          this.onChange?.();
        }
      }).catch(() => {}).finally(() => { p.sampling = false; });
    }
  }

  private remove(id: string) {
    const p = this.peers.get(id);
    if (!p) return;
    this.peers.delete(id);
    if (p.incoming) p.incoming.onended = null;
    p.outgoing.stop();
    p.pc.onicecandidate = p.pc.ontrack = p.pc.onconnectionstatechange = null;
    p.pc.close();
    p.audio.onpause=null;
    p.audio.pause();
    p.audio.srcObject = null;
    p.audio.remove();
    if (this.enabled) this.onChange?.();
  }

  disable = () => this.stop('');

  private stop(message: string) {
    this.generation++;
    if (this.enabled && this.room === net.roomCode) net.sendGameEvent('voicePresence', { enabled: false });
    this.stream?.getTracks().forEach(track => { track.onended = null; track.stop(); });
    this.stream = undefined;
    this.measured=false;
    this.shownSignal=undefined;
    this.enabled = this.pending = this.talking = this.openMic = false;
    this.error = message;
    this.room = null;
    this.iceServers = fallback;
    clearInterval(this.meter);
    for (const id of this.peers.keys()) this.remove(id);
    this.muted.clear();
    this.onChange?.();
  }

  dispose() {
    this.disposed = true;
    this.onChange = undefined;
    this.disable();
    this.updateTeam();
    this.unsubscribe.forEach(off => off());
    window.removeEventListener('pagehide', this.disable);
    window.removeEventListener('blur', this.release);
  }
}
