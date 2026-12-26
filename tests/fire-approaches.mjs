import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import ts from 'typescript';
import {Group,Vector3,Quaternion} from 'three';
import {pacificMaps} from '../src/world/PacificMaps.ts';

// Resolve client imports as in tender-detail.mjs. Build the actual collision
// triangles without a renderer, browser textures or animated foliage.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.\w+$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('/PacificWorld.ts'))return next(url,ctx);
    const {outputText}=ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
    });
    return {format:'module',shortCircuit:true,source:outputText};
  }
});
const {PacificWorld}=await import('../src/world/PacificWorld.ts');
hooks.deregister();

function terrain(map){
  const world=Object.assign(Object.create(PacificWorld.prototype),{
    map,terrainGrids:[],textures:{bumpMap:null,roughnessMap:null,mistTexture:null,canopyMap:null},
    sunDirection:new Vector3(0,1,0),
    group:new Group(),valleyMists:[],foliageWind:{bind(){}}
  });
  world.buildVolcanicIslands();
  assert.equal(world.terrainGrids.length,pacificMaps[map].islands.length);

  world.tenderPosition=new Vector3(0,0,260);
  world.islands=pacificMaps[map].islands.map(({x,z,r,h})=>({x,z,radius:r,peakHeight:h}));
  return world;
}
import {FireMission} from '../src/game/FireMission.ts';

for(const map of Object.keys(pacificMaps)){
  test(map+' · all coastal villages have dry land, sea access, safe runs and usable sights',()=>{
    const world=terrain(map);
    const ground=(x,z)=>world.getIslandCollisionHeight(x,z);
    const names=new Set();
    // Every shore is playable in both directions.
    for(const seed of [0,1,2,4,5,6]){
      const fire=new FireMission(map,seed,'veteran',ground);
      const {spawn,hud}=fire;
      names.add(hud.villageName);
      const label=map+' '+hud.villageName+' '+seed;
      assert.ok(hud.village.y>=1,label);
      assert.ok(hud.cells.every(c=>c.y>=1),label);
      const heading={x:-Math.sin(spawn.heading),z:-Math.cos(spawn.heading)};
      const p={position:{x:spawn.x,y:spawn.y,z:spawn.z},
        velocity:{x:heading.x*52,y:0,z:heading.z*52},
        onWater:false,windX:0,windZ:0,drop:false};
      let found=0,water=0;
      for(let i=0;i<1320;i++){
        p.position.x=spawn.x+i*heading.x*52/30;
        p.position.z=spawn.z+i*heading.z*52/30;
        const terrain=ground(p.position.x,p.position.z);
        assert.ok(spawn.y-terrain>35,label+' terrain clearance '+(spawn.y-terrain));
        if(terrain<0)water++;
        const h=fire.update(1/30,p);
        if(h.onTarget){
          found++;
          if(found===3)p.drop=true;
        }else p.drop=false;
      }
      assert.ok(water>120,label+' lacks a scoop run');
      assert.equal(hud.contained,1,label+' missed a simulated release');
      assert.ok(hud.burning>0,label+' needs a second pass');
    }
    assert.equal(names.size,3);
  });
}

import {FlightDynamics} from '../src/physics/FlightDynamics.ts';
import {WeatherSystem} from '../src/physics/WeatherSystem.ts';
import {AirframeContacts} from '../src/physics/AirframeContacts.ts';
import {computeAircraftStats} from '../src/types.ts';

