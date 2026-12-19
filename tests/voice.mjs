import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';
import {parseIceServers, voiceEvent} from '../server/voice.mjs';

const presence = enabled => ({t:'evt', kind:'voicePresence', data:{enabled}});
const signal = (to, data) => ({t:'evt', kind:'voiceSignal', from:'ignored', to, data});
const offer = {description:{type:'offer', sdp:'v=0\r\n'}};
const candidate = {candidate:{candidate:'candidate:1', sdpMid:'0', sdpMLineIndex:0, usernameFragment:'a'}};

test('Voice defaults to local ICE and accepts configured STUN and TURN lists', () => {
  assert.deepEqual(parseIceServers(), []);
  const list = [{urls:'stun:example.org:3478'},
    {urls:['turn:example.org:3478', 'turns:example.org:5349?transport=tcp'], username:'test', credential:'test'}];
  assert.deepEqual(parseIceServers(JSON.stringify(list)), list);
  assert.deepEqual(parseIceServers('{'), []);
  assert.deepEqual(parseIceServers('[{"urls":"turn:example.org"}]'), []);
});

test('Only opted-in peers exchange targeted signals, with server-assigned identity', () => {
  const inbox = [];
  const players = new Map(['a','b','c','d'].map(id=>[id,{id, sendJson:msg=>inbox.push([id,msg])}]));
  const room = {players};
  const send = (id, msg) => assert.equal(voiceEvent(room, players.get(id), msg), true);
  for (const id of ['a','b','c']) send(id, presence(true));
  assert.equal(inbox.some(([id]) => id === 'd'), false);
  inbox.length = 0;
  send('a', presence(true));
  send('a', {kind:'voiceConfig', data:{iceServers:[]}});
  send('a', signal('d',offer));
  send('d', signal('b',offer));
  send('a', signal('outside',offer));
  send('a', signal(undefined,offer));
  send('a', signal('a',offer));
  send('a', signal('b',{...offer,...candidate}));
  send('a', signal('b',{description:{type:'offer',sdp:3}}));
  send('a', signal('b',{candidate:{candidate:[]}}));
  assert.deepEqual(inbox, []);
  for (const data of [offer, {description:{...offer.description,type:'answer'}}, candidate]) {
    send('a',signal('b',data));
    assert.deepEqual(inbox.splice(0), [['b',{...signal('b',data),from:'a'}]]);
  }
  send('b',presence(false));
  assert.deepEqual(inbox.splice(0), ['a','c'].map(id=>[id,{...presence(false),from:'b'}]));
  send('b',signal('a',offer));
  send('c',signal('b',candidate));
  assert.deepEqual(inbox, []);
});

test('16 relay participants discover every voice peer and receive disconnects',{timeout:10000},async t=>{
  const server=createRelayServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const peers=[];
  t.after(()=>{
    for(const p of peers)p.socket.close();
    server.close();
  });
  async function open(){
    const socket=new WebSocket('ws://127.0.0.1:'+server.address().port);
    const peer={socket,send:msg=>socket.send(JSON.stringify(msg)),next:match=>new Promise(resolve=>{
      function receive(event){
        const data=JSON.parse(event.data);
        if(!match(data))return;
        socket.removeEventListener('message',receive);
        resolve(data);
      }
      socket.addEventListener('message',receive);
    })};
    peers.push(peer);
    await once(socket,'open');
    return peer;
  }
  let code;
  for(let i=0;i<16;i++){
    const peer=await open();
    const joined=peer.next(m=>m.t==='welcome');
    peer.send(i?{t:'join',code}:{t:'host',mode:'wingman'});
    const welcome=await joined;
    peer.id=welcome.id;
    code=welcome.code;
  }
  const extra=await open();
  const rejected=extra.next(m=>m.t==='error');
  extra.send({t:'join',code});
  assert.equal((await rejected).code,'ROOM_FULL');
  const room=peers.slice(0,16);
  await Promise.all(room.map(async p=>{
    const others=new Set(room.filter(q=>q!==p).map(q=>q.id));
    let configured=false;
    const ready=p.next(m=>{
      if(m.kind==='voiceConfig')configured=m.from==='relay' && Array.isArray(m.data.iceServers);
      if(m.kind==='voicePresence' && m.data.enabled && configured)others.delete(m.from);
      return !others.size;
    });
    p.send(presence(true));
    await ready;
  }));
  const guest=room.pop();
  const received=guest.next(m=>m.kind==='voiceSignal');
  room[0].send(signal(guest.id,offer));
  assert.equal((await received).from,room[0].id);
  const left=room.map(p=>p.next(m=>m.kind==='voicePresence' && m.from===guest.id && !m.data.enabled));
  guest.socket.close();
  await Promise.all(left);
});
