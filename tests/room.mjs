import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {packShipPose,unpackShipPose} from '../src/net/MultiplayerProtocol.ts';

test('fighter gear extends the legacy pose without shifting flight fields',()=>{
  const pose=unpackShipPose([]);
  pose.flaps=.25;
  const old=packShipPose({...pose,gear:undefined});
  assert.equal(old.length,13);
  assert.equal(unpackShipPose(old).gear,0);
  const next=packShipPose({...pose,gear:.637});
  assert.deepEqual(next.slice(0,13),old);
  assert.equal(unpackShipPose(next).gear,.64);
  assert.equal(unpackShipPose([...old,2]).gear,1);
  assert.equal(unpackShipPose([...old,-1]).gear,0);
});
import {createArenaClock,createRelayServer} from '../server/relay.mjs';

import {arenaEvent,tickArena} from '../server/arena.mjs';

test('Bailout requires fresh altitude and damage, preserves assists and last attacker through rejoin, then resets',()=>{
  let state;
  const lead={id:'a',name:'Lead',sendRawText:s=>state=JSON.parse(s).data};
  const wing={id:'b',name:'Wing',seat:'wingman',scoreId:'wing',ready:true,sendRawText(){}};
  const ace={...wing,id:'c',name:'Ace',scoreId:'ace'};
  const room={hostId:'a',players:new Map([['a',lead],['b',wing],['c',ace]])};
  arenaEvent(room,lead,'arenaOpen',{map:'reach',teams:true},1000);
  const {id,rows}=room.arena;
  const send=(p,kind,t,data={})=>arenaEvent(room,p,kind,{id,life:rows.get(p.id).life,...data},t);
  const pose=(p,t,y=100,z=0)=>send(p,'arenaPose',t,{pose:[0,y,z,0,0,0,1,0,0,0]});
  pose(wing,3000);
  send(wing,'arenaBail',3001);
  assert.equal(rows.get('b').hp,100);
  for(const [p,t] of [[lead,3000],[ace,3100]]){
    pose(p,t,100,20);
    send(p,'arenaShot',t,{shot:[0,100,20,0,0,-1]});
    tickArena(room,t+100);
  }
  send(wing,'arenaBail',3600);
  assert.equal(rows.get('b').hp,72);
  room.players.delete('b');
  room.players.delete('c');
  tickArena(room,3620);
  wing.id='d';ace.id='e';
  room.players.set('d',wing);
  room.players.set('e',ace);
  tickArena(room,3640);
  pose(wing,3700,99);
  send(wing,'arenaBail',3701,{altitude:550});
  assert.equal(rows.get('d').hp,72);
  pose(wing,3800);
  send(wing,'arenaBail',3800,{killer:'a'});
  send(wing,'arenaBail',3801);
  send(wing,'arenaCrash',3802);
  tickArena(room,3803);
  assert.match(state.feed,/Wing bailed out.*Ace/);
  assert.equal(rows.get('e').kills,1);
  assert.equal(rows.get('e').assists,0);
  assert.equal(rows.get('a').assists,1);
  assert.equal(rows.get('d').deaths,1);
  assert.deepEqual(state.teams,{red:1,blue:0});
  tickArena(room,8799);
  const survivor=state.rows.find(r=>r.id==='d');
  assert.ok(survivor.bailed && survivor.shotDown);
  assert.equal(survivor.killerId,'e','public id of the credited shooter, not the assist or private score id');
  assert.equal(survivor.pose[1],100);
  assert.equal(survivor.seconds,1);
  tickArena(room,8800);
  const next=state.rows.find(r=>r.id==='d');
  assert.equal(next.bailed,undefined);
  assert.ok(!('killerId' in next));
  assert.equal(next.pose,null);
  assert.equal(next.hp,100);
  assert.notEqual(next.life,survivor.life);
});

