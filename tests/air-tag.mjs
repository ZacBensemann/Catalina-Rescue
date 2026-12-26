import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {TagRound, TagBot, readTagFrame, outside, order} from '../src/game/TagRound.ts';
import {packWorldSnapshot,unpackWorldSnapshot} from '../src/net/MultiplayerProtocol.ts';
import {gunsEnabled} from '../src/types.ts';
import {once} from 'node:events';
import {createRelayServer} from '../server/relay.mjs';

const pilot=(id,x=0,y=350,z=0)=>({id,position:new Vector3(x,y,z),velocity:new Vector3(0,0,-110)});
const sea=()=>0;
const start=()=>[pilot('lead'),pilot('wing',100),pilot('guest',300)];

test('Air Tag waits for two pilots and respects formation grace',()=>{
  const match=new TagRound(),p=start(), s=match.frame;
  match.advance(5,p.slice(0,1),sea);
  assert.equal(s.time,180);
  match.advance(4,p,sea);
  assert.equal(s.time,176);
  assert.equal(s.hold,0);
  assert.equal(s.rows[1].points,4);
  match.advance(1,p,sea);
  p[2].position.x=55;
  match.advance(.99,p,sea);
  assert.equal(s.target,'wing');
  match.advance(.01,p,sea);
  assert.equal(s.it,'wing');
  assert.equal(s.rows[0].tags,1);
  assert.equal(s.rows[0].points,10);
  assert.equal(s.grace,4);
  match.advance(4,p,sea);
  assert.equal(s.hold,0);
  match.advance(2,p,sea);
  assert.equal(s.it,'guest');
});

test('Air Tag range, intervening terrain and leaving the flight box reset a hold',()=>{
  const match=new TagRound(),p=start(),s=match.frame;
  match.advance(5,p,sea);
  assert.equal(s.hold,1);
  match.advance(.2,p,()=>360);
  assert.equal(s.hold,0);
  match.advance(1,p,sea);
  p[1].position.x=151;
  match.advance(.1,p,sea);
  assert.equal(s.hold,0);
  p[1].position.x=150;
  match.advance(1,p,sea);
  p[1].position.y=1400;
  const before=s.rows[1].points;
  match.advance(2,p,sea);
  assert.equal(s.rows[1].points,before);
  assert.equal(s.hold,0);
  assert.ok(outside(new Vector3(2000,30,1)));
});

test('Air Tag reseats a disconnected hunter and suspends crash scoring',()=>{
  const match=new TagRound(),p=start(),s=match.frame;
  match.advance(5,p,sea);
  match.crash('wing');
  assert.equal(s.hold,0);
  match.advance(5,p,sea);
  assert.equal(s.rows[1].points,5);
  match.advance(1,p.slice(1),sea);
  assert.equal(s.it,'wing');
  assert.equal(s.grace,3);
  assert.equal(s.rows.length,2);
});

test('Air Tag is unarmed even with a gun-equipped free flight loadout',()=>{
  assert.equal(gunsEnabled({sortie:'free',enemyFighters:0,enemyGunboats:0}),true);
  assert.equal(gunsEnabled({sortie:'free',nature:'tag',enemyFighters:9,enemyGunboats:1}),false);
});

test('A returning Air Tag hunter keeps points, loses the partial hold and resumes after grace',()=>{
  const match=new TagRound(), p=start().slice(0,2), s=match.frame;
  match.advance(30,[p[0]],sea);
  assert.equal(s.waiting,0);
  assert.equal(s.time,180);
  match.advance(6,p,sea);
  match.advance(5,p,sea);
  assert.equal(s.it,'wing');
  assert.equal(s.hold,1);
  const before=structuredClone(s.rows);
  match.advance(19,[p[0]],sea);
  assert.equal(s.time,169);
  assert.equal(s.waiting,1);
  assert.equal(s.hold,0);
  match.advance(.1,p,sea);
  assert.deepEqual(s.rows,before);
  assert.equal(s.it,'wing');
  assert.equal(s.waiting,0);
  assert.equal(s.grace,3.9);
  assert.equal(s.hold,0);
});

test('Opponent departure ends an active round exactly after the 20 s return window',()=>{
  const match=new TagRound(),p=start().slice(0,2),s=match.frame;
  p[1].position.x=500;
  match.advance(179.9,p,sea);
  match.advance(19.95,p.slice(0,1),sea);
  assert.ok(s.time>0 && s.waiting>0);
  match.advance(.05,p.slice(0,1),sea);
  assert.equal(s.time,0);
  assert.equal(s.waiting,0);
  assert.equal(s.rows.length,1);
  const final=structuredClone(s);
  match.advance(3,p,sea);
  assert.deepEqual(s,final);
  assert.deepEqual(readTagFrame(s),final);
});