// Fly with real six-axis controls sampled five times per second. Use the
// first fire's sight on approach, then turn the loaded hull towards the
// centre of the remaining cluster. No teleports or velocity corrections.
function fly(world,seed){
  const mission=new FireMission(world.map,seed,'cadet',(x,z)=>world.getIslandCollisionHeight(x,z));
  const {spawn,hud:h}=mission;
  const weather=new WeatherSystem('dynamic');
  weather.frontOffset=0;
  const flight=new FlightDynamics(new Vector3(spawn.x,spawn.y,spawn.z),spawn.heading);
  const stats=computeAircraftStats({airframe:'rescue',engines:'standard',opsGear:'fast_winch'});
  flight.passengerKg=h.litres;
  flight.throttle=.78;
  const hz=30,dt=1/hz;
  const controls={pitch:0,roll:0,yaw:0,flaps:.5,throttleDelta:0,trimPitch:0};
  const contacts=new AirframeContacts();
  let stage='first',drop=false,damage=0;
  const limit=(x,m=1)=>Math.max(-m,Math.min(m,x));
  for(let i=1;i<hz*150;i++){
    const t=i*dt, pos=flight.position,a=flight.telemetry,rate=flight.angularVelocity;
    const state=weather.update(dt,t,pos);
    const wind=weather.getWindAt(pos,t,world.islands);
    const wave=world.getWaveHeight(pos.x,pos.z,t,state.seaState);
    const normal=world.getWaveNormal(pos.x,pos.z,t,state.seaState);
    const v=flight.velocity,gs=Math.hypot(v.x,v.z);
    if(i%(hz/5)===1){
      const fw=flight.getForwardVector();
      const target=stage==='first'?h:h.cells.filter(c=>c.heat>0)
        .reduce((p,c)=>({x:p.x+c.x/h.burning,z:p.z+c.z/h.burning}),{x:0,z:0});
      const dx=target.x-pos.x,dz=target.z-pos.z;
      const turn=(x,z)=>Math.atan2(x*dz-z*dx,x*dx+z*dz);
      const hdg=turn(fw.x,fw.z),track=turn(v.x,v.z);
      if(stage==='first' && h.litres===0)stage='descent';
      if(stage==='descent' && a.isOnWater)stage='turn';
      if(stage==='turn' && h.litres===2000 && Math.abs(hdg)<.14 && Math.abs(rate.y)<.3)stage='run';
      if(stage==='run' && pos.y>6)stage='second';
      if(stage==='second' && h.litres===0)stage='clear';
      drop=h.onTarget && Math.hypot(h.aim.x-target.x,h.aim.z-target.z)<14;
      if(stage==='first' || stage==='descent' || stage==='second' || stage==='clear'){
        const follow=stage==='first' || stage==='second';
        // Turn a few degrees west on the southbound Palm Beach approach
        // to keep clear of the reef island when we turn on the water.
        const offset=stage==='descent' && seed===6 && v.x>-20?3:0;
        const bank=follow?limit(track*65,17):offset;
        const climb=stage==='descent'?-Math.max(1,Math.min(5,pos.y*.24)):limit((spawn.y-pos.y)*.19,5);
        const power=stage==='descent'?(pos.y>25?.48:.13):.85;
        controls.flaps=stage==='descent'?1:.5;
        controls.throttleDelta=limit((power-flight.throttle)*7);
        controls.pitch=limit((climb-v.y)*.065-rate.x*.28,.32);
        controls.roll=limit((bank-a.bankDeg)*.04+rate.z*.3);
        controls.yaw=follow?limit(track*.6+rate.y*.3,.22):0;
      }else{
        const run=stage==='run';
        const power=run?1:.29;
        controls.throttleDelta=limit((power-flight.throttle)*7);
        controls.pitch=run && gs>25?.32:0;
        controls.yaw=limit(hdg*1.6+rate.y*.45,run?.26:.85);
        controls.flaps=.5;
        controls.roll=run?limit(-a.bankDeg*.04+rate.z*.3,.55):0;
      }
    }
    contacts.begin(pos,flight.quaternion);
    const hit=flight.step(dt,controls,stats,state,wind,wave,normal,-10);
    damage+=hit.splashDamage+hit.terrainDamage;
    const reason=contacts.check(pos,flight.quaternion,world,t,state.seaState,[],false);
    if(reason)assert.fail(reason+' during '+stage+' on route '+seed+' at '+t);
    mission.update(dt,{position:pos,velocity:v,onWater:flight.telemetry.isOnWater,windX:wind.x,windZ:wind.z,drop});
    flight.passengerKg=h.litres;
    if(h.phase==='success'){
      assert.equal(stage,'clear');
      assert.ok(h.contained>=3);
      assert.ok(damage<stats.maxHull);
      assert.equal(h.litres,0);
      return t;
    }
  }
  assert.fail('Failed to contain '+h.villageName+' during '+stage+' on route '+seed);
}

test('Coral Crown · approach, water release, scoop, turn, loaded takeoff and containment under pilot controls',()=>{
  const world=terrain('coral');
  const times=[0,1,2,4,5,6].map(seed=>fly(world,seed));
  assert.ok(Math.max(...times)<150);
});
