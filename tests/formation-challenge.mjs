import test from 'node:test';
import assert from 'node:assert/strict';
import {FormationChallenge} from '../src/game/FormationChallenge.ts';

import {FlightDynamics} from '../src/physics/FlightDynamics.ts';
import {WeatherSystem} from '../src/physics/WeatherSystem.ts';
import {Vector3} from 'three';
import {computeAircraftStats} from '../src/types.ts';

const course=(skill='veteran',map='lagoon',seed=0)=>new FormationChallenge(map,seed,skill,()=>0);
function fly(c,{delay=0,offset=0,bank=true,roll=false,hz=30}={}){
  const dt=1/hz;
  const position={x:0,y:0,z:0};
  const velocity={x:0,y:0,z:-54};
  for(let i=1;i<hz*95 && c.hud.phase==='playing';i++){
    const m=Math.max(0,(i*dt-delay)*54);
    const angle=c.path(m,position);
    position.y+=offset;
    const n=m/360;
    const extra=roll && n>5.2 && n<6.8?360*(n-5.2)/1.6:0;
    const bankDeg=((bank?angle:0)+extra+540)%360-180;
    c.update(dt,{position,velocity,bankDeg,onWater:false});
  }
  const result={...c.hud};
  c.dispose();
  return result;
}

test('A centred, synchronised wing earns all gates on either axis and mirrored headings',()=>{
  for(const map of ['lagoon','rift'])for(const seed of [0,1]){
    const h=fly(course('ace',map,seed));
    assert.equal(h.phase,'success');
    assert.equal(h.gatesHit,12);
    assert.equal(h.precision,100);
    assert.ok(h.score>=11980,h.score);
    assert.equal(h.progress,1);
  }
});

test('Bank, timing and height each affect the grade. Late crossings miss the deadline',()=>{
  const full=fly(course());
  for(const config of [{bank:false},{delay:1},{offset:40}]){
    const result=fly(course(),config);
    assert.equal(result.gatesHit,12);
    assert.ok(result.score<full.score);
  }
  assert.equal(fly(course(),{delay:6}).phase,'failed');
  assert.equal(fly(course('cadet'),{delay:6}).phase,'success');
  assert.equal(fly(course('ace'),{offset:51}).gatesHit,0);
});

test('An optional complete roll is credited once, independent of frame rate',()=>{
  const regular=fly(course());
  for(const hz of [20,60,120]){
    const display=fly(course(),{roll:true,hz});
    assert.ok(display.rollBonus);
    assert.ok(Math.abs(display.score-regular.score-500)<8);
  }
});

test('A stationary pilot cannot farm points. Paused time and the final state are stable',()=>{
  const c=course('cadet');
  const plane={position:c.spawn,velocity:{x:0,y:0,z:0},bankDeg:0,onWater:false};
  const initial={...c.hud};
  assert.deepEqual(c.update(0,plane),initial);
  c.update(95,plane);
  const result={...c.hud};
  assert.equal(result.gatesHit,0);
  assert.equal(result.phase,'failed');
  assert.equal(result.score,0);
  assert.deepEqual(c.update(1,plane),result);
  c.dispose();
});

// Follow the prescribed station through ordinary pitch, roll, yaw and throttle
// inputs only. Sample at 5 Hz. A fixed wind phase keeps results repeatable.
for(const east of [false,true])test('Piloted formation in crosswind · '+(east?'east':'north'),()=>{
  const mission=course('veteran',east?'rift':'coral',east?1:0);
  const up=new Vector3(0,1,0);
  const {spawn,hud:h}=mission;
  const weather=new WeatherSystem('dynamic');
  weather.frontOffset=0;
  const flight=new FlightDynamics(new Vector3(spawn.x,spawn.y,spawn.z),spawn.heading);
  const stats=computeAircraftStats({airframe:'rescue',engines:'standard',opsGear:'fast_winch'});
  flight.throttle=.78;
  const hz=30,dt=1/hz;
  const controls={pitch:0,roll:0,yaw:0,flaps:0,throttleDelta:0,trimPitch:0};
  const limit=(x,m=1)=>Math.max(-m,Math.min(m,x));
  const target=new Vector3(),ahead=new Vector3();
  for(let i=1;i<hz*100;i++){
    const t=i*dt, pos=flight.position,a=flight.telemetry,rate=flight.angularVelocity;
    const state=weather.update(dt,t,pos);
    const wind=weather.getWindAt(pos,t,[]);
    const v=flight.velocity;
    if(i%(hz/5)===1){
      mission.path(t*54,target);
      const bank=mission.path((t+.9)*54,ahead);
      const desired=ahead.sub(target).divideScalar(.9);
      const cross=east?'z':'x',along=east?'x':'z',direction=east?1:-1;
      const heightError=target.y-pos.y,sideError=target[cross]-pos[cross],lag=(target[along]-pos[along])*direction;
      const track=limit((desired[cross]-v[cross]+sideError*.26)/54,.5);
      const plan=limit(bank+track*80,43);
      const climb=limit(desired.y+heightError*.28,6);
      const speed=54+lag*.18;
      const power=.55+.1*(speed-v[along]*direction);
      controls.throttleDelta=limit((power-flight.throttle)*7);
      controls.pitch=limit((climb-v.y)*.065-rate.x*.28,.4);
      controls.roll=limit((plan-a.bankDeg)*.04+rate.z*.3);
      controls.yaw=limit(track*.65+rate.y*.3,.22);
    }
    flight.step(dt,controls,stats,state,wind,0,up,-10);
    assert.ok(pos.y>90,'Lost terrain clearance');
    mission.update(dt,{position:pos,velocity:v,onWater:flight.telemetry.isOnWater,bankDeg:flight.telemetry.bankDeg});
    if(h.phase!=='playing')break;
  }
  mission.dispose();
  assert.equal(h.phase,'success');
  assert.ok(h.gatesHit>=10);
  assert.ok(h.precision>50);
});
