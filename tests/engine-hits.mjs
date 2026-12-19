import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';

function battle(){
  const room={hostId:'lead',players:new Map()};
  function join(id,scoreId=id){
    const player={id,scoreId,name:id,ready:true,seat:id===room.hostId?'pilot':'wingman',
      sendRawText(raw){
        const packet=JSON.parse(raw);
        if(packet.kind==='arenaState')player.state=packet.data;
      }};
    room.players.set(id,player);
    return player;
  }
  const lead=join('lead'),target=join('target');
  arenaEvent(room,lead,'arenaOpen',{map:'coral',teams:true},1000);
  const row=(viewer,id=target.id)=>viewer.state.rows.find(r=>r.id===id);
  function send(p,kind,now,data={}){
    arenaEvent(room,p,kind,{id:p.state.id,life:row(p,p.id).life,...data},now);
  }
  function hit(time,localX,reverse=false){
    // Turn the target 180 degrees to check body-space attribution.
    const sign=reverse?-1:1;
    send(target,'arenaPose',time,{pose:[0,500,0,0,reverse?1:0,0,reverse?0:1,0,0,0]});
    send(lead,'arenaPose',time,{pose:[0,500,-20*sign,0,0,0,1,0,0,0]});
    send(lead,'arenaShot',time,{shot:[localX*sign,503.24,-20*sign,0,0,sign]});
    tickArena(room,time+80);
  }
  return {room,lead,target,join,row,send,hit};
}

test('Direct engine hits replicate separately from wing damage and saturate on each side',()=>{
  const {lead,target,hit,row}=battle();
  hit(3100,-3.9);
  assert.deepEqual(row(lead).engines,[50,0]);
  hit(3200,-3.9);
  hit(3300,-3.9);
  hit(3400,3.9,true);
  for(const p of [lead,target]){
    assert.deepEqual(row(p).engines,[100,50]);
    assert.equal(row(p).surfaces,undefined);
    assert.equal(row(p).hp,44);
    assert.equal(row(p,lead.id).engines,undefined);
  }
  hit(3500,9);
  assert.deepEqual(row(target).surfaces,[0,14,0]);
  assert.deepEqual(row(target).engines,[100,50]);
});

test('A returning pilot keeps the failed engine until eight seconds moored',()=>{
  const {room,lead,target,hit,send,join,row}=battle();
  hit(3100,3.9);
  hit(3200,3.9);
  room.players.delete(target.id);
  tickArena(room,3400);
  const back=join('returning',target.scoreId);
  tickArena(room,3500);
  assert.deepEqual(row(back,back.id).engines,[0,100]);
  for(let t=3600;t<=11600;t+=250){
    send(back,'arenaPose',t,{moored:true,pose:[0,1,0,0,0,0,1,0,0,0]});
    tickArena(room,t);
    if(t<11600)assert.deepEqual(row(lead,back.id).engines,[0,100]);
  }
  for(const p of [lead,back]){
    assert.equal(row(p,back.id).engines,undefined);
    assert.equal(row(p,back.id).hp,100);
  }
});

test('Respawn clears engine damage for both pilots',()=>{
  const {room,lead,target,hit,row,send}=battle();
  hit(3100,-3.9);
  assert.deepEqual(row(target).engines,[50,0]);
  const life=row(target).life;
  send(target,'arenaCrash',3300);
  tickArena(room,8300);
  for(const p of [lead,target]){
    assert.notEqual(row(p).life,life);
    assert.equal(row(p).engines,undefined);
    assert.equal(row(p).hp,100);
  }
});
