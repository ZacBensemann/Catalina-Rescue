import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {computeAircraftStats} from '../src/types.ts';
import {haweaLevel,hasHaweaVertex,wanakaRunway,wanakaLandmarks,wanakaFinal,wanakaGrid,wanakaHeight,wanakaStart,wanakaStrip} from '../src/world/WanakaGrid.ts';

const bytes=readFileSync(new URL('../public/wanaka.bin',import.meta.url));
const grid=wanakaGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2));
const models=['cessna','spitfire','corsair','mustang','zero','mitchell','catalina'];
const base=computeAircraftStats({airframe:'rescue'});
const calm=new Vector3(),up=new Vector3(0,1,0);
const weather={turbulence:0};
const hz=60,dt=1/hz;

test('Wānaka terrain distinguishes the two lake surfaces and mountain landmarks',()=>{
  assert.equal(wanakaLandmarks.length,9);
  for(const [name,x,z] of wanakaLandmarks){
    const h=wanakaHeight(grid,x,z);
    assert.equal(haweaLevel(grid,x,z),name==='Lake Hāwea'?65:0);
    if(['Glendhu Bay','Lake Wānaka','Lake Hāwea'].includes(name))assert.equal(h,null);
    else assert.ok(h>0,name);
    if(name==='Roys Peak')assert.ok(h>1250);
  }
  assert.throws(()=>wanakaGrid(new Int16Array(2)));
});

test('Hāwea follows triangle intersections and leaves unrelated low ground dry',()=>{
  const raw=new Int16Array(601*801).fill(69);
  const k=300*601+200;
  raw[k]=-65;
  raw[k+3]=61;
  const sample=wanakaGrid(raw),x=-8000,z=-16000;
  assert.equal(hasHaweaVertex(sample,k),true);
  assert.equal(hasHaweaVertex(sample,k+3),false);
  assert.equal(wanakaHeight(sample,x+10,z+10),null);
  assert.equal(haweaLevel(sample,x+10,z+10),65);
  assert.equal(wanakaHeight(sample,x+30,z+30),67);
  assert.equal(haweaLevel(sample,x+30,z+30),0);
  assert.equal(wanakaHeight(sample,x+240,z),61);
  assert.equal(haweaLevel(sample,x+240,z),0);
});

test('NZWF runway, grass strip and hangar apron are level, with clear approaches both ways',()=>{
  for(const [left,right,length] of [[-75,75,630],[50,250,390]]){
    for(let r=left;r<=right;r+=10)for(let t=-length;t<=length;t+=10){
      const {x,z}=wanakaRunway(r,t);
      assert.ok(Math.abs(wanakaHeight(grid,x,z)-71)<1e-6);
      const strip=wanakaStrip(x,z);
      assert.ok(Math.abs(strip.cross-r)<1e-6 && Math.abs(strip.along-t)<1e-6);
    }
  }
  const grass=wanakaRunway(-47,0);
  assert.equal(wanakaStrip(grass.x,grass.z).grass,true);
  for(const sign of [-1,1]){
    const v=wanakaRunway(0,-sign*45,0);
    const p=wanakaRunway(0,sign*3580,252.3);
    assert.ok(wanakaFinal(p,v).includes((sign<0?'RWY 11':'RWY 29')+' · CENTRED · ON SLOPE'));
    assert.equal(wanakaFinal(p,v.negate()),undefined);
    for(let a=480;a<=3580;a+=10){
      const point=wanakaRunway(0,a*sign,72.5+(a-480)*.058);
      assert.ok(point.y>wanakaHeight(grid,point.x,point.z));
    }
  }
});

test('Catalina touches down on each lake at the local waterline',()=>{
  for(const spawn of ['bay','hawea']){
    const flight=new FlightDynamics(),stats=landStats('catalina',base);
    const {position,heading}=wanakaStart('air',spawn);
    const {x,z}=position;
    const level=haweaLevel(grid,x,z);
    assert.equal(level,spawn==='bay'?0:65);
    flight.configureLand('catalina','air',position,heading,false);
    flight.position.y=level+2.15;
    flight.velocity.set(0,-.4,0);
    flight.throttle=0;
    flight.groundHeight=wanakaHeight(grid,x,z);
    const controls={throttleDelta:0,pitch:0,roll:0,yaw:0,trimPitch:0,flaps:0};
    const hit=flight.step(dt,controls,stats,weather,calm,level,up,-10);
    assert.equal(hit.terrainDamage+hit.splashDamage,0);
    assert.equal(flight.telemetry.isOnWater,true);
    assert.ok(Math.abs(flight.position.y-level-2.15)<.05);
  }
});

function setup(model,start,spawn){
  const flight=new FlightDynamics();
  const stats=landStats(model,base);
  const {position,heading}=wanakaStart(start,spawn);
  flight.configureLand(model,start,position,heading,!spawn);
  flight.pitchLimiter=true;
  const controls={throttleDelta:0,pitch:0,roll:0,yaw:0,trimPitch:0,flaps:0};
  function step(){
    const {x,z}=flight.position;
    const strip=wanakaStrip(x,z);
    flight.onRunway=strip.sealed || strip.grass;
    flight.groundHeight=wanakaHeight(grid,x,z);
    const hit=flight.step(dt,controls,stats,weather,calm,haweaLevel(grid,x,z),up,-10);
    assert.equal(hit.terrainDamage+hit.splashDamage,0);
    assert.equal(flight.telemetry.isOnWater,false);
    assert.equal(flight.telemetry.isStalling,false);
    assert.ok(Number.isFinite(flight.position.lengthSq()));
    return strip;
  }
  return {flight,controls,step};
}

for(const model of models){
  test(`NZWF ${model} stays parked with engine off until startup`,()=>{
    const {flight,step}=setup(model,'cold');
    const origin=flight.position.clone();
    flight.wheelBrake=true;
    for(let i=0;i<5*hz;i++)assert.ok(step().sealed);
    assert.equal(flight.engineRunning,false);
    assert.equal(flight.grounded,true);
    assert.ok(flight.position.distanceTo(origin)<.01);
  });

  test(`NZWF ${model} rotates on pavement and maintains a minute of powered departure`,()=>{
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
    assert.ok(flight.position.y>171);
    const strip=wanakaStrip(flight.position.x,flight.position.z);
    assert.ok(strip.along>600 && Math.abs(strip.cross)<1);
  });

  test(`NZWF ${model} has a safe hands-off start on final, the bay, the peaks and Hāwea`,()=>{
    for(const spawn of [undefined,'bay','peaks','hawea']){
      const {flight,step}=setup(model,'air',spawn);
      const origin=flight.position.clone();
      let clearance=Infinity;
      for(let i=0;i<32*hz;i++){
        step();
        assert.equal(flight.grounded,false);
        clearance=Math.min(clearance,flight.position.y-(flight.groundHeight??haweaLevel(grid,flight.position.x,flight.position.z)));
      }
      assert.ok(flight.position.distanceTo(origin)>1000);
      assert.ok(clearance>60,`${spawn??'final'} clears terrain by only ${clearance} m`);
    }
  });
}
