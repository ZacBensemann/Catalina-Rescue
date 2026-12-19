import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {FlightDynamics} from '../src/physics/FlightDynamics.ts';
import {computeAircraftStats} from '../src/types.ts';

const stats=computeAircraftStats({airframe:'rescue'});
const idle={yaw:0,roll:0,pitch:0,trimPitch:0,throttleDelta:0,flaps:0};
const calm=new Vector3(), up=new Vector3(0,1,0);

function float(flood,speed,seconds,hz=60){
  const plane=new FlightDynamics(new Vector3(0,1.7,0));
  plane.hullFlood=flood;
  plane.throttle=0;
  plane.velocity.set(0,0,-speed);
  for(let i=0;i<seconds*hz;i++){
    plane.step(1/hz,idle,stats,{turbulence:0},calm,0,up,-10);
  }
  return plane;
}

test('A fresh Catalina life starts dry after a flooded ditching',()=>{
  const plane=float(85,0,1);
  assert.equal(plane.hullFlood,85);
  plane.reset(new Vector3(0,550,0));
  assert.equal(plane.hullFlood,0);
});

test('Water aboard reduces Catalina freeboard in calm seas at multiple frame rates',()=>{
  for(const hz of [30,60,120]){
    const [dry,half,full]=[0,50,100].map(f=>float(f,0,4,hz).position.y);
    assert.ok(dry>half && half>full && Number.isFinite(full),[hz,dry,half,full].join(', '));
  }
});

test('A flooded hull loses taxi speed faster when the pilot cuts power',()=>{
  const [dry,half,full]=[0,50,100].map(f=>-float(f,13,1).velocity.z);
  assert.ok(dry>half && half>full && full>=0,[dry,half,full].join(', '));
});

test('Retained water tightens the low-speed warning after liftoff until pumped out',()=>{
  for(const hz of [30,60,120]){
    const margins=[0,50,95].map(flood=>{
      const plane=new FlightDynamics(new Vector3(0,180,0));
      plane.velocity.set(0,0,-29);
      plane.throttle=0;
      plane.hullFlood=flood;
      plane.step(1/hz,idle,stats,{turbulence:0},calm,0,up,-10);
      return plane.telemetry.stallMargin;
    });
    const [dry,half,wet]=margins;
    assert.ok(dry>half && half>wet && wet>0,[hz,...margins].join(', '));
  }
});

test('Pumping a loaded Catalina restores its floating height without another impact',()=>{
  const plane=float(90,0,4);
  const low=plane.position.y;
  for(let i=0;i<60*12;i++){
    plane.hullFlood=Math.max(0,90-i/6);
    const step=plane.step(1/60,idle,stats,{turbulence:0},calm,0,up,-10);
    assert.equal(step.splashDamage,0);
    assert.equal(plane.telemetry.isOnWater,true);
  }
  assert.ok(plane.position.y>low);
  assert.ok(Math.abs(plane.position.y-float(0,0,4).position.y)<.01);
});
