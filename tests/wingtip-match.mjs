import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';

function battle(collisions=true){
  const room={hostId:'red',players:new Map()};
  for(const id of ['red','blue']){
    const pilot={id,name:id,scoreId:id,seat:id==='red'?'pilot':'wingman',ready:true,
      sendRawText(raw){
        const packet=JSON.parse(raw);
        if(packet.kind==='arenaState')pilot.state=packet.data;
      }};
    room.players.set(id,pilot);
  }
  const pilots=[...room.players.values()];
  arenaEvent(room,pilots[0],'arenaOpen',{map:'lagoon',teams:true,killLimit:1,collisions},1000);
  let now=3000;
  function fly(width,moored=false){
    now+=100;
    for(const p of pilots){
      const {id,rows}=p.state;
      const life=rows.find(r=>r.id===p.id).life;
      const x=p.id==='red'?0:width;
      const pose=[x,moored?2:500,moored?0:(3000-now)*.06,0,0,0,1,0,0,moored?0:-60];
      arenaEvent(room,p,'arenaPose',{id,life,pose,moored},now);
    }
    tickArena(room,now);
  }
  return {room,pilots,fly};
}

test('Leaving a wingman seat and reconnecting preserves the damaged wing and hull',()=>{
  const {room,pilots,fly}=battle();
  const [lead,wing]=pilots;
  fly(27);
  const original=wing.state.rows.find(r=>r.id===wing.id);
  wing.ready=false;
  tickArena(room,3200);
  assert.equal(lead.state.rows.length,1);
  room.players.delete(wing.id);
  wing.id='blue-reconnected';
  wing.ready=true;
  room.players.set(wing.id,wing);
  tickArena(room,3300);
  for(const p of pilots){
    const back=p.state.rows.find(r=>r.id===wing.id);
    assert.notEqual(back.life,original.life);
    assert.equal(back.team,original.team);
    assert.equal(back.hp,75);
    assert.deepEqual(back.surfaces,[45,0,0]);
    assert.equal(back.deaths,0);
    assert.equal(back.kills,0);
  }
});

test('A shallow pass damages opposite tips only once until the wings separate',()=>{
  const {pilots,fly}=battle();
  fly(27);
  for(const {state} of pilots){
    for(const row of state.rows){
      assert.equal(row.hp,75);
      assert.equal(row.graze,row.id==='red'?2:1);
      assert.deepEqual(row.surfaces,row.id==='red'?[0,45,0]:[45,0,0]);
      assert.equal(row.deaths,0);
    }
  }
  for(let i=0;i<22;i++)fly(27);
  for(const r of pilots[0].state.rows){
    assert.equal(r.hp,75);
    assert.ok(!r.graze);
  }
  // One sweep ends the pass, then a full tick clear allows a new graze.
  fly(32);fly(32);fly(27);
  for(const r of pilots[0].state.rows){
    assert.equal(r.hp,50);
    assert.equal(Math.max(...r.surfaces),90);
  }
  for(let i=0;i<=80;i++)fly(40,true);
  for(const r of pilots[0].state.rows){
    assert.equal(r.hp,100);
    assert.equal(r.surfaces,undefined);
    assert.equal(r.repair,0);
  }
});

test('Repeated separated grazes can destroy both planes without awarding ram kills',()=>{
  const {pilots,fly}=battle();
  for(let i=0;i<4;i++){fly(32);fly(32);fly(27);}
  for(const {state} of pilots){
    assert.equal(state.winner,undefined);
    assert.deepEqual(state.teams,{red:0,blue:0});
    for(const r of state.rows){
      assert.equal(r.hp,0);
      assert.equal(r.deaths,1);
      assert.equal(r.kills,0);
    }
  }
});

test('Disabling collisions also disables tip damage',()=>{
  const {pilots,fly}=battle(false);
  fly(27);
  for(const r of pilots[0].state.rows){
    assert.equal(r.hp,100);
    assert.ok(!r.graze && !r.surfaces);
  }
});
