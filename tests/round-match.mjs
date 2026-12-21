import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';

function battle(settings={}){
  const room={hostId:'host',players:new Map()};
  function join(id){
    const pilot={id,scoreId:id,name:id,ready:true,seat:id===room.hostId?'pilot':'wingman',
      sendRawText(raw){
        const packet=JSON.parse(raw);
        if(packet.kind==='arenaState')pilot.state=packet.data;
      }};
    room.players.set(id,pilot);
    return pilot;
  }
  const host=join('host'),wing=join('wing');
  arenaEvent(room,host,'arenaOpen',{map:'coral',teams:true,minutes:1,...settings},1000);
  function send(p,kind,now,data){
    const {id,rows}=p.state;
    arenaEvent(room,p,kind,{id,life:rows.find(r=>r.id===p.id).life,...data},now);
  }
  function score(now){
    for(let i=0;i<8;i++,now+=100){
      send(host,'arenaPose',now,{pose:[0,500,-15,0,0,0,1,0,0,0]});
      send(wing,'arenaPose',now,{pose:[0,500,0,0,0,0,1,0,0,0]});
      send(wing,'arenaShot',now,{shot:[0,500,0,0,0,-1]});
      tickArena(room,now+80);
    }
  }
  return {room,host,wing,join,score,send};
}

test('Timed matches require a supported numeric team duration',()=>{
  for(const minutes of [0,-1,2,1.5,16,'1',null,undefined])
    assert.equal(battle({minutes}).wing.state.clock,undefined);
  assert.equal(battle({teams:false}).host.state.clock,undefined);
  for(const minutes of [1,3,5,7,10,15])
    assert.deepEqual(battle({minutes}).wing.state.clock,{seconds:minutes*60,overtime:false});
});

test('Late arrivals share the deadline and the leader wins at expiry',()=>{
  const {host,room,score,join}=battle();
  score(4000);
  const late=join('late');
  tickArena(room,60999);
  for(const p of [host,late]){
    assert.deepEqual(p.state.clock,{seconds:1,overtime:false});
    assert.equal(p.state.winner,undefined);
  }
  tickArena(room,61000);
  assert.equal(host.state.winner,'blue');
  assert.equal(late.state.winner,'blue');
  assert.deepEqual(host.state.clock,{seconds:0,overtime:false});
});

test('A tied team match stays live until the next kill, then resets on rematch',()=>{
  const {host,wing,room,score,send}=battle();
  const {id}=host.state;
  tickArena(room,61000);
  assert.deepEqual(wing.state.clock,{seconds:0,overtime:true});
  assert.equal(host.state.winner,undefined);
  score(62000);
  assert.equal(host.state.winner,'blue');
  assert.equal(wing.state.winner,'blue');
  assert.equal(host.state.teams.blue,1);
  send(host,'arenaRematch',65000);
  assert.notEqual(wing.state.id,id);
  assert.equal(wing.state.winner,undefined);
  assert.deepEqual(wing.state.clock,{seconds:60,overtime:false});
  assert.deepEqual(wing.state.teams,{red:0,blue:0});
});

test('An early kill target freezes the clock through the debrief',()=>{
  const {room,host,score}=battle({killLimit:1});
  score(4000);
  assert.equal(host.state.winner,'blue');
  const clock=host.state.clock;
  assert.ok(clock.seconds>0);
  tickArena(room,81000);
  assert.deepEqual(host.state.clock,clock);
});

test('Hold the Sky resolves overtime from zone occupation without requiring a kill',()=>{
  const {host,wing,room,send}=battle({control:true});
  tickArena(room,61000);
  assert.equal(host.state.clock.overtime,true);
  send(wing,'arenaPose',61100,{pose:[0,500,0,0,0,0,1,0,0,0]});
  tickArena(room,61100);
  assert.ok(wing.state.zone.blue>0);
  assert.equal(wing.state.winner,'blue');
  assert.equal(wing.state.teams.blue,0);
});

test('Free-for-all score, time and combined rounds declare a named pilot and retain settings on rematch',()=>{
  for(const [minutes,killLimit] of [[0,1],[1,0],[3,1]]){
    const {room,host,wing,score,send}=battle({teams:false,ffaLimits:true,minutes,killLimit});
    const {id}=host.state;
    assert.equal(host.state.clock?.seconds,minutes?minutes*60:undefined);
    assert.equal(host.state.killLimit,killLimit);
    score(4000);
    if(!killLimit){
      assert.equal(host.state.winner,undefined);
      tickArena(room,61000);
    }
    for(const pilot of [host,wing]){
      assert.equal(pilot.state.winner,'ffa');
      assert.equal(pilot.state.winnerId,'wing');
      assert.equal(pilot.state.winnerName,'wing');
      if(killLimit && minutes)assert.ok(pilot.state.clock.seconds>0);
    }
    send(host,'arenaRematch',65000);
    assert.notEqual(wing.state.id,id);
    assert.equal(wing.state.winner,undefined);
    assert.equal(wing.state.clock?.seconds,minutes?minutes*60:undefined);
    assert.equal(wing.state.killLimit,killLimit);
  }
});

test('Free-for-all overtime needs a unique kill lead, even if deaths differ',()=>{
  const {room,host,wing,score}=battle({teams:false,ffaLimits:true});
  room.arena.rows.get('host').deaths=1;
  tickArena(room,61000);
  assert.equal(host.state.winner,undefined);
  assert.deepEqual(wing.state.clock,{seconds:0,overtime:true});
  score(62000);
  assert.equal(host.state.winnerId,'wing');
  assert.equal(host.state.winner,'ffa');
});

test('Kill targets ignore assists even when displayed points pass the goal',()=>{
  for(const killLimit of [10,15,20,30]){
    const {room,host}=battle({teams:false,ffaLimits:true,minutes:0,killLimit});
    assert.equal(host.state.killLimit,killLimit);
    Object.assign(room.arena.rows.get('host'),{kills:killLimit-1,assists:8});
    tickArena(room,2000);
    assert.equal(host.state.winner,undefined);
    room.arena.rows.get('wing').kills=killLimit;
    tickArena(room,2050);
    assert.equal(host.state.winnerId,'wing');
  }
});

test('Seven-minute team and solo rounds count only kills through overtime',()=>{
  for(const teams of [false,true]){
    const {room,host}=battle({teams,ffaLimits:!teams,minutes:7,killLimit:0});
    assert.equal(host.state.clock.seconds,420);
    room.arena.rows.get('host').assists=12;
    tickArena(room,420999);
    assert.equal(host.state.clock.seconds,1);
    tickArena(room,421000);
    assert.equal(host.state.clock.overtime,true);
    assert.equal(host.state.winner,undefined);
    room.arena.rows.get('wing').kills++;
    if(teams)room.arena.teams.blue++;
    tickArena(room,421050);
    assert.equal(host.state.winner,teams?'blue':'ffa');
    if(!teams)assert.equal(host.state.winnerId,'wing');
  }
});
