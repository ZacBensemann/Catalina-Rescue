import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {computeAircraftStats} from '../src/types.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {wanakaHeight,wanakaGrid,haweaLevel} from '../src/world/WanakaGrid.ts';

const bytes=readFileSync(new URL('../public/wanaka.bin',import.meta.url));
const grid=wanakaGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.length/2));
const up=new Vector3(0,1,0),calm=new Vector3();
function approach(model,x,z,altitude,vertical,speed){
  const flight=new FlightDynamics();
  const stats=landStats(model,computeAircraftStats({airframe:'rescue'}));
  const controls={trimPitch:0,roll:0,pitch:0,yaw:0,flaps:1,throttleDelta:0,useAbsoluteThrottle:true,throttle:0};
  const position=new Vector3(x,haweaLevel(grid,x,z)+altitude,z);
  flight.configureLand(model,'air',position,0);
  flight.velocity.set(0,vertical,-speed);
  function step(power=0){
    const {x,z}=flight.position;
    controls.throttle=power;
    flight.groundHeight=wanakaHeight(grid,x,z);
    return flight.step(1/60,controls,stats,{turbulence:0},calm,haweaLevel(grid,x,z),up,-10);
  }
  return {flight,step};
}

test('Catalina flares onto Lake Hāwea, slows to idle and taxis with the same draft as Lake Wānaka',()=>{
  const upper=approach('catalina',2400,-24000,5,-1.1,32);
  const lower=approach('catalina',-8000,-25600,5,-1.1,32);
  let touchdown;
  for(let frame=0;frame<50*60;frame++){
    for(const {flight,step} of [upper,lower]){
      const hit=step(frame>=35*60 ? .12 : 0);
      assert.equal(hit.terrainDamage+hit.splashDamage,0);
      assert.equal(flight.grounded,false);
      assert.equal(flight.groundHeight,null);
    }
    const a=upper.flight,b=lower.flight;
    assert.ok(Math.abs(a.position.y-b.position.y-65)<.1);
    assert.equal(a.telemetry.isOnWater,b.telemetry.isOnWater);
    if(a.telemetry.isOnWater && touchdown===undefined)touchdown=frame;
    if(frame===35*60)assert.ok(a.velocity.length()<1.5);
    if(frame>35*60)assert.ok(a.telemetry.isOnWater && a.position.y>66 && a.position.y<67);
  }
  assert.ok(touchdown>0 && touchdown<5*60);
  assert.ok(upper.flight.velocity.length()>3);
  assert.ok(upper.flight.position.z< -24400);
});

test('Taxiing up the Hāwea shore transfers support from hull to wheels without a datum jump',()=>{
  const {flight,step}=approach('catalina',2400,-31045,1.8,0,4);
  for(let frame=0;frame<10*60;frame++){
    const previous=flight.position.y;
    const hit=step(.12);
    assert.equal(hit.terrainDamage+hit.splashDamage,0);
    assert.ok(Math.abs(flight.position.y-previous)<.1);
    if(frame<4*60)assert.ok(flight.telemetry.isOnWater && !flight.grounded);
  }
  assert.ok(flight.grounded && !flight.telemetry.isOnWater);
  assert.ok(flight.groundHeight>67);
  assert.equal(flight.position.y,flight.groundHeight+1.5);
});

test('A raised lake is still water for non-amphibious aircraft and hard landings',()=>{
  const cessna=approach('cessna',2400,-24000,2,-1,28);
  assert.ok(cessna.step().terrainDamage>=100);
  const hard=approach('catalina',2400,-24000,2.2,-15,30);
  assert.ok(hard.step().splashDamage>=25);
});
