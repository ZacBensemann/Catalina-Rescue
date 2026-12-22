import assert from 'node:assert/strict';
import test from 'node:test';
import {arenaEvent,beforeSeatChange,tickArena} from '../server/arena.mjs';

// Drive seat changes between referee ticks, as the relay does on disconnect.
function match(t,settings){
  let now=1000;
  t.mock.method(Date,'now',()=>now);
  const room={hostId:'lead',players:new Map()};
  function join(id,scoreId='score-'+id){
    const p={id,scoreId,name:id,seat:id===room.hostId?'pilot':'wingman',ready:true,
      sendRawText(text){
        const packet=JSON.parse(text);
        if(packet.kind==='arenaState')p.state=packet.data;
      }};
    room.players.set(id,p);
    return p;
  }
  const lead=join('lead'),wing=join('wing');
  arenaEvent(room,lead,'arenaOpen',{map:'lagoon',...settings},now);
  const a=room.arena;
  function transfer(at){
    now=at;
    beforeSeatChange(room,lead);
    room.players.delete(lead.id);
    room.hostId=wing.id;
    wing.seat='pilot';
  }
  function fly(p,team,at){
    const {x,z}=a.flags.bases[team];
    arenaEvent(room,p,'arenaPose',{id:a.id,life:a.rows.get(p.id).life,pose:[x,450,z,0,0,0,1,0,0,0]},at);
  }
  function tick(at){
    now=at;
    tickArena(room,now);
  }
  return {room,a,lead,wing,join,transfer,fly,tick};
}

for(const quickPlay of [false,true]){
  test((quickPlay?'Quick Play':'Timed FFA')+' settles the leading host at the buzzer before promotion',t=>{
    const {a,lead,wing,transfer,tick}=match(t,{quickPlay,ffaLimits:true,minutes:1});
    const end=a.started+a.settings.minutes*60000;
    a.rows.get(lead.id).kills=3;
    a.rows.get(wing.id).kills=2;
    tick(end-25);
    transfer(end+1);
    tick(end+25);
    assert.equal(wing.state.winner,'ffa');
    assert.equal(wing.state.winnerId,lead.id);
    assert.equal(wing.state.winnerName,lead.name);
    assert.deepEqual(wing.state.rows.map(r=>r.id),[wing.id]);
    if(quickPlay){
      tick(end+4100);
      assert.equal(wing.state.quickPlay.vote.seconds,15);
      tick(end+19100);
      assert.equal(wing.state.quickPlay.round,2);
      assert.equal(wing.state.rows.filter(r=>r.bot).length,1);
    }
  });
}

test('A departure before the deadline still leaves the remaining pilots to finish the match',t=>{
  const {a,lead,wing,transfer,tick}=match(t,{ffaLimits:true,minutes:1});
  a.rows.get(lead.id).kills=3;
  a.rows.get(wing.id).kills=2;
  transfer(60900);
  tick(60950);
  assert.equal(wing.state.winner,undefined);
  tick(61000);
  assert.equal(wing.state.winnerId,wing.id);
});

test('A returning winner keeps the result on their new socket until the successor rematches',t=>{
  const {room,a,lead,wing,join,transfer,tick}=match(t,{ffaLimits:true,killLimit:1});
  a.rows.get(lead.id).kills=1;
  tick(3000);
  transfer(3100);
  tick(3150);
  // Leaving and joining the room on the same socket without the return
  // ticket keeps the public id but allocates a fresh score identity.
  const stranger=join(lead.id,'new-score');
  tick(3200);
  assert.notEqual(stranger.state.winnerId,stranger.id);
  assert.equal(stranger.state.winnerName,lead.name);
  assert.equal(a.rows.get(stranger.id).kills,0);
  const back=join('return',lead.scoreId);
  tick(3250);
  assert.equal(wing.state.winnerId,back.id);
  assert.equal(back.state.winnerId,back.id);
  assert.equal(back.state.rows.find(r=>r.id===back.id).kills,1);
  arenaEvent(room,wing,'arenaRematch',{id:a.id},3300);
  assert.notEqual(back.state.id,a.id);
  assert.equal(back.state.winnerId,undefined);
});

test('Flag Run restores capture credit without transferring the flag or changing the new host’s side',t=>{
  const {a,lead,wing,join,transfer,fly,tick}=match(t,{teams:true,flags:true});
  fly(lead,'blue',3100);
  tick(3100);
  fly(lead,'red',3200);
  tick(3200);
  fly(lead,'blue',3300);
  fly(wing,'red',3300);
  tick(3300);
  transfer(3350);
  const back=join('return',lead.scoreId);
  tick(3400);
  assert.equal(wing.state.id,a.id);
  assert.equal(a.rows.get(wing.id).team,'blue');
  assert.equal(a.rows.get(back.id).team,'red');
  assert.equal(wing.state.flags.bases.red.carrier,wing.id);
  assert.equal(wing.state.flags.bases.blue.carrier,undefined);
  assert.deepEqual(wing.state.flags.captures,{return:1});
  fly(wing,'blue',3450);
  fly(back,'red',3450);
  tick(3450);
  assert.deepEqual(back.state.flags.captures,{return:1,wing:1});
  fly(back,'blue',3500);
  tick(3500);
  fly(back,'red',3550);
  tick(3550);
  assert.equal(wing.state.flags.red,2);
  assert.deepEqual(wing.state.flags.captures,{return:2,wing:1});
});
