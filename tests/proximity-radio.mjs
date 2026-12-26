import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {EventEmitter} from 'node:events';

// Exercise real outgoing track gating without microphone access or a network.
const roomURL='data:text/javascript,export const multiplayer = {nearbyTest:true}';
const hooks=registerHooks({
  resolve(name,context,next){
    return name==='./MultiplayerClient'?{url:roomURL,shortCircuit:true}:next(name,context);
  }
});
const {multiplayer:net}=await import(roomURL);
const {RoomVoice}=await import('../src/net/RoomVoice.ts?nearby');
hooks.deregister();

class Mic {
  enabled=true;
  clone(){return Object.assign(new Mic(),{enabled:this.enabled});}
  stop(){this.stopped=true;}
}
class Peer {
  addTrack(track){
    this.track=track;
    this.liveAtAttach=track.enabled;
    return {getParameters:()=>({})};
  }
  close(){}
}

async function setup(t){
  const events=new EventEmitter();
  const mic=new Mic();
  const players=['self','ally','enemy','late'].map(id=>({id,seat:'wingman',ready:true}));
  const room={code:'12345',hostId:'ally',players};
  Object.assign(net,{room,roomCode:room.code,players,playerId:'self',inRoom:true,
    on(name,cb){events.on(name,cb);return ()=>events.off(name,cb);},
    sendGameEvent:()=>true});
  let voice;
  // Dispose while the mocked browser globals are still present.
  t.after(()=>voice?.dispose());
  for(const [obj,key,value] of [
    [globalThis,'RTCPeerConnection',Peer],
    [globalThis,'window',Object.assign(new EventTarget(),{RTCPeerConnection:Peer,setInterval,setTimeout})],
    [globalThis,'document',{body:{append(){}}}],
    [globalThis,'Audio',class {dataset={};pause(){}remove(){}}],
    [navigator,'mediaDevices',{async getUserMedia(){
      return {getTracks:()=>[mic],getAudioTracks:()=>[mic]};
    }}],
  ]){
    const was=Object.getOwnPropertyDescriptor(obj,key);
    Object.defineProperty(obj,key,{configurable:true,value,writable:true});
    t.after(()=>{if(was)Object.defineProperty(obj,key,was);else delete obj[key];});
  }
  voice=new RoomVoice();
  const emit=(kind,data,from)=>events.emit('gameEvent',{kind,data,from});
  const link=id=>emit('voicePresence',{enabled:true},id);
  const own={id:'self',hp:100,life:1,pose:[0,500,0]};
  const other={id:'enemy',hp:100,life:2,pose:[0,500,100]};
  const send=(data={},from)=>emit('arenaState',{id:'one',rows:[own,other],...data},from);
  const live=()=>[...voice.peers].filter(([,p])=>p.outgoing.enabled).map(([id])=>id);
  await voice.enable();
  link('enemy');
  return {voice,events,emit,link,send,own,other,live,mic,room};
}

test('Nearby gates each sender at 1 km in 3D, with hysteresis, preserving playback and manual mutes',async t=>{
  const {voice,send,other,live,link,own}=await setup(t);
  voice.setOpenMic(true);
  assert.deepEqual(live(),['enemy']);
  voice.setNearbyOnly(true);
  assert.equal(voice.canTransmit,false);
  assert.deepEqual(live(),[]);
  send();
  voice.setOpenMic(true);
  link('late');
  assert.equal(voice.peers.get('late').pc.liveAtAttach,false);
  assert.deepEqual(live(),['enemy']);
  other.pose=[600,1300,0];
  send();
  assert.deepEqual(live(),['enemy']);
  other.pose=[600,1300,1];
  send();
  assert.deepEqual(live(),[]);
  assert.equal(voice.peers.get('enemy').audio.muted,false);
  voice.setMuted('enemy',true);
  other.pose=[0,500,951];
  send();
  assert.deepEqual(live(),[]);
  other.pose=[0,500,950];
  send({rows:[own,other,{...other,id:'late',bot:true}]});
  assert.deepEqual(live(),['enemy']);
  assert.equal(voice.peers.get('enemy').audio.muted,true);
  other.pose=null;
  send();
  assert.deepEqual(live(),[]);
});

test('A submerged Catalina has no radio, but its live raft can call nearby pilots until recovery',async t=>{
  const {voice,send,own,other,live}=await setup(t);
  voice.setNearbyOnly(true);
  send();
  voice.setOpenMic(true);
  Object.assign(own,{hp:0,sunk:true,rescue:{x:0,y:0,z:1800}});
  send();
  assert.equal(voice.openMic,false);
  voice.setTalking(true);
  assert.deepEqual(live(),[]);
  Object.assign(other,{hp:0,sunk:true,rescue:{x:0,y:0,z:1820}});
  send();
  assert.deepEqual(live(),['enemy']);
  other.rescue=undefined;
  send();
  assert.deepEqual(live(),[]);
  own.rescue.savedBy='ally';
  send();
  assert.equal(voice.canTransmit,false);
  assert.equal(voice.talking,false);
});

