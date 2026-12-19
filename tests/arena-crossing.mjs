import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {arenaEvent,tickArena} from '../server/arena.mjs';
import {arenaWeapon} from '../server/weapons.mjs';
import {RemoteMotion} from '../src/game/RemoteMotion.ts';
import {arenaIntercept,interceptCue,sightDirection} from '../src/game/GunSight.ts';

// Both pilots use the live referee and its serialized updates. The target
// crosses the bore 300 m away, 1.2 s after the shot reaches the referee.
const snapshotAt=4000,oneWay=75,fireAt=snapshotAt+2*oneWay;
const weapon=arenaWeapon('fifty_cal');
const origin=new Vector3(0,550,0);

function crossing(vx,aimRtt,{dropLast=false,parkAtCrossing=false}={}){
  const room={hostId:'pilot',players:new Map()};
  function join(id,seat){
    const player={id,seat,name:id,ready:true,tracers:[],sendRawText(raw){
      const {kind,data}=JSON.parse(raw);
      if(kind==='arenaState')player.state=data;
      if(kind==='arenaTracer')player.tracers.push(data);
    }};
    room.players.set(id,player);
    return player;
  }
  const pilot=join('pilot','pilot'),target=join('target','wingman');
  arenaEvent(room,pilot,'arenaOpen',{map:'lagoon'},1000);
  const row=(who,viewer=pilot)=>viewer.state.rows.find(r=>r.id===who.id);
  const send=(who,kind,at,data)=>arenaEvent(room,who,kind,{
    id:who.state.id,life:row(who,who).life,...data
  },at);
  const motion=new RemoteMotion();
  const step=at=>{
    send(pilot,'arenaPose',at,{pose:[0,550,4.5,0,0,0,1,0,0,0]});
    // A level Catalina pointing along its actual direction of travel.
    const x=vx*(at-fireAt-1200)/1000;
    // Negative control: stop updating after reporting one pose exactly
    // in the bullet's path. It must expire before the round gets there.
    if(!parkAtCrossing || at<=fireAt)send(target,'arenaPose',at,{
      pose:[parkAtCrossing && at===fireAt?0:x,550,-300,0,-Math.sign(vx)*Math.SQRT1_2,0,Math.SQRT1_2,vx,0,0]
    });
    tickArena(room,at);
  };
  // Prime the same motion filter as the HUD, 20 Hz updates at 60 fps.
  let displayed;
  for(let at=snapshotAt-1000;at<=snapshotAt;at+=50){
    step(at);
    if(!dropLast || at!==snapshotAt)displayed=row(target);
    const {pose,life}=displayed;
    motion.step(1/60,pose,life);
    if(at<snapshotAt)for(let i=0;i<2;i++)motion.step(1/60,pose,life);
  }
  // The displayed frame is 75 ms old. Project the chase-camera cue back
  // through the gun sight, then deliver that shot after the return trip.
  const point=arenaIntercept(origin,motion.position,motion.velocity,aimRtt,new Vector3());
  assert.ok(point);
  const camera=new PerspectiveCamera(60,16/9,.1,2000);
  camera.position.set(0,558,30);
  camera.updateMatrixWorld();
  const cue=interceptCue(camera.position,origin,point).project(camera);
  const direction=sightDirection(camera,origin,(1+cue.x)/2,(1-cue.y)/2);
  for(let at=snapshotAt+50;at<=fireAt;at+=50)step(at);
  send(pilot,'arenaShot',fireAt,{shot:[...origin.toArray(),...direction.toArray()]});
  assert.equal(pilot.tracers.length,0,'shooter renders its own tracer');
  assert.equal(target.tracers.length,1);
  const [{id,shot}]=target.tracers;
  assert.equal(id,pilot.state.id);
  assert.deepEqual(shot.slice(0,3),origin.toArray());
  assert.ok(new Vector3().fromArray(shot,3).distanceTo(direction)<.00002);
  let hitAt;
  for(let elapsed=50;elapsed<=weapon.lifeSeconds*1000+50;elapsed+=50){
    step(fireAt+elapsed);
    const hits=row(pilot).gunHits;
    assert.ok(hits===0 || hits===1);
    if(hits)hitAt??=elapsed;
    for(const viewer of [pilot,target]){
      assert.equal(row(pilot,viewer).gunHits,hits);
      assert.equal(row(target,viewer).hp,100-hits*weapon.damage);
      assert.equal(row(target,viewer).gunHits,0);
    }
  }
  assert.equal(target.tracers.length,1);
  assert.equal(row(pilot).gunHits,hitAt?1:0);
  return hitAt;
}

for(const vx of [-90,90]){
  test(`Crossing at ${vx} m/s with 150 ms RTT confirms damage only after tracer travel`,()=>{
    assert.equal(crossing(vx,0),undefined,'uncompensated shot trails the moving target');
    assert.equal(crossing(vx,150),1200);
  });
}

test('A dropped display update before firing still allows a confirmed crossing hit',()=>{
  assert.equal(crossing(90,150,{dropLast:true}),1200);
});

test('An expired pose in the line of fire cannot grant a crossing hit',()=>{
  assert.equal(crossing(90,150,{parkAtCrossing:true}),undefined);
});
