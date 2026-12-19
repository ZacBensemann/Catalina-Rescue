import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';

function igniteInBattle(x){
  const room={hostId:'lead',players:new Map()};
  function join(id,seat){
    const player={id,name:id,scoreId:id,ready:true,seat,sendRawText(raw){
      const {kind,data}=JSON.parse(raw);
      if(kind==='arenaState')player.state=data;
    }};
    room.players.set(id,player);
    return player;
  }
  const lead=join('lead','pilot'),target=join('target','wingman');
  arenaEvent(room,lead,'arenaOpen',{map:'coral',teams:true},1000);
  const row=(viewer,id='target')=>viewer.state.rows.find(r=>r.id===id);
  let now=3100;
  function send(p,kind,data){
    arenaEvent(room,p,kind,{id:p.state.id,life:row(p,p.id).life,...data},now);
  }
  function fly(throttle,shoot=false){
    send(target,'arenaPose',{pose:[0,500,0,0,0,0,1,0,0,0],throttle});
    if(shoot){
      send(lead,'arenaPose',{pose:[0,500,-20,0,0,0,1,0,0,0]});
      send(lead,'arenaShot',{shot:[x,503.24,-20,0,0,1]});
    }
    now+=100;
    tickArena(room,now);
  }
  fly(1,true);
  assert.equal(row(target).fire,undefined);
  fly(1,true);
  assert.equal(row(target).fire.mask,x<0?1:2);
  assert.deepEqual(row(lead).fire,row(target).fire);
  return {lead,target,row,fly};
}

test('Idling puts out a shared engine fire without restoring the failed engine',()=>{
  const {lead,target,row,fly}=igniteInBattle(3.9);
  for(let i=0;i<25;i++)fly(0);
  assert.ok(row(lead).fire.idle>2);
  for(let i=0;i<50;i++)fly(i<10?0:1);
  for(const p of [lead,target]){
    assert.equal(row(p).fire,undefined);
    assert.deepEqual(row(p).engines,[0,100]);
    assert.equal(row(p).hp,72);
  }
});

test('Unchecked fire spreads, credits the attacker once and clears on respawn',()=>{
  const {lead,target,row,fly}=igniteInBattle(-3.9);
  const life=row(target).life;
  for(let i=0;i<150;i++)fly(1);
  assert.ok(row(target).hp<72 && row(target).hp>0);
  assert.ok(row(target).surfaces[0]>0);
  assert.deepEqual(row(lead),row(target));
  for(let i=0;i<200 && row(target).hp;i++)fly(1);
  for(const p of [lead,target]){
    assert.equal(row(p).hp,0);
    assert.equal(row(p).shotDown,true);
    assert.equal(row(p,'lead').kills,1);
    assert.equal(p.state.teams.red,1);
  }
  for(let i=0;i<55;i++)fly(1);
  for(const p of [lead,target]){
    assert.notEqual(row(p).life,life);
    assert.equal(row(p).fire,undefined);
    assert.equal(row(p).engines,undefined);
    assert.equal(row(p).hp,100);
    assert.equal(row(p).deaths,1);
    assert.equal(row(p,'lead').kills,1);
  }
});