test('An AI hit earns one free-for-all kill if its target bails',()=>{
  const lead={id:'a',name:'Lead',sendRawText(){}};
  const room={hostId:'a',players:new Map([['a',lead]])};
  arenaEvent(room,lead,'arenaOpen',{map:'reach',enemies:1},1000);
  const {id,rows,bots,bullets}=room.arena;
  const life=rows.get('a').life;
  arenaEvent(room,lead,'arenaPose',{id,life,pose:[0,550,0,0,0,0,1,0,0,0]},3100);
  bullets.push({x:0,y:550,z:20,u:0,v:0,w:-1,owner:bots[0].id,start:3100,at:3100});
  tickArena(room,3200);
  arenaEvent(room,lead,'arenaBail',{id,life},3201);
  arenaEvent(room,lead,'arenaBail',{id,life},3202);
  assert.equal(rows.get('a').deaths,1);
  assert.equal(bots[0].kills,1);
  assert.equal(rows.get('a').killerId,bots[0].id);
});

test('Water repair needs eight continuous seconds of idle, slow, unopposed contact per life',()=>{
  let state;
  const lead={id:'a',name:'Lead',sendRawText:s=>state=JSON.parse(s).data};
  const wing={id:'b',scoreId:'pilot',name:'Wing',seat:'wingman',ready:true,sendRawText(){}};
  const room={hostId:'a',players:new Map([['a',lead],['b',wing]])};
  arenaEvent(room,lead,'arenaOpen',{map:'reach',teams:true},1000);
  const {id,rows}=room.arena;
  const send=(p,kind,data,t)=>arenaEvent(room,p,kind,{id,life:rows.get(p.id).life,...data},t);
  const dock=(t,moored=true,y=2,vx=0,vy=0,vz=0)=>{
    send(wing,'arenaPose',{moored,pose:[0,y,0,0,0,0,1,vx,vy,vz]},t);
    tickArena(room,t);
    return state.rows.find(r=>r.id===wing.id).repair;
  };
  const hit=t=>{
    send(lead,'arenaPose',{pose:[0,2,20,0,0,0,1,0,0,0]},t);
    send(lead,'arenaShot',{shot:[-12,5,20,0,0,-1]},t);
  };
  const pilot=rows.get('b'),{life,shield}=pilot;
  assert.equal(dock(3000),undefined);
  hit(3000);
  tickArena(room,3100);
  assert.equal(pilot.hp,86);
  for(const invalid of [[false],[true,8],[true,-4],[true,2,6,0,6],[true,2,0,-5]]){
    const t=pilot.at+200;
    assert.equal(dock(t),8);
    assert.equal(dock(t+100,...invalid),undefined);
  }
  assert.equal(dock(4700),8);
  send(wing,'arenaShot',{shot:[0,2,0,0,0,-1]},4700);
  tickArena(room,4750);
  assert.equal(state.rows[1].repair,undefined);
  assert.equal(dock(5000),8);
  tickArena(room,5501);
  assert.equal(state.rows[1].repair,undefined);
  for(let t=5600;t<=13100;t+=500)dock(t);
  assert.equal(state.rows[1].repair,1);
  hit(13500);
  assert.equal(dock(13600),undefined);
  assert.equal(pilot.hp,72);
  assert.deepEqual(pilot.surfaces,[28,0,0]);
  assert.ok(pilot.hits.has('a'));
  for(let t=14000;t<=21500;t+=500)dock(t);
  tickArena(room,21999);
  assert.equal(pilot.hp,72);
  assert.equal(dock(22000),0);
  assert.equal(state.rows[1].hp,100);
  assert.equal(pilot.surfaces,undefined);
  assert.equal(pilot.hits,undefined);
  assert.equal(pilot.lastHitBy,undefined);
  assert.equal(pilot.life,life);
  assert.equal(pilot.shield,shield);
  assert.deepEqual(state.teams,{red:0,blue:0});
  assert.equal(dock(23999),0);
  assert.equal(dock(24000),undefined);
  hit(24000);
  tickArena(room,24100);
  assert.equal(pilot.hp,86);
  for(let t=24200;t<=31700;t+=500)dock(t);
  room.players.delete('b');
  tickArena(room,31800);
  wing.id='c';
  room.players.set('c',wing);
  tickArena(room,31900);
  assert.equal(dock(32200),8);
  send(wing,'arenaCrash',{},32300);
  tickArena(room,32300);
  assert.equal(state.rows[1].repair,undefined);
  tickArena(room,37300);
  assert.equal(dock(37400),undefined);
});

