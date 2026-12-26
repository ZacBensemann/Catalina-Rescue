import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {computeAircraftStats} from '../src/types.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {milfordGrid,milfordHeight} from '../src/world/MilfordGrid.ts';
import {fjordRoutes,fjordLockSeconds} from '../src/game/FjordRoutes.ts';
import {FjordPursuit} from '../src/game/FjordPursuit.ts';

const raw=readFileSync(new URL('../public/milford.bin',import.meta.url));
const grid=milfordGrid(new Int16Array(raw.buffer,raw.byteOffset,raw.byteLength/2));
const terrain=(x,z)=>milfordHeight(grid,x,z);
const stats=landStats('corsair',computeAircraftStats({airframe:'rescue'}));
const calm=new Vector3(),up=new Vector3(0,1,0);
const clamp=(x,range=1)=>Math.min(range,Math.max(-range,x));

function fly(index,dt){
  const {start,points}=fjordRoutes[index];
  const mission=new FjordPursuit(index,terrain);
  const plane=new FlightDynamics();
  plane.configureLand('corsair','air',new Vector3(start.x,start.y,start.z),start.heading);
  plane.pitchLimiter=true;
  const p=plane.position,v=plane.velocity,w=plane.angularVelocity;
  const input={pitch:0,roll:0,yaw:0,trimPitch:0,flaps:0,throttleDelta:0};
  let state=mission.snapshot(),clearance=Infinity,maxLock=0,breakUntil=0,sign=0;
  for(let i=0;i<361/dt;i++){
    const t=i*dt;
    const gate=points[state.point];
    const vx=gate.x-p.x,vz=gate.z-p.z;
    const a=plane.telemetry;

    const angle=Math.atan2(v.x*vz-v.z*vx,v.x*vx+v.z*vz);
    // React about 350 ms after the lock starts. Pull through the current
    // turn or turn toward the next checkpoint when flying wings level.
    if(t>=breakUntil && state.lock*fjordLockSeconds(index)>.35){
      sign = Math.sign(Math.abs(a.bankDeg)>10?a.bankDeg:angle || 1);
      breakUntil=t+2.2;
    }
    const error=t<breakUntil?sign:angle;
    const bank=a.bankDeg*Math.PI/180;
    const pitchRate=9.81*Math.tan(bank)*Math.sin(bank)/a.airspeedMs;
    const climb=clamp((gate.y-p.y)*.28,36);
    input.pitch=clamp(.9*pitchRate+.039*(climb-v.y)-w.x*.4,.8);
    input.roll=clamp((clamp(error*98,67)-a.bankDeg)*.035+w.z*.32);
    input.yaw=clamp(error*.56+w.y*.32,.4);
    input.throttleDelta=clamp((110-a.airspeedMs)*.1+(.33-plane.throttle)*2);
    plane.groundHeight=terrain(p.x,p.z);
    const hit=plane.step(dt,input,stats,{turbulence:0},calm,0,up,-10);
    clearance=Math.min(clearance,p.y-(terrain(p.x,p.z)??0));
    state=mission.update(dt,[{id:'pilot',x:p.x,y:p.y,z:p.z,speed:Math.hypot(v.x,v.z),onWater:plane.telemetry.isOnWater}],1);
    maxLock=Math.max(maxLock,state.lock);
    assert.equal(hit.terrainDamage+hit.splashDamage,0);
    assert.ok(clearance>40,'Low clearance at '+t+' s: '+clearance);
    for(const h of state.hunters)assert.ok(h.y-(terrain(h.x,h.z)??0)>10);
    if(state.phase==='safe'||state.phase==='lost')break;
  }
  assert.equal(state.phase,'safe','Failed before '+points[state.point].name+' at '+(360-state.seconds)+' s');
  assert.equal(state.point,points.length-1);
  assert.ok(maxLock>.14 && maxLock<1,'Hunter lock was never broken');
  assert.ok(state.seconds>60);
  return {clearance,seconds:360-state.seconds,maxLock};
}

for(const [index,route] of fjordRoutes.entries())for(const hz of [30,60]){
  test(route.name+' · Corsair breaks pursuit and escapes at '+hz+' Hz',t=>{
    const {clearance,seconds,maxLock}=fly(index,1/hz);
    t.diagnostic(Math.round(seconds)+' s, minimum clearance '+Math.floor(clearance)+' m, peak lock '+Math.round(maxLock*100)+'%');
  });
}
