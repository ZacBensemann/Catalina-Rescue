import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {computeAircraftStats} from '../src/types.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {alpineLeadStart} from '../src/game/AlpineJoin.ts';
import {queenstownGrid,queenstownHeight,queenstownRunway,queenstownStrip} from '../src/world/QueenstownGrid.ts';

const bytes=readFileSync(new URL('../public/queenstown.bin',import.meta.url));
const grid=queenstownGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2));
// Rotation cues in m/s from the game's wheel contact model.
const rotate={cessna:27,catalina:32,mitchell:46,spitfire:38,zero:34,corsair:42,mustang:44};

function departure(model,start,hz,tailwind,pull){
  const {position,heading}=alpineLeadStart();
  const stats=landStats(model,computeAircraftStats({airframe:'rescue'}));
  const f=new FlightDynamics();
  f.configureLand(model,start,position,heading);
  if(start==='cold')f.engineRunning=true;
  const up=new Vector3(0,1,0),wind=queenstownRunway(0,tailwind,0);
  const input={pitch:0,roll:0,yaw:0,trimPitch:0,flaps:.5,throttleDelta:1};
  let liftoff,clearance;
  const label=model+' '+start+' '+hz+' Hz '+tailwind+' m/s tailwind';
  for(let i=0;i<45*hz;i++){
    const {x,z,y}=f.position,strip=queenstownStrip(x,z);
    const remaining=945.5-strip.along;
    if(!f.grounded && liftoff===undefined){
      liftoff=remaining;
      assert.ok(strip.sealed && remaining>0,label+' overshot the runway');
      assert.equal(f.throttle,1);
    }
    if(y>=64 && clearance===undefined)clearance=remaining;
    if(remaining<=0){
      assert.ok(liftoff>0 && clearance>0,label+' did not climb 15 m before runway end');
      assert.ok(!f.grounded && !f.telemetry.isStalling && f.velocity.y>0 && y>=64,label);
      return Math.round(liftoff);
    }
    f.groundHeight=queenstownHeight(grid,x,z);
    f.onRunway=strip.sealed;
    // Hold the throttle key. Test a full rotation pull with the takeoff
    // governor, plus a gentler joystick rotation eased off at wheel lift.
    if(f.telemetry.airspeedMs>=rotate[model]){
      const climbing=pull===1 ? y>=57 : liftoff!==undefined;
      input.pitch=climbing ? Math.min(.3,Math.max(0,(11-f.telemetry.pitchDeg)*.04)) : pull;
    }
    const hit=f.step(1/hz,input,stats,{turbulence:0},wind,0,up,-10);
    assert.equal(hit.terrainDamage,0,label);
  }
  assert.fail(label+' did not depart within 45 seconds');
}

for(const model of Object.keys(rotate)){
  test(model+' clears the shortened lead takeoff roll at Queenstown',t=>{
    const calm=departure(model,'runway',60,0,1);
    const tailwind=departure(model,'cold',30,10,.65);
    t.diagnostic('At liftoff '+calm+' m remained in calm air and '+tailwind+' m with tailwind');
  });
}