test('Arena tracks banked wingtip and tail damage across reconnect until respawn',()=>{
  let snapshot;
  const host={id:'a',name:'Lead',sendRawText:s=>snapshot=JSON.parse(s).data};
  const wing={id:'b',scoreId:'pilot',name:'Wing',seat:'wingman',ready:true,sendRawText(){}};
  const room={hostId:'a',players:new Map([['a',host],['b',wing]])};
  arenaEvent(room,host,'arenaOpen',{map:'reach'},1000);
  const {id,rows}=room.arena;
  const send=(p,kind,data,t)=>arenaEvent(room,p,kind,{id,life:rows.get(p.id).life,...data},t);
  const fire=(x,y,t)=>{
    send(host,'arenaPose',{pose:[0,550,20,0,0,0,1,0,0,0]},t);
    // 90 degree bank. Local (x,y) becomes (-y,x).
    send(wing,'arenaPose',{pose:[0,550,0,0,0,Math.SQRT1_2,Math.SQRT1_2,0,0,0]},t);
    send(host,'arenaShot',{shot:[-y,550+x,20,0,0,-1]},t);
    tickArena(room,t+50);
    tickArena(room,t+100);
  };
  fire(14,3,3000);
  assert.equal(rows.get('b').hp,100);
  fire(-12,3,3100);
  fire(12,3,3200);
  fire(0,3,3300);
  fire(-6,3,3400);
  fire(0,0,3500);
  assert.deepEqual(snapshot.rows[1].surfaces,[28,14,14]);
  assert.equal(snapshot.rows[1].hp,30);
  room.players.delete('b');
  tickArena(room,3601);
  wing.id='c';
  room.players.set('c',wing);
  tickArena(room,3602);
  assert.deepEqual(snapshot.rows[1].surfaces,[28,14,14]);
  send(wing,'arenaCrash',{},3700);
  tickArena(room,8700);
  assert.equal(snapshot.rows[1].hp,100);
  assert.equal('surfaces' in snapshot.rows[1],false);
});

test('Arena relay owns scores and independent respawns, rejects stale lives and spoofed hits',()=>{
  const wires=[];
  const host={id:'a',name:'Lead',sendRawText:s=>wires.push(JSON.parse(s))};
  const wing={id:'b',name:'Wing',seat:'wingman',ready:true,sendRawText(){}};
  const room={hostId:'a',players:new Map([['a',host],['b',wing]])};
  arenaEvent(room,wing,'arenaOpen',{map:'reach'},1000);
  assert.equal(room.arena,undefined);
  arenaEvent(room,host,'arenaOpen',{map:'reach'},1000);
  const {id,rows}=room.arena;
  const a=rows.get('a'),b=rows.get('b'),life=a.life;
  assert.equal('teams' in wires[0].data,false);
  assert.equal('team' in wires[0].data.rows[0],false);
  assert.ok(wires[0].data.rows.every(r=>!('killerId' in r)));
  const send=(p,kind,data,now)=>arenaEvent(room,p,kind,{id,life:rows.get(p.id).life,...data},now);
  send(wing,'arenaState',{rows:[]},1500);
  assert.equal(wires.length,1);
  for(let t=3000;t<3800;t+=100){
    send(host,'arenaPose',{pose:[0,550,-15,0,0,0,1,0,0,0]},t);
    send(wing,'arenaPose',{pose:[0,550,0,0,0,0,1,0,0,0]},t);
    send(wing,'arenaShot',{shot:[0,550,0,0,0,-1]},t);
    tickArena(room,t+80);
  }
  assert.equal(a.hp,0);
  assert.equal(a.shotDown,true);
  assert.equal(wires.at(-1).data.rows[0].killerId,wing.id);
  assert.equal(a.deaths,1);
  assert.equal(b.kills,1);
  tickArena(room,8779);
  assert.equal(a.hp,0);
  assert.equal(wires.at(-1).data.rows[0].killerId,wing.id);
  tickArena(room,8780);
  assert.equal(a.shotDown,undefined);
  assert.ok(wires.at(-1).data.rows.every(r=>!('killerId' in r)));
  assert.notEqual(a.life,life);
  send(host,'arenaCrash',{life},8790);
  assert.equal(a.hp,100);
  assert.equal(b.kills,1);
  b.hp=58;
  wing.ready=false;
  tickArena(room,8791);
  assert.equal(rows.has(wing.id),false);
  wing.ready=true;
  tickArena(room,8792);
  assert.equal(rows.get(wing.id).kills,1);
  assert.equal(rows.get(wing.id).hp,58);
  assert.equal(rows.get(wing.id).shield,b.shield);
  assert.notEqual(rows.get(wing.id).life,b.life);
  arenaEvent(room,host,'arenaStop',{},8800);
  assert.equal(room.arena,null);
});

