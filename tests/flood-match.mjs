import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';

function hullHit(killLimit=0){
  const room={hostId:'lead',players:new Map()};
  function join(id,seat){
    const p={id,name:id,scoreId:id,seat,ready:true,sendRawText(raw){
      const packet=JSON.parse(raw);
      if(packet.kind==='arenaState')p.state=packet.data;
    }};
    room.players.set(id,p);
    return p;
  }
  const lead=join('lead','pilot'),target=join('target','wingman');
  arenaEvent(room,lead,'arenaOpen',{map:'coral',teams:true,killLimit},1000);
  const row=(p,id='target')=>p.state.rows.find(r=>r.id===id);
  let now=3100;
  function send(p,kind,data){
    arenaEvent(room,p,kind,{id:p.state.id,life:row(p,p.id).life,...data},now);
  }
  send(lead,'arenaPose',{pose:[0,500,-20,0,0,0,1,0,0,0]});
  send(lead,'arenaShot',{shot:[0,500,-20,0,0,1]});
  function advance(ticks,y=2,moored=false,onWater){
    for(let i=0;i<ticks;i++){
      send(target,'arenaPose',{pose:[0,y,0,0,0,0,1,0,0,moored?0:-12],moored,onWater});
      now+=100;
      tickArena(room,now);
    }
  }
  advance(1,500);
  for(const p of [lead,target]){
    assert.equal(row(p).hp,86);
    assert.equal(row(p).leak,true);
    assert.equal(row(p).flood,0);
  }
  function setReady(value){
    target.ready=value;
    tickArena(room,now+=100);
  }
  return {pilots:[lead,target],row,advance,setReady};
}

test('Both pilots see wave contact, dry flight drainage and flooding resume on landing',()=>{
  const {pilots,row,advance}=hullHit();
  advance(20,5,false,true);
  for(const p of pilots)assert.equal(row(p).flood,10);
  advance(10,2,false,false);
  for(const p of pilots)assert.equal(row(p).flood,9);
  advance(2);
  for(const p of pilots)assert.equal(row(p).flood,10);
});

test('Losing water contact stops repairs even when the moored flag stays set',()=>{
  const {pilots,row,advance}=hullHit();
  advance(100);
  advance(10,2,true,true);
  for(const p of pilots)assert.ok(row(p).repair>0);
  advance(90,2,true,false);
  for(const p of pilots){
    assert.equal(row(p).repair,undefined);
    assert.equal(row(p).hp,86);
    assert.equal(row(p).leak,true);
    assert.equal(row(p).flood,31,'Only airborne drainage is active');
  }
});

test('Leaving the pilot seat preserves flooding and resets incomplete repairs',()=>{
  const {pilots,row,advance,setReady}=hullHit();
  advance(100);
  advance(20,2,true);
  setReady(false);
  assert.equal(row(pilots[0]),undefined);
  setReady(true);
  for(const p of pilots){
    assert.equal(row(p).hp,86);
    assert.equal(row(p).flood,30);
    assert.equal(row(p).repair,undefined);
  }
  advance(140);
  for(const p of pilots)assert.equal(row(p,'lead').kills,1);
});

test('Sunk aircraft retain a camera position through the five-second respawn wait',()=>{
  const {pilots,row,advance}=hullHit();
  advance(200);
  const pose=row(pilots[0]).pose;
  assert.ok(pose);
  advance(40);
  for(const p of pilots){
    assert.equal(row(p).seconds,1);
    assert.deepEqual(row(p).pose,pose);
  }
});

test('Both pilots see water ingress, pumping and a sealed hull after moored repair',()=>{
  const {pilots,row,advance}=hullHit();
  advance(100);
  for(const p of pilots)assert.equal(row(p).flood,50);
  advance(20,2,true);
  for(const p of pilots){
    assert.equal(row(p).flood,30);
    assert.ok(row(p).repair>0);
  }
  advance(61,2,true);
  advance(10);
  for(const p of pilots){
    assert.equal(row(p).hp,100);
    assert.equal(row(p).leak,undefined);
    assert.equal(row(p).flood,undefined);
    assert.equal(row(p,'lead').kills,0);
  }
});

for(const limit of [0,1]){
  test('Sinking scores once and '+(limit?'ends a first-to-one match':'resets after respawn'),()=>{
    const {pilots,row,advance}=hullHit(limit);
    const life=row(pilots[0]).life;
    advance(198);
    assert.equal(row(pilots[0]).flood,99);
    assert.equal(row(pilots[0]).hp,86);
    advance(2);
    for(const p of pilots){
      assert.equal(row(p).hp,0);
      assert.equal(row(p).sunk,true);
      assert.equal(row(p).shotDown,undefined);
      assert.match(p.state.feed,/sank/i);
      assert.equal(p.state.wrecks.find(w=>w[0]===life)?.[3],2);
      assert.equal(p.state.winner,limit?'red':undefined);
    }
    advance(51);
    for(const p of pilots){
      assert.deepEqual(p.state.teams,{red:1,blue:0});
      assert.equal(row(p,'lead').kills,1);
      assert.equal(row(p).deaths,1);
      if(limit){
        assert.equal(row(p).hp,0);
        assert.equal(row(p).sunk,true);
        assert.equal(p.state.winner,'red');
      }else{
        assert.notEqual(row(p).life,life);
        assert.equal(row(p).hp,100);
        assert.equal(row(p).sunk,undefined);
        assert.equal(row(p).leak,undefined);
        assert.equal(row(p).flood,undefined);
      }
    }
  });
}
