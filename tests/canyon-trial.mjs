import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Quaternion,Vector3} from 'three';
import {itinerary} from '../src/game/NatureRoutes.ts';

import {reviewLeg} from '../src/game/LapPlayback.ts';

test('leg review finds the lost sector without carrying forward a deficit',()=>{
  assert.deepEqual(reviewLeg([1250,2250,3750,4620],[1000,2000,3000,4000]),
    {index:2,lost:500,from:2000});
  assert.deepEqual(reviewLeg([900,2310,3310],[1000,2000,3000]),
    {index:1,lost:410,from:900});
  assert.equal(reviewLeg([900,1900],[1000,2000]),undefined);
  assert.equal(reviewLeg([900],[1000,2000]),undefined);
});

const data=new Map();
let blocked=false;
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem(key){if(blocked)throw Error('Storage blocked');return data.get(key)??null;},
  setItem(key,value){if(blocked)throw Error('Storage blocked');data.set(key,String(value));},
  removeItem(key){data.delete(key);}
}});
const {CircuitTrial}=await import('../src/game/CircuitTrial.ts');
const {readBest}=await import('../src/game/PersonalBests.ts');
const {LagoonCircuit,start}=await import('../src/game/LagoonCircuit.ts');
const sky={weather:'dynamic',windFrom:160,windSpeed:8,hour:10,timeRate:1};
const config={
  weather:sky.weather,conditions:sky,model:'catalina',difficulty:'veteran',
  loadout:{airframe:'rescue',engines:'standard',opsGear:'fast_winch',turret:'fifty_cal'}
};
const yaw=g=>new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.atan2(-g.nx,-g.nz));
function launch(cloudBase,natureSeed=0){
  const {origin,gates}=itinerary('canyon','rift',natureSeed,()=>-10);
  assert.equal(gates.length,14);
  const p=new Vector3().copy(origin),q=yaw(gates[0]);
  const trial=new CircuitTrial('rift',{...config,nature:'canyon',natureSeed,cloudBase},14,p,new Group(),q);
  trial.step(.01,p,q,false,sky);
  return {trial,gates,q};
}
function fly({trial,gates},sector,assist=-1){
  for(const [i,g] of gates.entries()){
    const pos=new Vector3().copy(g),normal=new Vector3(g.nx,0,g.nz);
    const time=(i+1)*sector;
    trial.step(time-.1,pos.clone().addScaledVector(normal,-5),yaw(g),i===assist,sky);
    trial.step(time+.3,pos.clone().addScaledVector(normal,15),yaw(g),false,sky,.25);
  }
  assert.deepEqual(trial.hud.times,gates.map((_,i)=>(i+1)*sector*1000));
  return trial.hud;
}

test('Canyon Run preserves the Rift Slalom record and separates reciprocal routes and cloud bases',()=>{
  const lap=new LagoonCircuit('rift',config),q=new Quaternion();
  lap.advance(start,.01,q,false,sky);
  for(const [i,g] of lap.gates.entries()){
    const t=(i+1)*18;
    lap.advance(g.center.clone().addScaledVector(g.normal,-5),t-.1,q,false,sky);
    lap.advance(g.center.clone().addScaledVector(g.normal,15),t+.3,q,false,sky);
  }
  assert.equal(readBest('circuit','rift'),lap.gates.length*18);
  assert.equal(readBest('canyon','rift'),undefined);
  const forward=fly(launch(350),12);
  assert.equal(forward.previous,undefined);
  assert.equal(readBest('canyon','rift'),168);
  assert.equal(readBest('circuit','rift'),lap.gates.length*18);
  assert.deepEqual(launch(350,2).trial.hud.previous,forward.times);
  assert.equal(launch(450).trial.hud.previous,undefined);
  const reverse=fly(launch(350,1),13);
  assert.equal(reverse.previous,undefined);
  assert.deepEqual(launch(350,3).trial.hud.previous,reverse.times);
  assert.deepEqual(launch(350).trial.hud.previous,forward.times);
  const retry=new LagoonCircuit('rift',config);
  retry.advance(start,.01,q,false,sky);
  assert.deepEqual(retry.trial.previous,lap.trial.times);
});

test('A slower canyon replay retains the winning trace with its initial heading and all arch crossings',()=>{
  const first=launch(500,1),best=fly(first,11);
  const next=launch(500,3);
  assert.ok(next.trial.hud.ghost);
  const {replay}=fly(next,14);
  assert.deepEqual(replay.best,best.replay.run);
  assert.equal(replay.run.times.at(-1),196000);
  assert.equal(replay.best.times.at(-1),154000);
  const spawn=new Quaternion().fromArray(replay.best.poses[0],4).normalize();
  assert.ok(spawn.angleTo(first.q)<.005);
  for(const [i,g] of first.gates.entries()){
    const pose=replay.best.poses.find(p=>p[0]===best.times[i]);
    assert.deepEqual(pose.slice(1,4),[g.x*10,g.y*10,g.z*10]);
  }
});

test('Brief assistance switches divisions without displacing the manual canyon ghost',()=>{
  const manual=fly(launch(650),15);
  const assisted=fly(launch(650),12,7);
  assert.ok(assisted.assisted);
  assert.equal(assisted.previous,undefined);
  assert.deepEqual(launch(650).trial.hud.previous,manual.times);
  assert.deepEqual(fly(launch(650),14,1).previous,assisted.times);
});

test('Blocked persistence keeps the canyon ghost available for a rematch this session',()=>{
  blocked=true;
  try{
    const best=fly(launch(900),13);
    assert.ok(best.sessionOnly);
    const next=launch(900);
    assert.ok(next.trial.hud.ghost);
    assert.deepEqual(fly(next,14).replay.best,best.replay.run);
  }finally{blocked=false;}
});