test('Team arena balances pilots, ignores friendly hits and retains scores through departures and respawns',()=>{
  let state;
  const host={id:'a',name:'Lead',sendRawText:s=>{
    const msg=JSON.parse(s);
    if(msg.kind==='arenaState')state=msg.data;
  }};
  const wing=id=>({id,name:id,seat:'wingman',ready:true,sendRawText(){}});
  const enemy=wing('b'),ally={...wing('c'),scoreId:'returning'};
  const room={hostId:'a',players:new Map([host,enemy,ally].map(p=>[p.id,p]))};
  arenaEvent(room,host,'arenaOpen',{map:'reach',teams:true},1000);
  assert.deepEqual(state.teams,{red:0,blue:0});
  assert.deepEqual(state.rows.map(r=>r.team),['red','blue','red']);
  const {id,rows}=room.arena;
  const send=(p,kind,data,t)=>arenaEvent(room,p,kind,{id,life:rows.get(p.id).life,...data},t);
  for(let t=3000;t<=4400;t+=200){
    for(const [p,z] of [[ally,0],[host,-14],[enemy,-30]])
      send(p,'arenaPose',{pose:[0,550,z,0,0,0,1,0,0,0]},t);
    send(ally,'arenaShot',{shot:[0,550,0,0,0,-1]},t);
    tickArena(room,t+80);
    tickArena(room,t+140);
  }
  assert.equal(rows.get('a').hp,100);
  assert.equal(rows.get('b').hp,0);
  assert.deepEqual(state.teams,{red:1,blue:0});
  room.players.delete('c');
  tickArena(room,4600);
  assert.deepEqual(state.teams,{red:1,blue:0});
  room.players.set('d',wing('d'));
  room.players.set('e',{...ally,id:'e'});
  tickArena(room,4700);
  assert.equal(rows.get('d').team,'blue');
  assert.equal(rows.get('e').team,'red');
  assert.equal(rows.get('e').kills,1);
  assert.equal(state.rows.find(r=>r.id==='b').killerId,'c','killer identity is frozen at death');
  const downedLife=rows.get('b').life;
  enemy.ready=false;
  tickArena(room,4750);
  enemy.ready=true;
  tickArena(room,4800);
  const returning=state.rows.find(r=>r.id==='b');
  assert.equal(returning.life,downedLife);
  assert.equal(returning.shotDown,true);
  assert.equal(returning.killerId,'c');
  send(host,'arenaCrash',{killerId:'e'},5000);
  tickArena(room,9540);
  assert.equal(rows.get('a').hp,0);
  assert.ok(!('killerId' in state.rows.find(r=>r.id==='a')));
  assert.equal(rows.get('b').hp,100);
  assert.equal(rows.get('b').team,'blue');
  assert.deepEqual(state.teams,{red:1,blue:0});
});

