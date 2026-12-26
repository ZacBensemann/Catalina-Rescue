import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3, Euler} from 'three';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {computeAircraftStats} from '../src/types.ts';
import {DeckQualification} from '../src/game/DeckQualification.ts';
const stats=landStats('corsair',computeAircraftStats({airframe:'rescue'}));
function rig({line=0,z=90,sink=2.8,speed=52,bank=0,hz=60}={}){
  const f=new FlightDynamics(), mission=new DeckQualification(f),h=mission.hud;
  const input={pitch:0,roll:0,yaw:0,flaps:1,throttleDelta:0,trimPitch:0};
  const wind=new Vector3(),up=new Vector3(0,1,0);
  f.position.set(h.shipX-4+line,19.51,h.shipZ+z);
  f.velocity.set(0,-sink,-speed);
  f.quaternion.setFromEuler(new Euler(-.045,0,bank*Math.PI/180));
  const step=()=>mission.step(1/hz,input,stats,{turbulence:0},wind,0,up,-10);
  return {f,mission,h,input,step};
}

function run(r,ticks,until){
  for(let i=0;i<ticks;i++){
    r.step();
    if(until(r.h))return;
  }
  assert.fail(JSON.stringify(r.h));
}

test('Deck starts 826 m out on a 3.5 degree approach and moves north',()=>{
  const f=new FlightDynamics(), mission=new DeckQualification(f),h=mission.hud;
  assert.equal(h.distance,826);
  assert.equal(h.line,0);
  assert.ok(Math.abs(h.glide)<.01);
  assert.equal(f.gearState,'DOWN');
  const start=h.shipZ;
  for(let i=0;i<60;i++)mission.step(1/60,{pitch:0,roll:0,yaw:0,trimPitch:0,flaps:1,throttleDelta:0},
    stats,{turbulence:0},new Vector3(),0,new Vector3(0,1,0),-10);
  assert.ok(Math.abs(start-h.shipZ-7)<1e-6);
});

for(const hz of [20,60,120])test('Each wire independently arrests a rolling Corsair at '+hz+' Hz',()=>{
  const scores=[];
  for(const [index,z] of [90,80,70].entries()){
    const r=rig({z,hz});
    run(r,hz,h=>h.phase==='arrest');
    const {h,f}=r;
    assert.equal(h.wire,index+1);
    scores.push(h.score);
    const start=f.position.z-h.shipZ;
    run(r,hz*5,h=>h.phase==='service');
    const stop=f.position.z-h.shipZ;
    assert.ok(start-stop>40 && start-stop<70 && stop> -135);
    assert.ok(Math.abs(f.velocity.z+7)<.01);
    assert.equal(h.seconds,8);
    run(r,hz*9,h=>h.phase==='ready');
    assert.ok(f.wheelBrake && f.grounded);
    assert.equal(h.seconds,0);
    assert.ok(Math.abs(f.position.z-h.shipZ-105)<1e-5);
  }
  assert.ok(scores[1]>scores[0] && scores[1]>scores[2]);
});

test('No wire is caught if the hook passed overhead before touchdown',()=>{
  const r=rig({z:86.2,hz:20});
  r.f.position.y=19.60;
  run(r,20,h=>h.phase==='arrest');
  assert.equal(r.h.wire,2);
});

test('Chocks hold below 90% even when the ship reaches the end of its safe lane',()=>{
  const r=rig();
  run(r,900,h=>h.phase==='ready');
  Object.assign(r.input,{useAbsoluteThrottle:true,throttle:.89,flaps:.5});
  for(let i=0;i<6000;i++)r.step();
  assert.equal(r.h.phase,'ready');
  assert.ok(Math.abs(r.f.position.z-r.h.shipZ-105)<1e-6);
  const trapScore=r.h.score;
  r.input.throttle=1;
  run(r,900,h=>h.phase==='success');
  assert.equal(r.h.score,trapScore+200);
  assert.ok(r.f.position.y>=55 && !r.f.grounded);
  assert.equal(r.mission.impactReason,undefined);
});

test('Missed hooks, lateral errors, too fast and too slow all permit another approach',()=>{
  for(const setup of [{z:59},{line:6},{speed:70},{speed:38}]){
    const r=rig(setup);
    run(r,60,h=>h.phase==='bolter');
    assert.equal(r.h.wire,0);
    assert.equal(r.h.score,0);
    Object.assign(r.input,{pitch:.12,throttleDelta:1});
    run(r,900,h=>h.attempt===2);
    assert.equal(r.h.phase,'approach');
    assert.equal(r.f.gearState,'DOWN');
    assert.equal(r.h.distance,826);
  }
});

test('A deliberate high wave-off resets on passing the bow',()=>{
  const r=rig({z:60});
  r.f.position.y=80;
  r.step();
  assert.equal(r.h.phase,'bolter');
  assert.equal(r.h.attempt,1);
  run(r,450,h=>h.attempt===2);
  assert.equal(r.h.phase,'approach');
});

test('Unsafe sink, bank, gear, stern and tower strikes are crashes, never successful traps',()=>{
  for(const setup of [{sink:7},{bank:12},{gear:true},{height:14},{line:20,z:-20,height:32}]){
    const r=rig(setup);
    if(setup.gear)r.f.toggleGear(false);
    if(setup.height)r.f.position.y=setup.height;
    r.step();
    assert.equal(r.h.phase,'failed');
    assert.ok(r.mission.impactReason);
    assert.equal(r.h.score,0);
    assert.equal(r.h.wire,0);
  }
});
