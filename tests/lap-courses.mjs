import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion,Vector3} from 'three';
import {pacificMaps} from '../src/world/PacificMaps.ts';

const store=new Map();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:key=>store.get(key)??null,
  setItem:(key,value)=>store.set(key,String(value)),
  removeItem:key=>store.delete(key)
}});
const {LagoonCircuit,courses,start}=await import('../src/game/LagoonCircuit.ts');
const {raceTime}=await import('../src/game/CircuitTrial.ts');
const {readBest}=await import('../src/game/PersonalBests.ts');
const cfg={model:'catalina',difficulty:'veteran',weather:'golden_clear',
  loadout:{airframe:'rescue',engines:'standard',opsGear:'fast_winch',turret:'fifty_cal'}};

test('every Pacific region has a named circuit and at least two gates',()=>{
  assert.deepEqual(Object.keys(courses).sort(),Object.keys(pacificMaps).sort());
  for(const route of Object.values(courses)){
    assert.ok(route.name && route.points.length>=2);
  }
});

function finish(map,speed,offset){
  const race=new LagoonCircuit(map,cfg);
  const q=new Quaternion(),forward=new Vector3(0,0,-1),up=new Vector3(0,1,0);
  const times=[],centres=[];
  let previous=start,ms=0;
  race.advance(start,.01,q);
  for(const [i,{center,normal}] of race.gates.entries()){
    // Two different lines through each hoop. The slower run passes six
    // metres off-centre so swapped traces are detectable even in plan view.
    const point=center.clone().addScaledVector(normal.clone().cross(up).normalize(),offset);
    centres.push(point);
    ms+=Math.round(1000*previous.distanceTo(point)/speed);
    times.push(ms);
    q.setFromUnitVectors(forward,normal);
    // Unequal distances around the plane force sub-frame interpolation.
    const before=point.clone().addScaledVector(normal,-.07*speed);
    const after=point.clone().addScaledVector(normal,.11*speed);
    assert.equal(race.advance(before,(ms-70)/1000,q),0);
    assert.equal(race.trial.replay,undefined);
    assert.equal(race.advance(after,(ms+110)/1000,q),100+Math.round(100*(1-offset/54)));
    assert.equal(race.index,i+1);
    assert.equal(race.trial.times[i],ms);
    previous=point;
  }
  const h=race.trial;
  assert.equal(race.guidance(previous),undefined);
  assert.equal(h.elapsed,ms);
  assert.deepEqual(h.times,times);
  assert.deepEqual(h.replay.run.times,times);
  const poses=h.replay.run.poses;
  assert.equal(poses[0][0],0);
  assert.equal(poses.at(-1)[0],ms);
  assert.ok(poses.every((p,i)=>p.length===8 && p.every(Number.isSafeInteger) &&
    (!i || p[0]>poses[i-1][0]) && Math.abs(Math.hypot(...p.slice(4))-1000)<3));
  for(const [i,t] of times.entries()){
    const p=poses.find(p=>p[0]===t);
    assert.ok(p && centres[i].distanceTo(new Vector3(p[1],p[2],p[3]).multiplyScalar(.1))<.09,
      map+' missing or misplaced crossing at gate '+(i+1));
  }
  const finished=JSON.stringify(h);
  assert.equal(race.advance(start,ms/1000+5,q),0);
  assert.equal(JSON.stringify(h),finished);
  return h;
}

for(const map of Object.keys(pacificMaps)){
  test(map+' replays an exact first finish and preserves it against a slower line',()=>{
    const fast=finish(map,56,0);
    assert.equal(fast.previous,undefined);
    assert.equal(fast.summary,raceTime(fast.elapsed)+' · Personal best');
    assert.deepEqual(fast.replay.best,fast.replay.run);
    const slow=finish(map,42,6);
    assert.ok(slow.elapsed>fast.elapsed);
    assert.equal(slow.summary,raceTime(slow.elapsed)+' · Best '+raceTime(fast.elapsed));
    assert.deepEqual(slow.previous,fast.times);
    // JSON round-trip normalizes signed zeros like browser storage.
    assert.deepEqual(slow.replay.best,JSON.parse(JSON.stringify(fast.replay.run)));
    assert.equal(slow.leaders[0].time,fast.elapsed);
    assert.equal(readBest('circuit',map),fast.elapsed/1000);
  });
}
