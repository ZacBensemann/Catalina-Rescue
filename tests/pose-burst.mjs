import assert from 'node:assert/strict';
import test from 'node:test';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {teamCarrierSites} from '../server/carrier-sites.mjs';

function battle(carrierStart=false){
  let state;
  const host={id:'host',name:'Lead',sendRawText(wire){
    const packet=JSON.parse(wire);
    if(packet.kind==='arenaState')state=packet.data;
  }};
  const wing={id:'wing',seat:'wingman',ready:true,name:'Wing',sendRawText(){}};
  const room={hostId:host.id,players:new Map([[host.id,host],[wing.id,wing]])};
  arenaEvent(room,host,'arenaOpen',{map:'lagoon',teams:true,carrierStart},1000);
  const row=room.arena.rows.get(wing.id);
  const send=(kind,now,data={})=>arenaEvent(room,wing,kind,{id:room.arena.id,life:row.life,...data},now);
  const pose=(now,x,data={})=>send('arenaPose',now,{pose:[x,500,0,0,0,0,1,100,0,0],...data});
  function tick(now){
    tickArena(room,now);
    return state.rows.find(r=>r.id===wing.id);
  }
  return {room,wing,row,send,pose,tick};
}

test('Only the newest valid sample in a burst reaches the next eligible tick',()=>{
  const {row,pose,tick}=battle();
  pose(3100,0);
  pose(3105,5);
  pose(3120,10,{throttle:.25,onWater:false});
  pose(3121,NaN);
  pose(3122,15,{life:row.life+1});
  pose(3123,20,{id:'old'});
  assert.equal(tick(3124).pose[0],0);
  assert.equal(tick(3125).pose[0],10);
  assert.equal(row.at,3120);
  assert.equal(row.throttle,.25);
  assert.equal(row.onWater,false);
  pose(3149,25);
  assert.equal(row.pose[0],10,'cap counts from application, not receipt');
  assert.equal(tick(3150).pose[0],25);
  pose(3151,30);
  pose(3175,35);
  assert.equal(row.pose[0],35,'eligible input wins immediately');
  assert.equal(tick(3200).pose[0],35,'no replay of superseded input');
});

test('Buffered movement expires from receipt even when the relay wakes late',()=>{
  for(const late of [false,true]){
    const {row,pose,tick}=battle();
    pose(3100,0);
    pose(3110,5);
    if(!late)assert.equal(tick(3860).pose[0],5);
    assert.equal(tick(3861).pose,null);
    if(late)assert.equal(row.at,3100);
    pose(3862,10);
    if(late)assert.equal(row.pose[0],10,'stale data does not consume the cap');
  }
});

test('Neither a respawn nor a returning pilot inherits a queued sample',()=>{
  const {room,wing,row,pose,tick,send}=battle();
  pose(3100,0);
  pose(3105,5);
  send('arenaCrash',3110);
  assert.equal(tick(3150).pose[0],0);
  assert.equal(tick(8110).pose,null);
  pose(8111,10);
  pose(8112,15);
  room.players.delete(wing.id);
  tick(8113);
  room.players.set(wing.id,wing);
  assert.equal(tick(8150).pose,null);
  assert.notEqual(room.arena.rows.get(wing.id),row);
});

test('Firing after a queued mooring report cancels repairs but keeps movement',()=>{
  const {room,row,send,pose,tick}=battle();
  row.hp=86;
  const dock=x=>({moored:true,onWater:true,pose:[x,2,0,0,0,0,1,0,0,0]});
  pose(3100,0,dock(0));
  pose(3105,1,dock(1));
  send('arenaShot',3110,{shot:[0,2,0,0,0,-1]});
  assert.equal(room.arena.bullets.length,1);
  const view=tick(3150);
  assert.equal(view.pose[0],1);
  assert.equal(view.repair,undefined);
  pose(3155,2,dock(2));
  assert.equal(tick(3200).repair,8);
  assert.equal(row.repairStart,3155);
});

test('Queued carrier clearance waits for the cap and cannot restore deck protection',()=>{
  const {room,row,pose,send,tick}=battle(true);
  const {x,z}=teamCarrierSites('lagoon')[row.team];
  const deck={pose:[x,20,z,0,0,0,1,0,0,0]};
  pose(3100,x,deck);
  pose(3105,x);
  send('arenaShot',3110,{shot:[x,20,z,0,0,-1]});
  assert.equal(room.arena.bullets.length,0);
  assert.equal(tick(3124).deckProtected,true);
  assert.equal(tick(3125).deckProtected,undefined);
  assert.equal(row.onDeck,false);
  pose(3130,x,deck);
  assert.equal(tick(3150).deckProtected,undefined);
});
