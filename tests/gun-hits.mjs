import test from 'node:test';
import assert from 'node:assert/strict';
import {arenaEvent,tickArena} from '../server/arena.mjs';

function battle(teams=true){
  const room={hostId:'host',players:new Map()};
  function join(id,scoreId=id){
    const p={id,scoreId,name:id,ready:true,seat:id===room.hostId?'pilot':'wingman',
      sendRawText(raw){
        const {kind,data}=JSON.parse(raw);
        if(kind==='arenaState')p.state=data;
      }};
    room.players.set(id,p);
    return p;
  }
  const host=join('host'),wing=join('wing');
  arenaEvent(room,host,'arenaOpen',{map:'coral',teams,killLimit:1},1000);
  const row=(pilot,viewer=host)=>viewer.state.rows.find(r=>r.id===pilot.id);
  function send(p,kind,now,data){
    arenaEvent(room,p,kind,{id:p.state.id,life:row(p,p).life,...data},now);
  }
  function fire(now,direction=-1){
    send(host,'arenaPose',now,{pose:[0,500,-15,0,0,0,1,0,0,0]});
    send(wing,'arenaPose',now,{pose:[0,500,0,0,0,0,1,0,0,0]});
    send(wing,'arenaShot',now,{shot:[0,500,0,0,0,direction]});
    tickArena(room,now+80);
  }
  return {room,host,wing,row,send,fire,join};
}

test('Both pilots see only damaging hits, including the winning bullet, until rematch',()=>{
  const {room,host,wing,row,send,fire}=battle();
  assert.equal(row(wing).gunHits,0);
  fire(1500); // Target still shielded.
  tickArena(room,1700); // Let the projectile clear the aircraft before protection ends.
  fire(3100,1); // Fired away from target.
  assert.equal(row(wing).gunHits,0);
  assert.equal(row(host).hp,100);
  for(let i=1;i<=8;i++){
    fire(3100+i*100);
    for(const viewer of [host,wing]){
      assert.equal(row(wing,viewer).gunHits,i);
      assert.equal(row(host,viewer).gunHits,0);
    }
  }
  assert.equal(row(host).hp,0);
  assert.equal(row(wing).kills,1);
  assert.equal(host.state.winner,row(wing).team);
  const previous=host.state.id;
  send(host,'arenaRematch',4100);
  assert.notEqual(host.state.id,previous);
  assert.equal(row(wing).gunHits,0);
  assert.equal(row(wing,wing).gunHits,0);
});

test('A credited bailout adds no hit, and free-for-all hits survive respawn and reconnect',()=>{
  const {room,host,wing,row,send,fire,join}=battle(false);
  fire(3100);
  send(host,'arenaBail',3200);
  send(wing,'arenaCrash',3200);
  tickArena(room,3300);
  assert.equal(row(wing).kills,1);
  assert.equal(row(wing).gunHits,1);
  assert.equal(row(host).gunHits,0);
  const life=row(wing).life;
  tickArena(room,8300);
  assert.notEqual(row(wing).life,life);
  assert.equal(row(wing).gunHits,1);
  room.players.delete(wing.id);
  tickArena(room,8400);
  const replacement=join('replacement');
  const returning=join('returning',wing.scoreId);
  tickArena(room,8500);
  assert.equal(row(replacement).gunHits,0);
  assert.equal(row(returning).gunHits,1);
  assert.equal(row(returning,returning).gunHits,1);
});
