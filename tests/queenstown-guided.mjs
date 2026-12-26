import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Vector3} from 'three';
import {AlpineRescue} from '../src/game/AlpineRescue.ts';
import {alpineRoutes} from '../src/game/AlpineRoutes.ts';
import {TasmanAssist} from '../src/game/TasmanAssist.ts';
import {FlightDynamics,landStats} from '../src/physics/FlightDynamics.ts';
import {WeatherSystem} from '../src/physics/WeatherSystem.ts';
import {computeAircraftStats} from '../src/types.ts';
import {queenstownGrid,queenstownHeight} from '../src/world/QueenstownGrid.ts';
import {terrain} from './nature-world.mjs';

const bytes=readFileSync(new URL('../public/queenstown.bin',import.meta.url));
const grid=queenstownGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2));
// Only the wave and normal functions are shared with the Pacific fixture.
const water=terrain('lagoon'),stats=landStats('catalina',computeAircraftStats({airframe:'rescue'}));
const neutral=Object.freeze({pitch:0,roll:0,yaw:0,trimPitch:0,flaps:0,throttle:0,throttleDelta:0,useAbsoluteThrottle:false});

for(const [index,route] of alpineRoutes.entries())for(const practice of [false,true]){
  test(route.name+' · '+(practice?'landing practice':'full rescue')+' under real Catalina dynamics',()=>{
    const entry=practice?route.final:route.start,{x,z}=route.raft;
    const f=new FlightDynamics(),assist=new TasmanAssist(),sky=new WeatherSystem('golden_clear'),dt=1/30;
    f.configureLand('catalina','air',new Vector3(entry.x,entry.y,entry.z),entry.heading);
    const p=f.position,v=f.velocity,rescue=new AlpineRescue(index,practice);
    let s=rescue.snapshot(),firstWater,damage=0;
    for(let i=0;i<360*30&&s.phase!=='saved';i++){
      const t=i*dt,wx=sky.update(dt,t,p),wind=sky.getWindAt(p,t,[]);
      const wave=water.getWaveHeight(p.x,p.z,t,wx.seaState),normal=water.getWaveNormal(p.x,p.z,t,wx.seaState);
      f.groundHeight=queenstownHeight(grid,p.x,p.z);
      const input=s.phase==='search'?neutral:assist.control(dt,f,neutral,x,z,wind,wave);
      const hit=f.step(dt,input,stats,wx,wind,wave,normal,-10);
      assert.equal(hit.terrainDamage,0);
      damage+=hit.splashDamage;
      if(f.groundHeight!==null)assert.ok(p.y-f.groundHeight>65,'Terrain clearance');
      const onWater=f.telemetry.isOnWater,speed=Math.hypot(v.x,v.z);
      if(onWater)firstWater??={distance:Math.hypot(p.x-x,p.z-z),speed};
      s=rescue.update(dt,[{id:'pilot',x:p.x,y:p.y,z:p.z,onWater,speed}]);
    }
    assert.ok(damage<25 && firstWater.speed<42);
    assert.ok(firstWater.distance>450 && firstWater.distance<900);
    assert.equal(s.phase,'saved');
    assert.equal(s.rescued,3);
    assert.equal(s.scout,practice?undefined:'pilot');
    assert.ok(s.seconds>0);
  });
}
