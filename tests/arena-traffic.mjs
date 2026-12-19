import assert from 'node:assert/strict';
import test from 'node:test';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {writeTextFrame} from '../server/relay.mjs';

function setup(){
  const room={hostId:'host',players:new Map()};
  function join(id){
    const client={
      id,seat:id===room.hostId?'pilot':'wingman',name:id,ready:true,
      frames:[],messages:[],writableLength:0,
      write(frame){this.frames.push(frame);},
      sendRawText(text,options){
        if(writeTextFrame(this,text,options))this.messages.push(JSON.parse(text));
      }
    };
    room.players.set(id,client);
    return client;
  }
  const lead=join('host'),wing=join('wing');
  arenaEvent(room,lead,'arenaOpen',{map:'lagoon',teams:true},1000);
  const send=(p,kind,now,data={})=>arenaEvent(room,p,kind,
    {id:room.arena.id,life:room.arena.rows.get(p.id).life,...data},now);
  return {room,lead,wing,join,send};
}

const pose=[0,500,50,0,0,0,1,0,0,-70];

test('Compact tracer coordinates never turn a near miss into a hit',()=>{
  const {room,lead,wing,send}=setup();
  send(lead,'arenaPose',3100,{pose});
  send(wing,'arenaPose',3100,{pose:[0,500,0,0,0,0,1,0,0,0]});
  // Only the rounded path touches the 10.5 m hull radius.
  const shot=Object.freeze([10.5041,500.0002323,50.0000005,.000003812,.00000471,-.99999999998]);
  send(lead,'arenaShot',3100,{shot});
  const tracer=wing.messages.at(-1).data.shot;
  assert.deepEqual(tracer,[10.5,500,50,0,0,-1]);
  assert.ok(JSON.stringify(tracer).length<JSON.stringify(shot).length);
  const {x,y,z,u,v,w}=room.arena.bullets[0];
  assert.deepEqual([x,y,z,u,v,w],shot);
  for(let t=3150;t<=3400;t+=50)tickArena(room,t);
  assert.equal(room.arena.rows.get(wing.id).hp,100);
  assert.equal(room.arena.rows.get(lead.id).gunHits,0);
  send(lead,'arenaShot',3450,{shot:[-.12345,500,50,Math.SQRT1_2,0,-Math.SQRT1_2]});
  assert.deepEqual(wing.messages.at(-1).data.shot,[-.12,500,50,.70711,0,-.70711]);
});

test('Congestion drops tracers before states and never delays a healthy pilot',()=>{
  const {room,lead,wing,send}=setup();
  assert.equal(lead.frames[0],wing.frames[0]);
  send(lead,'arenaPose',3100,{pose});
  const fire=now=>send(lead,'arenaShot',now,{shot:[0,500,50,0,0,-1]});
  fire(3100);
  assert.equal(wing.messages.at(-1).kind,'arenaTracer');
  wing.writableLength=512;
  fire(3200);
  assert.equal(wing.frames.length,2);
  tickArena(room,3250);
  assert.equal(wing.frames.length,3);
  assert.equal(lead.frames.at(-1),wing.frames.at(-1));
  wing.writableLength=2*wing.frames.at(-1).length;
  tickArena(room,3300);
  assert.equal(wing.frames.length,3);
  assert.equal(lead.frames.length,3);
  wing.writableLength=0;
  tickArena(room,3350);
  assert.equal(wing.frames.length,4);
  assert.equal(lead.frames.at(-1),wing.frames.at(-1));
});

test('Final results bypass congestion, idle at 2 Hz and reach new pilots immediately',()=>{
  const {room,lead,wing,join}=setup();
  room.betaEndsAt=3000;
  wing.writableLength=1e6;
  tickArena(room,3000);
  assert.equal(wing.messages.at(-1).data.winner,'draw');
  for(let i=1;i<=20;i++)tickArena(room,3000+i*50);
  assert.equal(lead.frames.length,4);
  assert.equal(wing.frames.length,2);
  const late=join('late');
  tickArena(room,4050);
  assert.equal(late.messages[0].data.winner,'draw');
  assert.equal(lead.messages.at(-1).data.rows.length,3);
  assert.equal(wing.frames.length,3);
});

test('An active aircraft disappears after the same 750 ms window used for hits',()=>{
  const {room,lead,wing,send}=setup();
  const visible=()=>wing.messages.at(-1).data.rows.find(r=>r.id===lead.id).pose;
  send(lead,'arenaPose',3100,{pose});
  tickArena(room,3850);
  assert.deepEqual(visible(),pose);
  tickArena(room,3851);
  assert.equal(visible(),null);
  send(lead,'arenaPose',3900,{pose});
  tickArena(room,3900);
  assert.deepEqual(visible(),pose);
});

test('Only fighter wrecks append a model marker to the shared ten-element pose',()=>{
  const {room,lead,wing,send}=setup();
  send(lead,'arenaPose',3100,{pose});
  send(lead,'arenaCrash',3200);
  send(lead,'arenaKit',3300,{model:'mustang',weapon:'heavy'});
  tickArena(room,8200);
  send(lead,'arenaPose',8300,{pose});
  send(lead,'arenaCrash',8400);
  tickArena(room,8400);
  const [ship,fighter]=wing.messages.at(-1).data.wrecks;
  assert.deepEqual(ship.slice(4),pose);
  assert.deepEqual(fighter.slice(4),[...pose,1]);
});
