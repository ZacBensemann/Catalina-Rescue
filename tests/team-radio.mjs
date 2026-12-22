import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {EventEmitter} from 'node:events';

// Load the production voice client in this test worker with an in-memory room.
const room = 'data:text/javascript,export const multiplayer = {}';
const hooks = registerHooks({
  resolve(name, context, next) {
    return name === './MultiplayerClient' ? {url:room, shortCircuit:true} : next(name, context);
  },
});
const {multiplayer:net} = await import(room);
const {RoomVoice} = await import('../src/net/RoomVoice.ts');
hooks.deregister();

class Mic {
  enabled = true;
  clone() { return Object.assign(new Mic(), {enabled:this.enabled}); }
  stop() { this.stopped = true; }
}
class Connection {
  addTrack(track) {
    this.track = track;
    this.liveAtAttach = track.enabled;
    return {getParameters:()=>({})};
  }
  close() {}
}
globalThis.RTCPeerConnection = Connection;
globalThis.window = Object.assign(new EventTarget(), {RTCPeerConnection:Connection, setInterval, setTimeout});
globalThis.document = {body:{append(){}}};
globalThis.Audio = class { dataset = {}; pause() {} remove() {} };
navigator.mediaDevices = {async getUserMedia() {
  const mic = new Mic();
  return {getTracks:()=>[mic], getAudioTracks:()=>[mic]};
}};

function setup(t) {
  const events = new EventEmitter();
  // Local ID sorts last so remote peers initiate offers.
  Object.assign(net, {
    playerId:'self', inRoom:true, roomCode:'12345',
    players:['self','ally','enemy','late'].map(id=>({id,seat:'wingman',ready:true})),
    on(name,fn) { events.on(name,fn); return ()=>events.off(name,fn); },
    sendGameEvent:()=>true,
  });
  const voice = new RoomVoice();
  t.after(()=>voice.dispose());
  const event = (kind,data,from)=>events.emit('gameEvent',{kind,data,from});
  const presence = (id,enabled=true)=>event('voicePresence',{enabled},id);
  const battle = (id='one',ally='red')=>event('arenaState',{
    id, teams:{red:0,blue:0}, rows:[
      {id:'self',team:'red'}, {id:'ally',team:ally}, {id:'enemy',team:'blue'},
      {id:'bot',team:'red',bot:true},
    ],
  });
  const live = ()=>[...voice.peers].filter(([,p])=>p.pc.track.enabled).map(([id])=>id);
  return {voice,events,event,presence,battle,live};
}

test('Team gates outgoing tracks before attachment and leaves incoming room traffic alone',async t=>{
  const {voice,presence,battle,live} = setup(t);
  battle();
  await voice.enable();
  presence('ally');
  presence('enemy');
  voice.setOpenMic(true);
  assert.deepEqual(live(),['ally','enemy']);
  voice.setTeamOnly(true);
  assert.deepEqual(live(),[]);
  assert.equal(voice.openMic,false);
  voice.setTalking(true);
  presence('late');
  assert.equal(voice.peers.get('late').pc.liveAtAttach,false);
  assert.equal(voice.peers.get('enemy').audio.muted,false);
  assert.equal(voice.teammate('bot'),false);
  assert.deepEqual(live(),['ally']);
  battle('one','blue');
  assert.deepEqual(live(),[]);
  voice.setTeamOnly(false);
  assert.deepEqual(live(),[]);
  voice.setTalking(true);
  assert.deepEqual(live(),['ally','enemy','late']);
  const outgoing = voice.peers.get('ally').pc.track;
  presence('ally',false);
  assert.equal(outgoing.stopped,true);
});

test('Team disarms across rematches, arena closure and reconnect without reverting to Room',async t=>{
  const {voice,events,event,presence,battle,live} = setup(t);
  await voice.enable();
  presence('ally');
  battle();
  voice.setTeamOnly(true);
  voice.setOpenMic(true);
  battle();
  assert.deepEqual(live(),['ally']);
  battle('two');
  assert.deepEqual(live(),[]);
  event('arenaClosed',{id:'one'});
  assert.equal(voice.canTransmit,true);
  voice.setOpenMic(true);
  event('arenaClosed',{id:'two'});
  voice.setTalking(true);
  voice.setOpenMic(true);
  assert.equal(voice.canTransmit,false);
  assert.deepEqual(live(),[]);
  battle('three');
  assert.deepEqual(live(),[]);
  voice.setTalking(true);
  assert.deepEqual(live(),['ally']);
  events.emit('status','offline');
  await voice.enable();
  presence('ally');
  voice.setTalking(true);
  assert.equal(voice.teamOnly,true);
  assert.equal(voice.canTransmit,false);
  assert.deepEqual(live(),[]);
});

test('Team expires three seconds after the last roster refresh and stays quiet on recovery',async t=>{
  let now = 0, check;
  t.mock.method(performance,'now',()=>now);
  t.mock.method(window,'setTimeout',fn=>{ check = fn; return 1; });
  const {voice,presence,battle,live} = setup(t);
  await voice.enable();
  presence('ally');
  battle();
  voice.setTeamOnly(true);
  voice.setOpenMic(true);
  now = 2500;
  battle();
  now = 3000;
  check();
  assert.deepEqual(live(),['ally']);
  now = 5500;
  check();
  assert.equal(voice.canTransmit,false);
  assert.deepEqual(live(),[]);
  battle();
  assert.equal(voice.canTransmit,true);
  assert.deepEqual(live(),[]);
});

test('Only the active remote audio track ending triggers a retry, even with WebRTC connected',async t=>{
  globalThis.MediaStream = class {};
  const {voice,presence} = setup(t);
  await voice.enable();
  presence('ally');
  const peer = voice.peers.get('ally');
  const {audio,pc} = peer;
  audio.isConnected = true;
  audio.play = async ()=>{};
  pc.connectionState = 'connected';
  pc.onconnectionstatechange();
  function receive() {
    const track = {kind:'audio',readyState:'live'};
    pc.ontrack({track});
    const ended = track.onended;
    return ()=>{ track.readyState='ended'; ended?.(); };
  }
  const old = receive();
  const current = receive();
  old();
  assert.equal(peer.state,'connected');
  pc.getStats = async ()=>[{type:'inbound-rtp',kind:'audio',audioLevel:1}];
  peer.speaking = true;
  voice.sample();
  current();
  assert.equal(peer.state,'failed');
  pc.onconnectionstatechange();
  await Promise.resolve();
  assert.equal(peer.state,'failed');
  assert.equal(peer.speaking,false);
  assert.equal(voice.blocked,false);
  const replacement = receive();
  assert.equal(peer.state,'connected');
  presence('ally',false);
  presence('ally');
  const changed = t.mock.fn();
  voice.onChange = changed;
  replacement();
  assert.equal(changed.mock.callCount(),0);
});