test('arena clock corrects drift, limits catch-up and sleeps without active rooms',t=>{
  let monotonic=0,wall=1000;
  t.mock.method(Date,'now',()=>wall);
  const pending=new Map();
  t.mock.method(globalThis,'setTimeout',(fn,delay)=>{
    const timer={unref(){}};
    pending.set(timer,{fn,delay});
    return timer;
  });
  t.mock.method(globalThis,'clearTimeout',timer=>pending.delete(timer));
  const clock=createArenaClock(()=>monotonic);
  function run(delay,at){
    assert.equal(pending.size,1);
    const [[timer,task]]=pending;
    assert.equal(task.delay,delay);
    pending.delete(timer);
    monotonic=at;
    wall=1000+at;
    task.fn();
  }
  const host={id:'host',name:'Lead',sendRawText(){}};
  const room={hostId:host.id,players:new Map([[host.id,host]]),betaEndsAt:1300};
  arenaEvent(room,host,'arenaOpen',{map:'reach',enemies:1},wall);
  assert.equal(pending.size,0);
  clock.add(room);
  clock.add(room);
  run(50,62);
  assert.equal(room.arena.time,1062);
  run(38,100);
  run(50,295);
  assert.equal(room.arena.winner,undefined);
  run(25,320);
  assert.equal(room.arena.time,1300);
  assert.equal(room.arena.betaEnded,true);
  clock.remove(room);
  assert.equal(pending.size,0);
  monotonic=600;
  clock.add(room);
  run(50,650);
  clock.close();
  clock.add(room);
  assert.equal(pending.size,0);
});

test('Normal results return after 12 seconds, rematches cancel and Quick Play keeps voting',t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000});
  const clock=createArenaClock(Date.now);
  const events=[];
  const host={id:'host',name:'Lead',sendRawText:raw=>events.push(JSON.parse(raw).kind)};
  const room={hostId:host.id,players:new Map([[host.id,host]]),arenaClock:clock};
  const launch=quickPlay=>{
    arenaEvent(room,host,'arenaOpen',{map:'reach',enemies:1,quickPlay});
    clock.add(room);
    room.arena.winner='draw';
    t.mock.timers.tick(50);
  };
  launch(false);
  arenaEvent(room,host,'arenaRematch',{id:room.arena.id});
  const rematch=room.arena;
  t.mock.timers.tick(12000);
  assert.equal(room.arena,rematch);
  rematch.winner='draw';
  t.mock.timers.tick(50);
  t.mock.timers.tick(11999);
  assert.ok(room.arena);
  t.mock.timers.tick(50);
  assert.equal(room.arena,null);
  assert.deepEqual(events.slice(-2),['returnToLobby','arenaClosed']);
  launch(true);
  t.mock.timers.tick(12100);
  assert.ok(room.arena.settings.quickPlay.vote);
  assert.equal(events.filter(kind=>kind==='returnToLobby').length,1);
  clock.close();
});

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

test('a departing host at cutoff settles the draw before the next relay tick',{timeout:5000},async t=>{
  const start=Math.floor(performance.timeOrigin);
  let now=start;
  t.mock.method(Date,'now',()=>now);
  const duration=process.env.MAYDAY_BETA_SECONDS;
  process.env.MAYDAY_BETA_SECONDS='10';
  let open;
  try{
    open=await roomServer(t);
  }finally{
    if(duration===undefined)delete process.env.MAYDAY_BETA_SECONDS;
    else process.env.MAYDAY_BETA_SECONDS=duration;
  }
  const host=await open(),wing=await open();
  const {code}=await host({t:'host',mode:'wingman'},'room');
  const {id}=await wing({t:'join',code},'welcome');
  await wing({t:'ready',ready:true},'room',r=>r.players.some(p=>p.id===id && p.ready));
  const state=wing(null,'evt',m=>m.kind==='arenaState');
  host.send({t:'evt',kind:'arenaOpen',data:{map:'reach'}});
  assert.equal((await state).data.rows.length,2);
  const outcome=wing(null,'evt',m=>m.kind==='arenaState' && m.data.betaSeconds===0);
  const promotion=wing(null,'room',r=>r.hostId===id);
  const updated=wing(null,'evt',m=>m.kind==='arenaState' && m.data.rows.length===1);
  now=start+10000;
  host.send({t:'leave'});
  const first=await Promise.race([outcome,promotion]);
  assert.equal(first.t,'evt');
  assert.equal(first.data.winner,'draw');
  assert.equal(first.data.rows.length,2);
  await promotion;
  const next=await updated;
  assert.equal(next.data.winner,'draw');
  assert.equal(next.data.winnerId,undefined);
});

