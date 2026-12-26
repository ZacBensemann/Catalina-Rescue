import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {alpineJoin,alpineLeadStart} from '../src/game/AlpineJoin.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {queenstownGrid,queenstownHeight,queenstownStart,queenstownStrip} from '../src/world/QueenstownGrid.ts';

const bytes=readFileSync(new URL('../public/queenstown.bin',import.meta.url));
const grid=queenstownGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2));
const ground=(x,z)=>queenstownHeight(grid,x,z);
const models=['cessna','catalina','mitchell','spitfire','zero','corsair','mustang'];
function snapshot(model,start,spawn){
  const lead=new FlightDynamics();
  const {position,heading}=start==='air'?queenstownStart(start,spawn):alpineLeadStart();
  lead.configureLand(model,start,position,heading,!spawn);
  return {ship:{pos:lead.position,vel:lead.velocity,quat:lead.quaternion},
    extra:{alpineFlight:true,alpineModel:model,alpineStart:start,alpineSpawn:spawn}};
}

test('All sixteen cold or running aircraft fit the strip before any remote poses arrive',()=>{
  for(const start of ['cold','runway'])for(const model of models){
    const world=snapshot(model,start),positions=[world.ship.pos];
    assert.ok(945.5-queenstownStrip(world.ship.pos.x,world.ship.pos.z).along>1100);
    for(let slot=0;slot<15;slot++){
      const wing=new FlightDynamics();
      assert.equal(alpineJoin(wing,world,slot,ground),start);
      assert.equal(wing.grounded,true);
      assert.equal(wing.velocity.length(),0);
      assert.equal(wing.engineRunning,start==='runway');
      assert.equal(wing.gearExtension,1);
      const p=wing.position,{along,cross,sealed}=queenstownStrip(p.x,p.z);
      assert.ok(sealed && along>-900 && along< -190 && Math.abs(cross)+16<22.5);
      assert.ok(Math.abs(p.y-ground(p.x,p.z)-(model==='mitchell'?2.35:1.5))<1e-5);
      assert.ok(positions.every(q=>p.distanceTo(q)>=45));
      positions.push(p);
    }
  }
});

test('Vacant queue stations remain fixed while the lead rolls and a late pilot replaces a vacancy',()=>{
  const world=snapshot('cessna','runway'),traffic=[];
  for(let slot=0;slot<15;slot++){
    const wing=new FlightDynamics();
    alpineJoin(wing,world,slot,ground,traffic);
    traffic.push(wing.position);
  }
  world.ship.pos.set(0,48.5,0);
  const vacant=traffic.splice(6,1)[0],late=new FlightDynamics();
  assert.equal(alpineJoin(late,world,0,ground,traffic),'runway');
  assert.deepEqual(late.position,vacant);
});

function airborne(world,model){
  const traffic=[world.ship.pos];
  for(let slot=0;slot<15;slot++){
    const f=new FlightDynamics();
    assert.equal(alpineJoin(f,world,slot,ground),'air');
    assert.ok(!f.grounded && f.engineRunning);
    assert.ok(Math.abs(f.velocity.length()-landStats(model,{}).cruiseSpeed)<1e-5);
    assert.ok(Math.abs(f.velocity.y)<1e-6);
    assert.ok(traffic.every(p=>f.position.distanceTo(p)>65));
    const forward=f.velocity.clone().normalize(),right=f.getRightVector();
    for(let d=0;d<=1000;d+=10)for(const side of [-17,0,17]){
      const p=f.position.clone().addScaledVector(forward,d).addScaledVector(right,side);
      assert.ok(Math.abs(p.x)<23900 && p.z> -39900 && p.z<23900);
      assert.ok(p.y-(ground(p.x,p.z)??0)>80);
    }
    traffic.push(f.position);
  }
  return traffic;
}

test('All air starts retain model cruise, wing separation and terrain clearance across the first kilometre',()=>{
  for(const spawn of [undefined,'peaks','bay'])for(const model of models){
    const world=snapshot(model,'air',spawn);
    const positions=airborne(world,model);
    const late=new FlightDynamics();
    alpineJoin(late,world,0,ground,positions);
    assert.ok(positions.every(p=>late.position.distanceTo(p)>65));
    if(model==='mustang')assert.equal(late.gearExtension,spawn?0:1);
  }
});

test('Late joins to a former cold start follow the airborne host over peaks, even beyond Pacific limits',()=>{
  const world=snapshot('mitchell','cold');
  world.ship.vel.set(65,-30,-40);
  world.ship.pos.set(5100,1450,5900);
  airborne(world,'mitchell');
  world.ship.vel.set(0,-50,0);
  for(const [x,z] of [[-23600,-39500],[23800,23500],[21000,-37000]]){
    world.ship.pos.copy(new Vector3(x,1400,z));
    const pilots=airborne(world,'mitchell');
    assert.ok(pilots.every(p=>Math.abs(p.x)>18000));
  }
});
