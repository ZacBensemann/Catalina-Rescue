import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {computeAircraftStats} from '../src/types.ts';

const base=computeAircraftStats({airframe:'rescue'});
const origin=new Vector3(0,1200,0),up=new Vector3(0,1,0),calm=new Vector3();
const types=['mustang','corsair','spitfire','zero','mitchell'];

function run(model,hz,speed,assist,recover){
  const flight=new FlightDynamics(),stats=landStats(model,base);
  flight.configureLand(model,'air',origin,0);
  flight.pitchLimiter=assist;
  flight.velocity.multiplyScalar(speed);
  const input={pitch:0,roll:0,yaw:0,trimPitch:0,flaps:0,throttleDelta:0};
  const summary={stall:Infinity,last:-1,limited:Infinity,low:0,high:0,dive:0,minG:1,maxG:1,climbing:Infinity};
  const body=new Vector3();
  // Force samples use the velocity and orientation at the beginning of the step.
  const step=flight.stepSub.bind(flight);
  let tick=0;
  flight.stepSub=(...args)=>{
    const t=tick++/120;
    body.copy(flight.velocity).applyQuaternion(flight.quaternion.clone().invert());
    const angle=Math.atan2(-body.y,-body.z)*180/Math.PI;
    const damage=step(...args);
    const {aoaDeg,gForce,pitchDeg,verticalSpeedMs,isStalling}=flight.telemetry;
    assert.ok(Math.abs(aoaDeg-angle)<1e-6);
    if(isStalling){summary.stall=Math.min(t,summary.stall);summary.last=t;}
    if(flight.limitingPitch){
      assert.ok(angle*input.pitch>0,'never impede recovery or neutral release');
      summary.limited=Math.min(t,summary.limited);
    }
    summary.minG=Math.min(summary.minG,gForce);
    summary.maxG=Math.max(summary.maxG,gForce);
    summary.low=Math.min(summary.low,angle);
    summary.high=Math.max(summary.high,angle);
    if(t<2)summary.dive=Math.min(summary.dive,pitchDeg);
    if(t>=2 && verticalSpeedMs>0)summary.climbing=Math.min(summary.climbing,t-2);
    return damage;
  };
  for(let i=0;i<(recover?6:4)*hz;i++){
    const t=i/hz;
    input.pitch=t<2?-1:recover && t<5?1:0;
    flight.step(1/hz,input,stats,{turbulence:0},calm,0,up,-10);
  }
  return summary;
}

for(const model of types){
  for(const hz of [30,60,120]){
    test(model+' dive, elevator reversal and neutral release at '+hz+' Hz',()=>{
      for(const speed of [.75,1,1.15,1.4,1.6]){
        for(const recover of [false,true]){
          const manual=run(model,hz,speed,false,recover);
          assert.equal(manual.limited,Infinity);
          if(speed===.75){
            assert.ok(manual.low < -14.5 && manual.stall<1,'a sustained manual push can stall');
            if(!recover)assert.ok(manual.last<2.5,'release clears negative stall');
          }
          const safe=run(model,hz,speed,true,recover);
          const label=speed+'× cruise, '+(recover?'reversal':'release');
          assert.ok(safe.limited<1,label);
          assert.ok(safe.dive < -20,'keep useful dive authority at '+label);
          assert.equal(safe.stall,Infinity,label);
          assert.ok(safe.low > -14.5 && safe.high < 16,'physical AoA at '+label);
          assert.ok(safe.minG > -4.2 && safe.maxG < (speed>1.4?8.3:7.5),'load at '+label);
          if(recover)assert.ok(safe.climbing<3.7,'return to positive vertical speed at '+label);
        }
      }
    });
  }
}