test('Active arena promotes the oldest ready pilot, keeps passengers and lives, then closes without eligible pilots',{timeout:5000},async t=>{
  const open=await roomServer(t);
  const host=await open(),standby=await open(),wing=await open(),gun=await open(),ops=await open(),oldGun=await open();
  const {code,hostId}=await host({t:'host'},'room');
  async function seat(request,role,aircraftId){
    const {id}=await request({t:'join',code},'welcome');
    // Joining may already have assigned this seat. CrewLink explicitly
    // confirms readiness even when claiming the same seat changes nothing.
    const roster=await request({t:'claim',role,aircraftId},'room',r=>r.players.some(p=>
      p.id===id && p.seat===role && p.aircraftId===aircraftId));
    if(!roster.players.find(p=>p.id===id).ready)
      await request({t:'ready',ready:true},'room',r=>r.players.some(p=>p.id===id && p.ready));
    return id;
  }
  const standbyId=await seat(standby,'wingman');
  const id=await seat(wing,'wingman');
  const gunner=await seat(gun,'gunner',id);
  const operator=await seat(ops,'ops',id);
  const passenger=await seat(oldGun,'gunner',hostId);
  await host({t:'lock',locked:true},'room');
  const state=wing(null,'evt',m=>m.kind==='arenaState');
  host.send({t:'evt',kind:'arenaOpen',data:{map:'reach'}});
  const initial=(await state).data;
  const life=initial.rows.find(r=>r.id===id).life;
  await standby({t:'ready',ready:false},'room',r=>r.players.some(p=>p.id===standbyId && !p.ready));
  const promotion=wing(null,'room',r=>r.hostId===id);
  host.close();
  const roster=await promotion;
  assert.equal(roster.code,code);
  assert.equal(roster.locked,true);
  assert.equal(roster.players.filter(p=>p.host).length,1);
  assert.equal(roster.players.find(p=>p.host).seat,'pilot');
  assert.deepEqual(roster.seats,{pilot:id,gunner,ops:operator});
  const released=roster.players.find(p=>p.id===passenger);
  assert.equal(released.seat,'none');
  assert.equal(released.ready,false);
  const current=(await wing(null,'evt',m=>m.kind==='arenaState' && m.data.rows.length===1)).data;
  assert.equal(current.id,initial.id);
  assert.equal(current.rows[0].life,life);
  const input=wing(null,'input');
  gun.send({t:'input',g:[0,0,1]});
  assert.equal((await input).from,gunner);
  assert.equal((await standby({t:'lock',locked:false},'error')).code,'HOST_ONLY');
  await wing({t:'lock',locked:false},'room');
  const closed=gun(null,'closed');
  wing.send({t:'leave'});
  assert.equal((await closed).reason,'host_left');
});

