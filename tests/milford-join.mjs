import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {computeAircraftStats} from '../src/types.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {alpineJoin,alpineLeadStart,milfordQueue} from '../src/game/AlpineJoin.ts';
import {milfordGrid,milfordHeight,milfordRunway,milfordStart,milfordStrip} from '../src/world/MilfordGrid.ts';

const bytes=readFileSync(new URL('../public/milford.bin',import.meta.url));
const grid=milfordGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2));
const ground=(x,z)=>milfordHeight(grid,x,z);
const rotate={cessna:27,catalina:32,mitchell:46,spitfire:38,zero:34,corsair:42,mustang:44};
const up=new Vector3(0,1,0);

function formation(model,start,spawn,wingCount=15){
  const queue=milfordQueue(wingCount);
  const {position,heading}=start==='air'?milfordStart(start,spawn):alpineLeadStart(false,true,queue);
  const lead=new FlightDynamics();
  lead.configureLand(model,start,position,heading,!spawn);
  const world={ship:{pos:lead.position,vel:lead.velocity,quat:lead.quaternion},
    extra:{milford:true,milfordQueue:queue,alpineFlight:true,alpineModel:model,alpineStart:start,alpineSpawn:spawn}};
  const planes=[lead];
  for(let slot=0;slot<wingCount;slot++){
    const f=new FlightDynamics();
    assert.equal(alpineJoin(f,world,slot,ground,[]),start);
    assert.ok(planes.every(q=>f.position.distanceTo(q.position)>(start==='air'?65:21.99)));
    planes.push(f);
  }
  return {world,planes};
}

for(const model of Object.keys(rotate)){
  test('All 16 '+model+' pilots can rotate on the sealed NZMF runway',()=>{
    const stats=landStats(model,computeAircraftStats({airframe:'rescue'}));
    for(const [start,wings,tailwind] of [['runway',15,0],['cold',15,-5],['cold',6,10]]){
      const {planes}=formation(model,start,undefined,wings);
      const wind=milfordRunway(0,tailwind,0);
      for(const [index,f] of planes.entries()){
        const {x,y,z}=f.position,strip=milfordStrip(x,z);
        assert.ok(strip.sealed && strip.along>=-373.01 && Math.abs(strip.cross)<.001);
        assert.ok(Math.abs(y-ground(x,z)-(model==='mitchell'?2.35:1.5))<1e-5);
        assert.equal(f.engineRunning,start==='runway');
        assert.ok(f.grounded && !f.velocity.length());
        f.engineRunning=true;
        const input={pitch:0,roll:0,yaw:0,trimPitch:0,flaps:.5,throttleDelta:1};
        for(let i=0;i<45*60 && f.grounded;i++){
          const {x,z}=f.position;
          f.onRunway=milfordStrip(x,z).sealed;
          assert.ok(f.onRunway,model+' '+start+' slot '+index+' overran runway');
          f.groundHeight=ground(x,z);
          if(f.telemetry.airspeedMs>=rotate[model])input.pitch=1;
          const hit=f.step(1/60,input,stats,{turbulence:0},wind,0,up,-10);
          assert.equal(hit.terrainDamage+hit.splashDamage,0);
        }
        assert.ok(!f.grounded && milfordStrip(f.position.x,f.position.z).sealed);
      }
    }
  });
}

test('Launch queue preserves two late seats, never shifts into the moving lead or off the pavement',()=>{
  assert.deepEqual([0,1,4,10,14,15,NaN].map(milfordQueue),[5,5,6,12,15,15,15]);
  for(let wings=1;wings<=13;wings++){
    const {planes,world}=formation('catalina','cold',undefined,wings);
    const traffic=planes.slice(1).map(f=>f.position);
    const origin=milfordStrip(world.ship.pos.x,world.ship.pos.z).along;
    assert.ok(Math.abs(origin+373-22*milfordQueue(wings))<.001);
    world.ship.pos.copy(milfordRunway(0,140,4.5));
    for(let slot=wings;slot<milfordQueue(wings);slot++){
      const late=new FlightDynamics();
      assert.equal(alpineJoin(late,world,slot,ground,traffic),'cold');
      const strip=milfordStrip(late.position.x,late.position.z);
      assert.ok(strip.sealed && Math.abs(strip.along-origin+22*(slot+1))<.001);
      traffic.push(late.position);
    }
    assert.equal(alpineJoin(new FlightDynamics(),world,0,ground,traffic),'air');
    assert.equal(alpineJoin(new FlightDynamics(),world,milfordQueue(wings),ground,[]),'air');
    delete world.extra.milfordQueue;
    world.ship.pos.copy(milfordRunway(0,-369,4.5));
    assert.equal(alpineJoin(new FlightDynamics(),world,0,ground),'air');
  }
});

test('Two simultaneous late arrivals cannot both select the next empty station',()=>{
  const {planes,world}=formation('catalina','cold',undefined,3);
  // The first wing has left. Both new arrivals still see only wings 2 and 3.
  const traffic=planes.slice(2,4).map(f=>f.position);
  const first=new FlightDynamics(),second=new FlightDynamics();
  assert.equal(alpineJoin(first,world,2,ground,traffic),'air');
  assert.equal(alpineJoin(second,world,3,ground,traffic),'cold');
  assert.ok(first.position.distanceTo(second.position)>65);
});

test('A late guest uses the empty station behind a rolling lead',()=>{
  const {planes,world}=formation('catalina','cold');
  const traffic=planes.slice(1).map(f=>f.position);
  const vacant=traffic.splice(11,1)[0];
  world.ship.pos.copy(milfordRunway(0,100,4.5));
  const late=new FlightDynamics();
  assert.equal(alpineJoin(late,world,0,ground,traffic),'cold');
  assert.deepEqual(late.position,vacant);
});

test('All airborne starts keep the next kilometre clear of ridges and the fiord',()=>{
  for(const spawn of [undefined,'bay','peaks','falls']){
    const {planes}=formation('mustang','air',spawn);
    for(const f of planes.slice(1)){
      assert.equal(f.gearExtension,spawn?0:1);
      if(!spawn){
        const {cross,along}=milfordStrip(f.position.x,f.position.z);
        assert.ok(Math.abs(cross)<=46);
        assert.ok(Math.abs(f.position.y-(4.5+(along-300)*.058))<1);
      }
      const forward=f.velocity.clone().normalize(),right=f.getRightVector();
      for(let d=0;d<=1000;d+=10)for(const side of [-17,0,17]){
        const p=f.position.clone().addScaledVector(forward,d).addScaledVector(right,side);
        assert.ok(p.y-(ground(p.x,p.z)??0)>80);
      }
    }
  }
});

test('An occupied NZMF runway puts the next pilot in clear air, including when the lead has rotated',()=>{
  const {world,planes}=formation('mitchell','runway');
  const traffic=planes.slice(1).map(f=>f.position);
  const f=new FlightDynamics();
  assert.equal(alpineJoin(f,world,0,ground,traffic),'air');
  assert.ok(planes.every(other=>f.position.distanceTo(other.position)>=65));
  world.ship.pos.y=50;
  assert.equal(alpineJoin(f,world,0,ground),'air');
  assert.equal(f.gearExtension,0);
});

test('An outbound Milford pilot leaving the airfield after a touch and go has no inbound gear cue',()=>{
  const {world}=formation('mustang','air');
  world.ship.vel.negate();
  const f=new FlightDynamics();
  assert.equal(alpineJoin(f,world,0,ground),'air');
  assert.equal(f.gearExtension,0);
});
