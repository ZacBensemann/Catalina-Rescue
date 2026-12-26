import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {computeAircraftStats} from '../src/types.ts';
import {queenstownGrid,queenstownHeight,queenstownStart,queenstownStrip} from '../src/world/QueenstownGrid.ts';

const bytes=readFileSync(new URL('../public/queenstown.bin',import.meta.url));
const grid=queenstownGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2));
const models=['cessna','spitfire','corsair','mustang','zero','mitchell','catalina'];
const base=computeAircraftStats({airframe:'rescue'});
const calm=new Vector3(),up=new Vector3(0,1,0);
const weather={turbulence:0};
const hz=60,dt=1/hz;

function setup(model,start,spawn){
  const flight=new FlightDynamics();
  const stats=landStats(model,base);
  const {position,heading}=queenstownStart(start,spawn);
  flight.configureLand(model,start,position,heading,!spawn);
  flight.pitchLimiter=true;
  const controls={throttleDelta:0,pitch:0,roll:0,yaw:0,trimPitch:0,flaps:0};
  function step(){
    const {x,z}=flight.position;
    const strip=queenstownStrip(x,z);
    flight.onRunway=strip.sealed || strip.grass;
    flight.groundHeight=queenstownHeight(grid,x,z);
    const hit=flight.step(dt,controls,stats,weather,calm,0,up,-10);
    assert.equal(hit.terrainDamage+hit.splashDamage,0);
    assert.equal(flight.telemetry.isOnWater,false);
    assert.equal(flight.telemetry.isStalling,false);
    assert.ok(Number.isFinite(flight.position.lengthSq()));
    return strip;
  }
  return {flight,controls,step};
}

for(const model of models){
  test(`NZQN ${model} stays parked with engine off until startup`,()=>{
    const {flight,step}=setup(model,'cold');
    const origin=flight.position.clone();
    flight.wheelBrake=true;
    for(let i=0;i<5*hz;i++)assert.ok(step().sealed);
    assert.equal(flight.engineRunning,false);
    assert.equal(flight.grounded,true);
    assert.ok(flight.position.distanceTo(origin)<.01);
  });

  test(`NZQN ${model} rotates on pavement and maintains a minute of powered departure`,()=>{
    const {flight,controls,step}=setup(model,'runway');
    let rotating=true,airborne=false;
    for(let i=0;i<60*hz;i++){
      if(rotating && flight.telemetry.altitudeMeters>12){
        rotating=false;
        flight.toggleGear(false);
      }
      // Keyboard throttle and takeoff flaps. Ease off after rotation, then
      // tap pitch-up for up to a third of a second when the climb flattens.
      controls.throttleDelta=i<3*hz?1:0;
      controls.flaps=i<25*hz ? .5 : 0;
      const pull=rotating || (flight.velocity.y<1.5 && i%90<20);
      controls.pitch=pull?Math.min(1,controls.pitch+7.8*dt):Math.max(0,controls.pitch-11*dt);
      const strip=step();
      if(!airborne){
        assert.ok(strip.sealed);
        airborne=!flight.grounded;
      }else assert.equal(flight.grounded,false);
    }
    assert.ok(airborne && !rotating);
    assert.ok(flight.position.y>147);
    const strip=queenstownStrip(flight.position.x,flight.position.z);
    assert.ok(strip.along>945.5 && Math.abs(strip.cross)<1);
  });

  test(`NZQN ${model} has a safe hands-off start on final, over the bay and near the peaks`,()=>{
    for(const spawn of [undefined,'bay','peaks']){
      const {flight,step}=setup(model,'air',spawn);
      const origin=flight.position.clone();
      let clearance=Infinity;
      for(let i=0;i<32*hz;i++){
        step();
        assert.equal(flight.grounded,false);
        clearance=Math.min(clearance,flight.position.y-(flight.groundHeight??0));
      }
      assert.ok(flight.position.distanceTo(origin)>1000);
      assert.ok(clearance>60,`${spawn??'final'} clears terrain by only ${clearance} m`);
    }
  });
}