test('Former lead returns with score and respawn delay, promoted lead can end and restart cleanly',{timeout:5000},async t=>{
  const open=await roomServer(t);
  const host=await open(),wing=await open(),retry=await open();
  const {code,id,scoreTicket}=await host({t:'host'},'welcome');
  assert.ok(scoreTicket);
  const {id:next}=await wing({t:'join',code},'welcome');
  await wing({t:'claim',role:'wingman'},'room',r=>r.players.some(p=>p.id===next && p.ready));
  const launch={t:'evt',kind:'arenaOpen',data:{map:'reach'}};
  const initial=(await host(launch,'evt',m=>m.kind==='arenaState')).data;
  const life=initial.rows.find(p=>p.id===id).life;
  await host({t:'evt',kind:'arenaCrash',data:{id:initial.id,life}},'evt',
    m=>m.kind==='arenaState' && m.data.rows.some(p=>p.id===id && p.deaths===1));
  const promoted=wing(null,'room',r=>r.hostId===next);
  host.close();
  await promoted;
  const {id:returned}=await retry({t:'join',code,scoreTicket},'welcome');
  const resumed=(await retry({t:'claim',role:'wingman'},'evt',m=>m.kind==='arenaState')).data;
  assert.equal(resumed.id,initial.id);
  assert.equal(resumed.rows.length,2);
  const row=resumed.rows.find(p=>p.id===returned);
  assert.equal(row.deaths,1);
  assert.equal(row.hp,0);
  assert.ok(row.seconds>0);
  const stop={t:'evt',kind:'arenaStop'};
  const closed=retry(null,'evt',m=>m.kind==='arenaClosed');
  wing.send(stop);
  assert.equal((await closed).data.id,initial.id);
  const fresh=(await wing(launch,'evt',m=>m.kind==='arenaState' && m.data.id!==initial.id)).data;
  assert.ok(fresh.rows.every(p=>p.hp===100 && !p.kills && !p.deaths));
  await wing(stop,'evt',m=>m.kind==='arenaClosed');
  const ended=retry(null,'closed');
  wing.close();
  assert.equal((await ended).reason,'host_disconnected');
});

test('Only the host can return all seats to the lobby, preserving the room across flights',{timeout:5000},async t=>{
  const open=await roomServer(t);
  const host=await open(),wing=await open(),gun=await open();
  const {code,hostId}=await host({t:'host'},'room');
  const {id}=await wing({t:'join',code},'welcome');
  await wing({t:'claim',role:'wingman'},'room',r=>r.players.some(p=>p.id===id && p.ready));
  const {id:passenger}=await gun({t:'join',code},'welcome');
  await gun({t:'claim',role:'gunner',aircraftId:id},'room',
    r=>r.players.some(p=>p.id===passenger && p.aircraftId===id));
  const before=await host({t:'lock',locked:true},'room');
  const request={t:'evt',kind:'returnToLobby',from:hostId,to:id,data:{id:'ignored'}};
  async function recall(){
    const replies=[host,wing,gun].map(player=>player(null,'evt',m=>m.kind==='returnToLobby'));
    host.send(request);
    for(const event of await Promise.all(replies))
      assert.deepEqual(event,{t:'evt',kind:'returnToLobby',from:hostId,data:{}});
  }
  await recall(); // Non-arena flights use the same message.
  const launch={t:'evt',kind:'arenaOpen',data:{map:'reach',quickPlay:true}};
  const initial=await host(launch,'evt',m=>m.kind==='arenaState');
  assert.equal((await wing(request,'error')).code,'HOST_ONLY');
  const closed=host(null,'evt',m=>m.kind==='arenaClosed');
  await recall();
  assert.equal((await closed).data.id,initial.data.id);
  const after=await host({t:'lock',locked:false},'room');
  assert.equal(after.code,code);
  assert.deepEqual(after.players,before.players);
  await host(launch,'evt',m=>m.kind==='arenaState' && m.data.id!==initial.data.id);
});

test('Outside an active arena the host still closes the room even with ready pilots',{timeout:5000},async t=>{
  const open=await roomServer(t);
  const host=await open(),wing=await open();
  const {code}=await host({t:'host'},'room');
  await wing({t:'join',code},'room');
  await wing({t:'claim',role:'wingman'},'room');
  const closed=wing(null,'closed');
  host.close();
  assert.equal((await closed).reason,'host_disconnected');
});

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

