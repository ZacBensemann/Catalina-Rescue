import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';

async function roomServer(t){
  const server=createRelayServer({serveGame:(_,res)=>res.end()});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const players=[];
  t.after(()=>{
    for(const player of players)player.close();
    server.close();
  });
  async function open(){
    const socket=new WebSocket('ws://127.0.0.1:'+server.address().port);
    players.push(socket);
    await once(socket,'open');
    const request=async (msg,type,match=()=>true)=>{
      const reply=new Promise(resolve=>{
        const receive=event=>{
          const data=JSON.parse(event.data);
          if(data.t!==type || !match(data))return;
          // The previous join may still be broadcasting an unlocked roster.
          if(type==='room' && msg?.t==='lock' && data.locked!==msg.locked)return;
          socket.removeEventListener('message',receive);
          resolve(data);
        };
        socket.addEventListener('message',receive);
      });
      if(msg)socket.send(JSON.stringify(msg));
      return reply;
    };
    request.close=()=>socket.close();
    request.send=msg=>socket.send(JSON.stringify(msg));
    return request;
  }
  return open;
}

test('Hosted room access, listing and join limits', {timeout:5000}, async t=>{
  const open=await roomServer(t);
  const host=await open(),crew=await open(),visitor=await open();
  const {code}=await host({t:'host'},'room');
  assert.deepEqual((await visitor({t:'list'},'rooms')).rooms,[]);
  await crew({t:'join',code},'room');
  assert.equal((await host({t:'lock',locked:true},'room')).locked,true);
  assert.equal((await crew({t:'lock',locked:false},'error')).code,'HOST_ONLY');
  for(let i=0;i<8;i++){
    assert.equal((await visitor({t:'join',code},'error')).code,'ROOM_LOCKED');
  }
  assert.equal((await visitor({t:'join',code},'error')).code,'JOIN_LIMIT');
  assert.equal((await host({t:'lock',locked:false},'room')).players.length,2);
});

test('Wingmen have independent crew seats, input routing and pilot departure', {timeout:5000}, async t=>{
  const open=await roomServer(t);
  const host=await open(),wing=await open(),phone=await open(),other=await open();
  const {code,hostId}=await host({t:'host'},'room');
  const {id}=await wing({t:'join',code},'welcome');
  await wing({t:'claim',role:'wingman'},'room',r=>r.players.some(p=>p.seat==='wingman'));
  const {id:gunner}=await phone({t:'join',code},'welcome');
  const {id:ops}=await other({t:'join',code},'welcome');
  const claim={t:'claim',role:'gunner',aircraftId:id};
  const moved=await phone(claim,'room',r=>r.players.some(p=>p.aircraftId===id));
  assert.equal(moved.seats.gunner,null);
  assert.equal((await other(claim,'error')).code,'SEAT_TAKEN');
  assert.equal((await wing(claim,'error')).code,'NO_AIRCRAFT');
  const roster=await other({...claim,role:'ops'},'room',r=>r.players.find(p=>p.id===ops)?.aircraftId===id);
  assert.equal(roster.seats.ops,null);
  const input=wing(null,'input');
  phone.send({t:'input',g:[0,0,1],aircraftId:hostId,role:'ops'});
  const received=await input;
  assert.equal(received.from,gunner);
  assert.equal(received.role,'gunner');
  const release=phone(null,'room',r=>!r.players.some(p=>p.id===id));
  wing.send({t:'leave'});
  const left=await release;
  for(const p of left.players.filter(p=>p.id!==hostId)){
    assert.equal(p.seat,'none');
    assert.equal(p.aircraftId,undefined);
  }
});

import { FrameWindow } from '../src/graphics/FrameWindow.ts';

import {BombRack,seaImpact,blastDamage} from '../src/game/BombRack.ts';
import {Scene as BombScene,Vector3 as BombVector} from 'three';

test('bomb follows inherited velocity, damages naval targets on the lead only and clears after impact',()=>{
  const position=new BombVector(0,49.05,0), velocity=new BombVector(0,0,-80);
  const p=seaImpact(position,velocity);
  assert.ok(Math.abs(p.z+80*Math.sqrt(10))<.01);
  assert.equal(blastDamage(56),0);
  const enemies=[{position:p,hp:95,kind:'gunboat'}];
  let splashes=0;
  const effects={enemies,spawnWaterSplash(){splashes++},spawnExplosion(){}};
  const water={getIslandCollisionHeight:()=>-10,getWaveHeight:()=>0};
  const rack=new BombRack(new BombScene());
  for(const lead of [false,true]){
    rack.release(position,velocity);
    for(let i=0;i<250;i++)rack.step(1/60,water,effects,0,0,lead,()=>{});
    assert.equal(enemies[0].hp<=0,lead);
  }
  assert.equal(splashes,2);
});