test('Air Tag relay return ticket restores score and role across a real guest disconnect',
    {timeout:10000},async t=>{
  const relay=createRelayServer({serveGame:(_,r)=>r.end()});
  relay.listen(0,'127.0.0.1');
  await once(relay,'listening');
  const sockets=[];
  t.after(()=>{
    for(const socket of sockets)socket.close();
    relay.close();
  });
  async function connect(){
    const socket=new WebSocket('ws://127.0.0.1:'+relay.address().port);
    sockets.push(socket);
    await once(socket,'open');
    const send=packet=>socket.send(JSON.stringify(packet));
    const wait=(type,check=()=>true)=>new Promise(resolve=>{
      function receive(event){
        const packet=JSON.parse(event.data);
        if(packet.t!==type || !check(packet))return;
        socket.removeEventListener('message',receive);
        resolve(packet);
      }
      socket.addEventListener('message',receive);
    });
    return {send,wait,close:()=>socket.close()};
  }
  const host=await connect();
  host.send({t:'host',mode:'wingman',name:'Lead'});
  const {code,id}=await host.wait('welcome');
  async function join(ticket){
    const wing=await connect();
    wing.send({t:'join',code,name:'Wing',scoreTicket:ticket});
    const login=await wing.wait('welcome');
    const room=host.wait('room',r=>r.players.some(p=>p.id===login.id && p.ready));
    wing.send({t:'ready',ready:true});
    const player=(await room).players.find(p=>p.id===login.id);
    return {wing,login,player};
  }
  const first=await join();
  const m=new TagRound(),lead=pilot(id),s=m.frame;
  m.advance(6,[lead,pilot(first.player.scoreId,90)],sea);
  assert.equal(s.it,first.player.scoreId);
  const alone=host.wait('room',r=>r.players.length===1);
  first.wing.close();
  await alone;
  m.advance(4,[lead],sea);
  assert.equal(s.waiting,16);
  const second=await join(first.login.scoreTicket);
  assert.notEqual(second.login.id,first.login.id);
  assert.equal(second.player.scoreId,first.player.scoreId);
  m.advance(1,[lead,pilot(second.player.scoreId,90)],sea);
  const resumed=second.wing.wait('snap');
  host.send({t:'snap',x:{sortie:'free',nature:'tag',airTag:s}});
  const state=readTagFrame((await resumed).x.airTag);
  assert.equal(state.it,second.player.scoreId);
  assert.equal(state.rows[1].points,6);
  assert.equal(state.rows[0].points,11);
  assert.equal(state.waiting,0);
  assert.equal(state.time,173);
});

test('Air Tag finishes consistently at 30, 60 and 120 Hz, even on a long last frame',()=>{
  for(const rate of [30,60,120]){
    const match=new TagRound(),p=start();
    p[1].position.x=900;
    for(let i=0;i<rate*179;i++)match.advance(1/rate,p,sea);
    match.advance(2,p,sea);
    assert.equal(match.frame.time,0);
    assert.equal(match.frame.rows[1].points,180);
    const copy=structuredClone(match.frame);
    match.advance(1,p.slice(0,2),sea);
    match.crash('wing');
    assert.deepEqual(match.frame,copy);
    assert.deepEqual(readTagFrame(copy),copy);
  }
});

test('Air Tag standings favour points then tags, and reject malformed host state',()=>{
  const match=new TagRound();
  match.advance(5,start(),sea);
  const s=match.frame;
  assert.ok(order({points:5,tags:2},{points:5,tags:1})<0);
  for(const bad of [null,{}, {...s,hold:Infinity}, {...s,time:-1}, {...s,it:'ghost'},
    {...s,target:s.it}, {...s,rows:[s.rows[0],s.rows[0]]},
    {...s,rows:[{...s.rows[0],tags:NaN}]}, {...s,rows:Array(18).fill(s.rows[0])}]){
    assert.equal(readTagFrame(bad),undefined);
  }
});

test('All 16 pilots receive the same hunter, lock progress, score and final time via flight snapshots',()=>{
  const match=new TagRound();
  const pilots=Array.from({length:16},(_,i)=>pilot('pilot-'+i,90*i));
  const snapshot={
    tick:0,ship:{pos:pilots[0].position,vel:pilots[0].velocity,quat:{x:0,y:0,z:0,w:1},throttle:.7,hull:1,flaps:0},
    turret:{yaw:0,pitch:0,firing:false},objectives:[],enemies:[],
    mission:{state:'playing',missionTime:0,score:0,rescued:0,defused:0,enemiesDestroyed:0},
    extra:{sortie:'free',nature:'tag',flightId:42,airTag:match.frame}
  };
  for(let i=0;i<3600;i++){
    match.advance(.05,pilots,sea);
    snapshot.tick++;
    snapshot.mission.missionTime+=.05;
    const packet=JSON.stringify(packWorldSnapshot(snapshot,i*50));
    const guest=readTagFrame(unpackWorldSnapshot(JSON.parse(packet)).extra.airTag);
    assert.deepEqual(guest,match.frame);
    if(i===99)assert.equal(guest.target,'pilot-1');
    if(i===119){
      assert.equal(guest.it,'pilot-1');
      assert.equal(guest.rows[0].tags,1);
    }
  }
  assert.equal(match.frame.time,0);
});

test('Air Tag bots fly complete timed rounds and exchange the tag autonomously',()=>{
  for(const skill of ['cadet','veteran','ace']){
    const bots=[0,1,2].map(i=>new TagBot(i,skill,sea));
    const match=new TagRound();
    const p=[...bots,pilot('pilot')];
    const dt=1/30;
    for(let i=0;i<5400;i++){
      const t=i*dt;
      p[3].position.set(610*Math.sin(t*.17),335,610*Math.cos(t*.17));
      p[3].velocity.set(103.7*Math.cos(t*.17),0,-103.7*Math.sin(t*.17));
      for(const bot of bots){
        bot.step(dt,t,match.frame.it||bots[0].id,p);
        assert.ok(Number.isFinite(bot.position.length()));
        assert.ok(!outside(bot.position));
      }
      match.advance(dt,p,sea);
    }
    assert.equal(match.frame.time,0);
    const count=match.frame.rows.slice(0,3).reduce((n,r)=>n+r.tags,0);
    assert.ok(count>=1,skill+' bot tag count '+count);
  }
});
