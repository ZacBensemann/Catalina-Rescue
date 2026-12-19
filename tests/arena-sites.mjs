import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';

function battle(){
  const room={hostId:'host',players:new Map()};
  function join(id){
    const pilot={id,name:id,scoreId:id,seat:id===room.hostId?'pilot':'wingman',ready:true,
      sendRawText(raw){
        const packet=JSON.parse(raw);
        if(packet.kind==='arenaState')pilot.state=packet.data;
      }};
    room.players.set(id,pilot);
    return pilot;
  }
  const host=join('host'),wing=join('wing');
  arenaEvent(room,host,'arenaOpen',{map:'coral',teams:true,killLimit:1},1000);
  const tick=now=>tickArena(room,now);
  const life=p=>p.state.rows.find(row=>row.id===p.id).life;
  const send=(p,kind,now,data={})=>arenaEvent(room,p,kind,{id:p.state.id,life:life(p),...data},now);
  return {room,host,wing,join,tick,life,send};
}

test('Crash sites survive respawns and late joins, resync once per second and expire',()=>{
  const {host,wing,tick,send,join,life}=battle();
  const pose=[125,2,-70,0,0,0,1,0,-10,-30];
  const lost=life(wing);
  send(wing,'arenaPose',3050,{pose});
  send(wing,'arenaCrash',3100);
  tick(3100);
  const sites=host.state.wrecks;
  assert.deepEqual(wing.state.wrecks,sites);
  assert.equal(sites.length,1);
  assert.deepEqual(sites[0],[lost,0,1,0,...pose]);
  let count=0;
  for(let now=3150;now<=8100;now+=50){
    tick(now);
    if(host.state.wrecks)count++;
  }
  assert.equal(count,5);
  assert.notEqual(life(wing),lost);
  const late=join('late');
  tick(8150);
  assert.deepEqual(late.state.wrecks,host.state.wrecks);
  assert.deepEqual(late.state.wrecks[0],[lost,5.05,1,0,...pose]);
  tick(93000);
  assert.equal(host.state.wrecks.length,1);
  tick(93150);
  assert.deepEqual(late.state.wrecks,[]);
  tick(94200);
  assert.equal(host.state.wrecks,undefined);
});

test('Only the six newest distinct lives leave sites even when one pilot repeatedly crashes',()=>{
  const {host,wing,tick,send,life}=battle();
  const lives=[];
  for(let i=0;i<8;i++){
    const now=4000+i*6000;
    tick(now-100);
    lives.push(life(wing));
    send(wing,'arenaPose',now-50,{pose:[i,2,0,0,0,0,1,0,-3,0]});
    send(wing,'arenaCrash',now);
    send(wing,'arenaCrash',now);
    tick(now);
    assert.deepEqual(host.state.wrecks.map(site=>site[0]),lives.slice(-6));
  }
});

test('A bailout creates a falling wing fracture and rematch removes the prior battle sites',()=>{
  const {room,host,wing,tick,send,life}=battle();
  const pose=[0,500,0,0,0,0,1,0,0,0];
  send(host,'arenaPose',3100,{pose:[0,500,-20,0,0,0,1,0,0,0]});
  send(wing,'arenaPose',3100,{pose});
  send(host,'arenaShot',3100,{shot:[-9,503,-20,0,0,1]});
  tick(3180);
  send(wing,'arenaBail',3200);
  tick(3200);
  assert.equal(host.state.winner,'red');
  assert.deepEqual(host.state.wrecks,[[life(wing),0,-1,1,...pose]]);
  const {id}=host.state;
  arenaEvent(room,host,'arenaRematch',{id},3300);
  assert.notEqual(host.state.id,id);
  tick(4500);
  assert.equal(wing.state.wrecks,undefined);
});