test('Wing kit belongs to its pilot, survives ready changes and clears on room exit',{timeout:5000},async t=>{
  const open=await roomServer(t);
  const host=await open(),guest=await open(),other=await open();
  const {code}=await host({t:'host',name:'Kea'},'room');
  await guest({t:'join',code,name:'Tui'},'room');
  guest.send({t:'wingKit',kit:'gunship'});
  const claim={t:'claim',role:'wingman'};
  const initial=await guest(claim,'room');
  assert.equal(initial.players[1].wingKit,'standard');
  await other({t:'join',code,name:'Kiwi'},'room');
  const roster=await other(claim,'room');
  const seen=host(null,'room',r=>r.players[1]?.wingKit==='gunship');
  guest.send({t:'wingKit',kit:'gunship',id:roster.players[2].id});
  const updated=await seen;
  assert.deepEqual(updated.players.map(p=>p.wingKit),[undefined,'gunship','standard']);
  assert.equal(updated.players[1].ready,true);
  guest.send({t:'wingKit',kit:'invalid'});
  for(const ready of [false,true]){
    const state=await guest({t:'ready',ready},'room',r=>r.players[1]?.ready===ready);
    assert.equal(state.players[1].wingKit,'gunship');
  }
  assert.equal((await guest({t:'wingKit',kit:'scout'},'room')).players[1].wingKit,'scout');
  const left=host(null,'room',r=>r.players.length===2);
  guest.send({t:'leave'});
  await left;
  await guest({t:'join',code,name:'Tui'},'room');
  assert.equal((await guest(claim,'room')).players[2].wingKit,'standard');
});

test('Map votes are per member, independent of seat and scoped to one room',{timeout:5000},async t=>{
  const open=await roomServer(t);
  const host=await open(),guest=await open();
  const {code}=await host({t:'host',name:'Kea'},'room');
  await guest({t:'join',code,name:'Tui'},'room');
  const votes=r=>r.players.map(p=>p.mapVote);
  const hostVote=guest(null,'room',r=>votes(r)[0]==='coral');
  host.send({t:'voteMap',map:'coral'});
  assert.deepEqual(votes(await hostVote),['coral',undefined]);
  const observed=host(null,'room',r=>votes(r)[1]==='reach');
  await guest({t:'voteMap',map:'reach'},'room');
  assert.deepEqual(votes(await observed),['coral','reach']);
  guest.send({t:'voteMap',map:'reach'});
  guest.send({t:'voteMap',map:'invalid'});
  const ready=await guest({t:'ready',ready:true},'room');
  assert.equal(ready.players[1].ready,true);
  assert.deepEqual(votes(ready),['coral','reach']);
  const claimed=await guest({t:'claim',role:'wingman'},'room');
  assert.deepEqual(votes(claimed),['coral','reach']);
  assert.deepEqual(votes(await guest({t:'voteMap',map:'spires'},'room')),['coral','spires']);
  for(const map of ['fjord','rift']){
    assert.deepEqual(votes(await guest({t:'voteMap',map},'room')),['coral',map]);
  }
  assert.deepEqual(votes(await guest({t:'voteMap',map:null},'room')),['coral',undefined]);
  await guest({t:'voteMap',map:'lagoon'},'room');
  const left=host(null,'room',r=>r.players.length===1);
  guest.send({t:'leave'});
  assert.deepEqual(votes(await left),['coral']);
  assert.deepEqual(votes(await guest({t:'join',code,name:'Tui'},'room')),['coral',undefined]);
});

test('Fjord Run and Rift Valley carry through a hosted launch to both pilots',{timeout:5000},async t=>{
  const open=await roomServer(t);
  const host=await open(),guest=await open();
  const {code}=await host({t:'host',mode:'wingman'},'room');
  const {id}=await guest({t:'join',code},'welcome');
  await guest({t:'ready',ready:true},'room',r=>r.players.some(p=>p.id===id && p.ready));
  for(const map of ['fjord','rift']){
    const received=[host,guest].map(p=>p(null,'evt',m=>m.kind==='arenaState' && m.data.map===map));
    host.send({t:'evt',kind:'arenaOpen',data:{map,enemies:1}});
    const [lead,wing]=await Promise.all(received);
    assert.equal(lead.data.id,wing.data.id);
    assert.equal(wing.data.rows.length,3);
  }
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