test('Nearby uses parachutes and rafts, never a death pose, a rescued pilot or a forged snapshot',async t=>{
  const {voice,send,own,other,live}=await setup(t);
  voice.setNearbyOnly(true);
  send({},'enemy');
  assert.equal(voice.nearbyAvailable,false);
  send();
  voice.setOpenMic(true);
  other.hp=0;
  send();
  assert.deepEqual(live(),[]);
  other.bailed=true;
  other.rescue={x:0,y:0,z:3000};
  send();
  assert.deepEqual(live(),[]);
  own.hp=0;
  own.bailed=true;
  own.rescue={x:0,y:400,z:3100};
  send();
  assert.equal(voice.openMic,false);
  voice.setTalking(true);
  assert.deepEqual(live(),['enemy']);
  other.rescue.savedBy='ally';
  send();
  assert.deepEqual(live(),[]);
  own.rescue.savedBy='ally';
  send();
  assert.equal(voice.canTransmit,false);
  assert.equal(voice.talking,false);
});

test('No automatic transmission after a missing position, life change, team switch, new match or lobby return',async t=>{
  const {voice,own,other,live,send,emit,mic}=await setup(t);
  voice.setNearbyOnly(true);
  for(const patch of [{pose:null},{pose:[0,NaN,0]},{life:5},{team:'red'}]){
    send();
    voice.setOpenMic(true);
    assert.deepEqual(live(),['enemy']);
    send({rows:[{...own,...patch},other]});
    assert.equal(mic.enabled,false);
    send();
    assert.deepEqual(live(),[]);
  }
  voice.setOpenMic(true);
  send({id:'two'});
  assert.equal(voice.openMic,false);
  voice.setOpenMic(true);
  emit('arenaClosed',{id:'one'});
  assert.deepEqual(live(),['enemy']);
  emit('arenaClosed',{id:'two'});
  assert.equal(voice.canTransmit,false);
  send();
  voice.setOpenMic(true);
  send({winner:'ffa'});
  assert.equal(voice.canTransmit,false);
  send();
  voice.setOpenMic(true);
  emit('returnToLobby',{},'ally');
  assert.equal(voice.canTransmit,false);
  assert.equal(voice.nearbyOnly,true);
});

test('Channel changes, seat loss and disconnect close outgoing tracks before any wider audience',async t=>{
  const {voice,send,own,other,live,link,room,events}=await setup(t);
  link('ally');
  own.team='red';
  other.team='blue';
  const battle={teams:{red:0,blue:0},rows:[own,other,{...own,id:'ally',pose:[0,0,2000]}]};
  send(battle);
  voice.setTeamOnly(true);
  voice.setOpenMic(true);
  assert.deepEqual(live(),['ally']);
  voice.setNearbyOnly(true);
  assert.deepEqual(live(),[]);
  assert.equal(voice.teamOnly,false);
  voice.setOpenMic(true);
  assert.deepEqual(live(),['enemy']);
  voice.setTeamOnly(true);
  assert.equal(voice.nearbyOnly,false);
  assert.deepEqual(live(),[]);
  voice.setNearbyOnly(true);
  voice.setOpenMic(true);
  room.players[0].ready=false;
  events.emit('room',room);
  send(battle);
  assert.equal(voice.canTransmit,false);
  assert.deepEqual(live(),[]);
  events.emit('status','offline');
  assert.equal(voice.enabled,false);
  assert.equal(voice.nearbyOnly,true);
  assert.equal(voice.nearbyAvailable,false);
});

test('Nearby watchdog expires after 750 ms and a delayed snapshot cannot reopen a hot mic',async t=>{
  const {voice,send,live}=await setup(t);
  let now=0,check;
  t.mock.method(performance,'now',()=>now);
  t.mock.method(window,'setTimeout',fn=>{check=fn;return 1;});
  voice.setNearbyOnly(true);
  send();
  voice.setOpenMic(true);
  now=600;
  send();
  now=750;
  check();
  assert.deepEqual(live(),['enemy']);
  now=1350;
  check();
  assert.equal(voice.canTransmit,false);
  assert.deepEqual(live(),[]);
  send();
  assert.equal(voice.nearbyAvailable,true);
  assert.deepEqual(live(),[]);
  voice.setOpenMic(true);
  now+=800;
  send();
  assert.equal(voice.openMic,false);
  assert.deepEqual(live(),[]);
});
