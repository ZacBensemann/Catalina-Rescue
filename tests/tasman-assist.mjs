import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from 'three';
import {TasmanAssist} from '../src/game/TasmanAssist.ts';
import {raftX,raftZ,rescueStart,rescueContact} from '../src/game/TasmanContact.ts';
import {TasmanRescue} from '../src/game/TasmanRescue.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {WeatherSystem} from '../src/physics/WeatherSystem.ts';
import {computeAircraftStats} from '../src/types.ts';
import {terrain} from './nature-world.mjs';

// Only use the shared procedural sea from this fixture. The Tasman bay has
// no volcanic islands, and the contact tests check its actual elevation map.
const ocean=terrain('lagoon');
const stats=landStats('catalina',computeAircraftStats({airframe:'rescue'}));
const neutral=Object.freeze({pitch:0,roll:0,yaw:0,trimPitch:0,flaps:0,
  throttle:0,throttleDelta:0,useAbsoluteThrottle:false});
function start(slot,air,x,z){
  const s=rescueStart(slot,air,x,z);
  const f=new FlightDynamics();
  f.configureLand('catalina','air',new Vector3(s.x,s.y,s.z),s.heading);
  if(!air){
    f.velocity.set(0,0,0);
    f.throttle=0;
  }
  return f;
}

function fly(slot,delay,hz,air=true,x=raftX,z=raftZ,clock=0){
  const f=start(slot,air,x,z),p=f.position,v=f.velocity;
  const assist=new TasmanAssist(),sky=new WeatherSystem('golden_clear');
  const rescue=new TasmanRescue(true),dt=1/hz;
  const wing={flightId:2,id:'wing',airframe:'rescue',name:'tasman',
    pose:{pos:p,vel:v,quat:f.quaternion,hull:1,throttle:0}};
  let firstWater,totalDamage=0,arrival;
  for(let i=0;i<135*hz;i++){
    const time=clock+i*dt,wx=sky.update(dt,time,p),wind=sky.getWindAt(p,time,[]);
    const wave=ocean.getWaveHeight(p.x,p.z,time,wx.seaState);
    const normal=ocean.getWaveNormal(p.x,p.z,time,wx.seaState);
    const input=i<delay*hz?neutral:assist.control(dt,f,neutral,x,z,wind,wave);
    const hit=f.step(dt,input,stats,wx,wind,wave,normal,-10);
    assert.equal(hit.terrainDamage,0);
    assert.ok(hit.splashDamage<25,'Hard landing in slot '+slot);
    totalDamage+=hit.splashDamage;
    wing.onWater=f.telemetry.isOnWater;
    wing.pose.throttle=f.throttle;
    const contact=rescueContact(wing,2,x,z);
    if(wing.onWater && !firstWater)firstWater=contact;
    // The crew sends SOS at 1 second and fires a flare when prompted.
    rescue.step(dt,i===hz || rescue.status.phase==='flare',contact);
    if(rescue.status.phase==='saved')arrival??=i;
    if(arrival && i-arrival>=20*hz)break;
  }
  assert.equal(rescue.status.phase,'saved','Pickup failed in slot '+slot);
  assert.ok(totalDamage<25,'Wave damage in slot '+slot+': '+totalDamage);
  if(air){
    assert.ok(firstWater.distance>450 && firstWater.distance<900);
    assert.ok(firstWater.speed<42);
  }
  assert.ok(Math.hypot(p.x-x,p.z-z)<60,'Drifted away after pickup in slot '+slot);
  assert.ok(Math.hypot(v.x,v.z)<2,'Still moving after pickup in slot '+slot);
}

test('All 15 inbound headings recover survivors after a four-second delayed engagement',()=>{
  for(let slot=0;slot<15;slot++)fly(slot,4,30);
});

test('Immediate engagement in real waves works at different frame rates and at a displaced raft',()=>{
  fly(0,0,60);
  fly(4,0,20);
  fly(11,0,60,true,raftX+300,raftZ-120,18);
});

test('Water starts can taxi to the raft without taking off',()=>{
  for(const slot of [0,5,10])fly(slot,0,60,false);
});

test('Pilot axes override assistance without mutating the flight or input',()=>{
  const f=start(3,true,raftX,raftZ),assist=new TasmanAssist();
  const override=Object.freeze({...neutral,pitch:-.7,roll:.8,yaw:-1});
  const snapshot=JSON.stringify(f);
  const result=assist.control(1/60,f,override,raftX,raftZ,new Vector3(4,0,0),0);
  assert.equal(JSON.stringify(f),snapshot);
  for(const key of ['pitch','roll','yaw'])assert.equal(result[key],override[key]);
  assert.equal(result.flaps,1);
  assert.equal(result.useAbsoluteThrottle,true);
});
