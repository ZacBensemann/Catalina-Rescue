import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from 'three';
import {jumpZone,jumpStart,jumpHint} from '../src/game/JumpRun.ts';
import {distanceToDZ,Skydive,DZ_RADIUS,MOTUEKA} from '../src/game/Skydive.ts';
import {wanakaStrip} from '../src/world/WanakaGrid.ts';
import {SceneryContacts} from '../src/world/SceneryContacts.ts';
import {createWanakaAirport} from '../src/graphics/WanakaAirport.ts';
import {rescueGround} from '../server/rescue-ground.mjs';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {computeAircraftStats} from '../src/types.ts';

test('Wānaka landing circle clears the airport, both strips and sloping ground',t=>{
  assert.equal(jumpZone(),MOTUEKA);
  const zone=jumpZone(true);
  const ctx=new Proxy({},{get:(obj,key)=>obj[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const contacts=new SceneryContacts();
  createWanakaAirport(new Scene(),contacts,true);
  for(let dx=-DZ_RADIUS;dx<=DZ_RADIUS;dx+=2)for(let dz=-DZ_RADIUS;dz<=DZ_RADIUS;dz+=2){
    if(Math.hypot(dx,dz)>DZ_RADIUS)continue;
    const x=zone.x+dx,z=zone.z+dz,y=rescueGround('wanaka',x,z);
    assert.ok(Math.abs(y-zone.y)<.2);
    const strip=wanakaStrip(x,z);
    assert.ok(!strip.grass && !strip.sealed && strip.cross< -80);
    assert.equal(contacts.jumper(new Vector3(x,y,z)),'');
  }
});

for(const region of ['tasman','wanaka'])for(const exit of [false,true]){
  test(region+' '+(exit?'short final':'full climb')+' reaches a precise neutral reserve landing',()=>{
    const wn=region==='wanaka',zone=jumpZone(wn);
    const run=jumpStart(wn,exit);
    const ground=(x,z)=>rescueGround(region,x,z);
    const agl=run.y-ground(run.x,run.z);
    assert.ok(Math.abs(agl-(exit?780:455))<15);
    assert.ok(Math.abs(distanceToDZ(run.x,run.z,zone)-(exit?560:3200))<.01);
    assert.match(jumpHint(run.x,agl,run.z,run.yaw,zone),exit?/Jump near/:/Climb/);
    assert.match(jumpHint(run.x,agl,run.z,run.yaw+Math.PI,zone),/Circle back/);
    const f=new FlightDynamics();
    f.configureLand('cessna','air',new Vector3(run.x,run.y,run.z),-run.yaw);
    f.throttle=.88;
    const controls={throttleDelta:0,pitch:0,roll:0,yaw:0,trimPitch:0,flaps:0};
    const stats=landStats('cessna',computeAircraftStats({airframe:'rescue'}));
    const up=new Vector3(0,1,0),wind=new Vector3();
    let cue=-1;
    for(let frame=0;frame<75*60;frame++){
      const {x,z}=f.position;
      f.groundHeight=ground(x,z);
      f.step(1/60,controls,stats,{turbulence:0},wind,0,up,-10);
      const p=f.position,yaw=f.telemetry.headingDeg*Math.PI/180;
      const hint=jumpHint(p.x,p.y-ground(p.x,p.z),p.z,yaw,zone);
      if(cue<0 && hint.startsWith('Jump now'))cue=frame;
      if(cue<0 || frame<cue+12)continue;
      if(exit)assert.ok(cue/60>=4 && cue/60<=5,'cue at '+cue/60+'s');
      const s=new Skydive(p.x+2.3*Math.cos(yaw),p.y-1.8,p.z+2.3*Math.sin(yaw),yaw,zone);
      s.step(65,0,0,false,ground);
      assert.equal(s.phase,'landed');
      assert.ok(s.safe && s.distance<8,'missed by '+s.distance+'m');
      return;
    }
    assert.fail('Did not reach jump cue');
  });
}