test('data saver keeps fast camera cadence at low resolution until the viewer stalls', () => {
  const feed=new FrameWindow(true);
  for(let i=0;i<14;i++){
    feed.sent(i*70);
    feed.displayed(i*70,i*70+42);
  }
  assert.equal(feed.roundTripMs,42);
  assert.equal(feed.compact,true);
  assert.equal(feed.intervalMs,65);
  feed.sent(1100);
  feed.sent(1170);
  assert.equal(feed.available(1200),false);
  assert.equal(feed.available(2000),true);
  assert.equal(feed.roundTripMs,undefined);
  assert.equal(feed.intervalMs,100);
});

test('camera feedback bounds in-flight images and tolerates skipped decodes', () => {
  const window = new FrameWindow();
  for (const stamp of [10, 80, 150]) window.sent(stamp);
  assert.equal(window.available(200), false);
  window.displayed(999, 210);
  assert.equal(window.available(210), false);
  window.displayed(150, 220);
  assert.equal(window.available(220), true);
  window.sent(230);
  window.sent(300);
  window.sent(370);
  assert.equal(window.available(400), false);
  assert.equal(window.available(1130), true);
  assert.equal(window.compact, true);
});

test('a slow crew member adapts independently and recovers after sustained low delay', () => {
  const gunner = new FrameWindow(), ops = new FrameWindow();
  for (const stamp of [0, 300]) {
    gunner.sent(stamp);
    gunner.displayed(stamp, stamp + 250);
  }
  assert.equal(gunner.compact, true);
  assert.equal(ops.compact, false);
  for (let i = 0; i < 12; i++) {
    const stamp = 600 + i * 100;
    assert.equal(gunner.compact, true);
    gunner.sent(stamp);
    gunner.displayed(stamp, stamp + 95);
  }
  assert.equal(gunner.compact, false);
});

test('Changing a callsign keeps seat, identity and ready state', {timeout:5000},async t=>{
  const open=await roomServer(t);
  const host=await open(),guest=await open();
  const {code}=await host({t:'host',name:'Kea'},'room');
  const room=await guest({t:'join',code,name:'Tui'},'room');
  const original=room.players.find(p=>!p.host);
  await guest({t:'ready',ready:true},'room');
  const renamed=host(null,'room',r=>r.players.some(p=>p.name==='Falcon'));
  await guest({t:'rename',name:'  Falcon  '},'room');
  const updated=(await renamed).players.find(p=>!p.host);
  assert.deepEqual(updated,{...original,name:'Falcon',ready:true});
});

test('Score return is private, single-use and cannot bypass the room lock', {timeout:5000},async t=>{
  const open=await roomServer(t);
  const host=await open(),wing=await open(),retry=await open(),other=await open();
  const {code}=await host({t:'host'},'room');
  const roster=host(null,'room',r=>r.players.length===2);
  const hello=await wing({t:'join',code,name:'Tui'},'welcome');
  const room=await roster;
  const original=room.players.find(p=>p.id===hello.id);
  assert.ok(original.scoreId && hello.scoreTicket);
  assert.ok(!JSON.stringify(room).includes(hello.scoreTicket));
  const left=host(null,'room',r=>r.players.length===1);
  wing.close();
  await left;
  await host({t:'lock',locked:true},'room');
  const join={t:'join',code,name:'Tui',scoreTicket:hello.scoreTicket};
  assert.equal((await retry(join,'error')).code,'ROOM_LOCKED');
  await host({t:'lock',locked:false},'room');
  const restored=await retry(join,'room');
  const back=restored.players.find(p=>!p.host);
  assert.notEqual(back.id,hello.id);
  assert.equal(back.scoreId,original.scoreId);
  assert.equal(back.ready,false);
  const replay=await other(join,'room');
  assert.equal(new Set(replay.players.map(p=>p.scoreId??p.id)).size,3);
});
