import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';

function pass(collisions,teams=true,friendly=false){
  const room={hostId:'lead',players:new Map()};
  function join(id){
    const p={id,name:id,scoreId:id,seat:id==='lead'?'pilot':'wingman',ready:true,
      sendRawText(raw){
        const packet=JSON.parse(raw);
        if(packet.kind==='arenaState')p.state=packet.data;
      }};
    room.players.set(id,p);
    return p;
  }
  const lead=join('lead'),blue=join('blue'),other=friendly?join('red'):blue;
  arenaEvent(room,lead,'arenaOpen',{map:'lagoon',teams,killLimit:1,collisions},1000);
  const row=p=>p.state.rows.find(r=>r.id===p.id);
  const lives=[row(lead).life,row(other).life];
  // Opposite headings with 22 m lateral separation clip the two starboard wings.
  for(let z=12;z>=0;z-=4){
    const now=3100+(12-z)*12.5;
    for(const p of [lead,other]){
      const pose=p===lead?[0,500,z,0,0,0,1,0,0,-80]:[22,500,-z,0,1,0,0,0,0,80];
      arenaEvent(room,p,'arenaPose',{id:p.state.id,life:row(p).life,pose},now);
    }
    tickArena(room,now);
    if(!row(lead).hp)break;
  }
  return {room,lead,other,lives,row};
}

for(const teams of [true,false]){
  test('A wing strike downs both pilots without awarding kills in '+(teams?'teams':'free-for-all'),()=>{
    const {room,lead,other,lives}=pass(true,teams);
    for(const {state} of [lead,other]){
      assert.equal(state.collisions,true);
      assert.equal(state.winner,undefined);
      if(teams)assert.deepEqual(state.teams,{red:0,blue:0});
      for(const r of state.rows){
        assert.equal(r.hp,0);
        assert.equal(r.deaths,1);
        assert.equal(r.kills,0);
        assert.equal(r.shotDown,true);
        assert.equal(r.collision,true);
        assert.equal(r.surfaces[1],100);
      }
      assert.deepEqual(state.wrecks.map(w=>w[0]).sort(),[...lives].sort());
      for(const wreck of state.wrecks)assert.deepEqual(wreck.slice(2,4),[1,1]);
    }
    tickArena(room,8300);
    for(const r of lead.state.rows){
      assert.equal(r.hp,100);
      assert.equal(r.deaths,1);
      assert.ok(!lives.includes(r.life));
      assert.ok(!r.collision && !r.shotDown && !r.surfaces);
    }
  });
}

test('Aircraft contact requires explicit opt-in and never harms teammates',()=>{
  for(const enabled of [false,undefined,'true']){
    const {lead}=pass(enabled);
    assert.ok(!lead.state.collisions);
    assert.ok(lead.state.rows.every(r=>r.hp===100));
  }
  const {lead,other,row}=pass(true,true,true);
  assert.equal(row(lead).team,row(other).team);
  assert.ok(lead.state.rows.every(r=>r.hp===100));
});
