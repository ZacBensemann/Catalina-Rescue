import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {computeAircraftStats} from '../src/types.ts';
import {milfordRunway,milfordLandmarks,milfordFinal,milfordGrid,milfordHeight,milfordStart,milfordStrip} from '../src/world/MilfordGrid.ts';

const bytes=readFileSync(new URL('../public/milford.bin',import.meta.url));
const grid=milfordGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2));
const models=['cessna','spitfire','corsair','mustang','zero','mitchell','catalina'];
const base=computeAircraftStats({airframe:'rescue'});
const calm=new Vector3(),up=new Vector3(0,1,0);
const weather={turbulence:0};
const hz=60,dt=1/hz;

test('NZMF scenery contains a deep sound between Mitre Peak and the Lion',()=>{
  assert.equal(milfordLandmarks.length,9);
  for(const [name,x,z] of milfordLandmarks){
    const h=milfordHeight(grid,x,z);
    if(name==='Milford Sound' || name==='Tasman Sea')assert.equal(h,null);
    if(name==='Mitre Peak')assert.ok(h>1500);
    if(name==='The Lion')assert.ok(h>1150);
    if(name==='NZMF')assert.equal(h,3);
  }
  assert.throws(()=>milfordGrid(new Int16Array(2)));
});

test('The low arrival and Stirling flyby both have four kilometres of clear flight ahead',()=>{
  for(const key of ['bay','falls']){
    const {position:p,heading}=milfordStart('air',key);
    assert.equal(milfordHeight(grid,p.x,p.z),null);
    for(let d=0;d<=4000;d+=10){
      const h=milfordHeight(grid,p.x-d*Math.sin(heading),p.z-d*Math.cos(heading))??0;
      assert.ok(p.y-h>=125,key+' at '+d);
    }
  }
});

test('Stirling faces the camera beyond the left wing with clear sight to the crest and pool',()=>{
  const {position:p,heading}=milfordStart('air','falls');
  const [,x,z]=milfordLandmarks.find(([name])=>name==='Stirling Falls');
  const crest=new Vector3(x,160,z),pool=new Vector3(-4160,8,-6874);
  const mid=crest.clone().lerp(pool,.5);
  const bearing=(heading-Math.atan2(p.x-mid.x,p.z-mid.z))*180/Math.PI;
  assert.ok(bearing< -29 && bearing> -34);
  assert.ok(p.x<pool.x && pool.x<crest.x);
  assert.ok(p.distanceTo(mid)>950 && p.distanceTo(mid)<1400);
  for(const target of [crest,pool]){
    for(let i=1;i<100;i++){
      const sample=p.clone().lerp(target,i/100);
      assert.ok((milfordHeight(grid,sample.x,sample.z)??0)<sample.y);
    }
  }
});

test('NZMF runway and apron are level and the outbound start points up the sound',()=>{
  for(const [left,right,length] of [[-45,45,410],[45,180,260]]){
    for(let r=left;r<=right;r+=5)for(let t=-length;t<=length;t+=10){
      const {x,z}=milfordRunway(r,t);
      assert.ok(Math.abs(milfordHeight(grid,x,z)-3)<1e-6);
      const strip=milfordStrip(x,z);
      assert.ok(Math.abs(strip.cross-r)<1e-6 && Math.abs(strip.along-t)<1e-6);
      assert.equal(strip.sealed,Math.abs(r)<=8 && Math.abs(t)<=383.5);
    }
  }
  const {position,heading}=milfordStart('runway');
  assert.ok(position.x>0 && position.z>0 && heading>0 && heading<Math.PI/2);
  const off=milfordRunway(0,384);
  assert.equal(milfordStrip(off.x,off.z).sealed,false);
});

test('RWY 11 inbound final is clear and no guidance points into the mountains',()=>{
  const {position,heading}=milfordStart('air');
  const v=new Vector3(-Math.sin(heading),0,-Math.cos(heading)).multiplyScalar(50);
  assert.match(milfordFinal(position,v),/RWY 11 · CENTRED · ON SLOPE/);
  assert.match(milfordFinal(milfordRunway(40,3400,184.3),v),/STEER RIGHT/);
  assert.match(milfordFinal(milfordRunway(-40,3400,184.3),v),/STEER LEFT/);
  assert.equal(milfordFinal(position,v.clone().negate()),undefined);
  assert.equal(milfordFinal(milfordRunway(0,-3400,184.3),v.clone().negate()),undefined);
  for(let d=0;d<=4200;d+=5)for(const cross of [-12,0,12]){
    const p=milfordRunway(cross,d+300,4.5+d*.058);
    assert.ok(p.y>(milfordHeight(grid,p.x,p.z)??0),'clearance at '+d);
  }
});

function setup(model,start,spawn){
  const flight=new FlightDynamics();
  const stats=landStats(model,base);
  const {position,heading}=milfordStart(start,spawn);
  flight.configureLand(model,start,position,heading,!spawn);
  flight.pitchLimiter=true;
  const controls={throttleDelta:0,pitch:0,roll:0,yaw:0,trimPitch:0,flaps:0};
  function step(){
    const {x,z}=flight.position;
    const strip=milfordStrip(x,z);
    flight.onRunway=strip.sealed || strip.grass;
    flight.groundHeight=milfordHeight(grid,x,z);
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
  test(`NZMF ${model} stays parked with engine off until startup`,()=>{
    const {flight,step}=setup(model,'cold');
    const origin=flight.position.clone();
    flight.wheelBrake=true;
    for(let i=0;i<5*hz;i++)assert.ok(step().sealed);
    assert.equal(flight.engineRunning,false);
    assert.equal(flight.grounded,true);
    assert.ok(flight.position.distanceTo(origin)<.01);
  });

  test(`NZMF ${model} rotates on pavement and maintains a minute of powered departure`,()=>{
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
    assert.ok(flight.position.y>103);
    const strip=milfordStrip(flight.position.x,flight.position.z);
    assert.ok(strip.along>383.5 && Math.abs(strip.cross)<1);
  });

  test(`NZMF ${model} has a safe hands-off start on final, the sound, Mitre Peak and Stirling Falls`,()=>{
    for(const spawn of [undefined,'bay','peaks','falls']){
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
