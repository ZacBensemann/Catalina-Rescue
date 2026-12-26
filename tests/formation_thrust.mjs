import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {formationEngines} from '../src/game/FormationEngines.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {computeAircraftStats} from '../src/types.ts';

const base=computeAircraftStats({airframe:'rescue'});
const spawn=new Vector3(0,550,0),wind=new Vector3(),up=new Vector3(0,1,0);

function aircraft(model){
  const flight=new FlightDynamics(spawn);
  if(model)flight.configureLand(model,'air',spawn,0);
  flight.throttle=.86;
  return flight;
}

function fly(flight,hull,wing,{hz=60,seconds=1,yaw=0}={}){
  const {left,right}=formationEngines(hull,wing);
  flight.leftEngineDamage=left;
  flight.rightEngineDamage=right;
  const controls={yaw,pitch:0,roll:0,trimPitch:0,throttleDelta:0,flaps:0};
  const stats=flight.landModel?landStats(flight.landModel,base):base;
  for(let i=0;i<hz*seconds;i++)flight.step(1/hz,controls,stats,{turbulence:0},wind,0,up,-10);
  return flight;
}

for(const hz of [30,60,120]){
  test(`Catalina lead and wing lose equal forward thrust but yaw in opposite directions at ${hz} Hz`,()=>{
    const healthy=fly(aircraft(),1,false,{hz});
    assert.ok(Math.abs(healthy.angularVelocity.y)<1e-6);
    const [lead,wing]=[false,true].map(wing=>{
      const sign=wing?-1:1;
      const partial=fly(aircraft(),.475,wing,{hz});
      const failed=fly(aircraft(),.3,wing,{hz});
      assert.ok(-healthy.velocity.z > -partial.velocity.z && -partial.velocity.z > -failed.velocity.z);
      assert.ok(sign*partial.angularVelocity.y>.001);
      assert.ok(sign*failed.angularVelocity.y>sign*partial.angularVelocity.y);
      const counter=fly(aircraft(),.3,wing,{hz,yaw:sign*.4});
      assert.ok(sign*counter.angularVelocity.y<0,'opposite rudder retains authority');
      return failed;
    });
    assert.ok(Math.abs(lead.velocity.z-wing.velocity.z)<1e-6);
    assert.ok(Math.abs(lead.angularVelocity.y+wing.angularVelocity.y)<1e-6);
  });
}

test('hull repairs restore power and reduce yaw during the same flight without a respawn',()=>{
  for(const wing of [false,true]){
    // Branch identical damaged runs at the repair, retaining attitude and momentum.
    const runs=[.3,.475,.65].map(hull=>{
      const flight=fly(aircraft(),.25,wing);
      return fly(flight,hull,wing,{seconds:.25});
    });
    const [failed,partial,healthy]=runs;
    assert.ok(-healthy.velocity.z > -partial.velocity.z && -partial.velocity.z > -failed.velocity.z);
    const [a,b,c]=runs.map(f=>Math.abs(f.angularVelocity.y));
    assert.ok(a>b && b>c);
    assert.equal(healthy.leftEngineDamage,0);
    assert.equal(healthy.rightEngineDamage,0);
  }
});

test('Catalina radial losses cannot change fighter, trainer or B-25 handling',()=>{
  for(const model of ['spitfire','corsair','mustang','zero','cessna','mitchell']){
    const stock=fly(aircraft(model),1,false);
    for(const wing of [false,true]){
      const damaged=fly(aircraft(model),.2,wing);
      for(const key of ['velocity','position','quaternion','angularVelocity']){
        assert.deepEqual(damaged[key].toArray(),stock[key].toArray(),model+' '+key);
      }
    }
  }
});
