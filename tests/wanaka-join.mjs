import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {computeAircraftStats} from '../src/types.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {alpineJoin,alpineLeadStart} from '../src/game/AlpineJoin.ts';
import {wanakaGrid,wanakaHeight,haweaLevel,wanakaRunway,wanakaStart,wanakaStrip} from '../src/world/WanakaGrid.ts';

const bytes=readFileSync(new URL('../public/wanaka.bin',import.meta.url));
const grid=wanakaGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2));
const ground=(x,z)=>wanakaHeight(grid,x,z),water=(x,z)=>haweaLevel(grid,x,z);
const rotate={cessna:27,catalina:32,mitchell:46,spitfire:38,zero:34,corsair:42,mustang:44};
const up=new Vector3(0,1,0);

function formation(model,start,spawn){
  const {position,heading}=start==='air'?wanakaStart(start,spawn):alpineLeadStart(true);
  const lead=new FlightDynamics();
  lead.configureLand(model,start,position,heading,!spawn);
  const world={ship:{pos:lead.position,vel:lead.velocity,quat:lead.quaternion},
    extra:{wanaka:true,alpineFlight:true,alpineModel:model,alpineStart:start,alpineSpawn:spawn}};
  const planes=[lead];
  for(let slot=0;slot<15;slot++){
    const f=new FlightDynamics();
    assert.equal(alpineJoin(f,world,slot,ground,[],water),start);
    assert.ok(planes.every(q=>f.position.distanceTo(q.position)>(start==='air'?65:27.99)));
    planes.push(f);
  }
  return {world,planes};
}

for(const model of Object.keys(rotate)){
  test('All 16 '+model+' pilots can rotate on the sealed NZWF runway',()=>{
    const stats=landStats(model,computeAircraftStats({airframe:'rescue'}));
    for(const start of ['runway','cold']){
      const {planes}=formation(model,start);
      const wind=wanakaRunway(0,start==='cold'?10:0,0);
      for(const [index,f] of planes.entries()){
        const {x,y,z}=f.position,strip=wanakaStrip(x,z);
        assert.ok(strip.sealed && strip.along>=-581 && Math.abs(strip.cross)<.001);
        assert.ok(Math.abs(y-ground(x,z)-(model==='mitchell'?2.35:1.5))<1e-5);
        assert.equal(f.engineRunning,start==='runway');
        assert.ok(f.grounded && !f.velocity.length());
        f.engineRunning=true;
        const input={pitch:0,roll:0,yaw:0,trimPitch:0,flaps:.5,throttleDelta:1};
        for(let i=0;i<45*60 && f.grounded;i++){
          const {x,z}=f.position;
          f.onRunway=wanakaStrip(x,z).sealed;
          assert.ok(f.onRunway,model+' '+start+' slot '+index+' overran runway');
          f.groundHeight=ground(x,z);
          if(f.telemetry.airspeedMs>=rotate[model])input.pitch=1;
          const hit=f.step(1/60,input,stats,{turbulence:0},wind,0,up,-10);
          assert.equal(hit.terrainDamage+hit.splashDamage,0);
        }
        assert.ok(!f.grounded && wanakaStrip(f.position.x,f.position.z).sealed);
      }
    }
  });
}

test('A late guest uses the empty station behind a rolling lead',()=>{
  const {planes,world}=formation('catalina','cold');
  const traffic=planes.slice(1).map(f=>f.position);
  const vacant=traffic.splice(11,1)[0];
  world.ship.pos.copy(wanakaRunway(0,100,72.5));
  const late=new FlightDynamics();
  assert.equal(alpineJoin(late,world,0,ground,traffic,water),'cold');
  assert.deepEqual(late.position,vacant);
});

test('All airborne starts keep the next kilometre clear of ridges and both lakes',()=>{
  for(const spawn of [undefined,'bay','peaks','hawea']){
    const {planes}=formation('mustang','air',spawn);
    for(const f of planes.slice(1)){
      assert.equal(f.gearExtension,spawn?0:1);
      const forward=f.velocity.clone().normalize(),right=f.getRightVector();
      for(let d=0;d<=1000;d+=10)for(const side of [-17,0,17]){
        const p=f.position.clone().addScaledVector(forward,d).addScaledVector(right,side);
        assert.ok(p.y-(ground(p.x,p.z)??water(p.x,p.z))>80);
      }
    }
  }
});

test('Late guests joining a floating lead distinguish Hāwea from Lake Wānaka',()=>{
  const {world}=formation('catalina','runway');
  world.ship.vel.set(0,0,-8);
  for(const [x,level] of [[2400,65],[-8000,0]]){
    world.ship.pos.set(x,level+1,-24000);
    const late=new FlightDynamics();
    assert.equal(alpineJoin(late,world,0,ground,[],water),'air');
    assert.equal(late.position.y,level+110);
    const fallback=new FlightDynamics();
    alpineJoin(fallback,world,0,ground);
    assert.ok(fallback.position.y>=175);
  }
});
