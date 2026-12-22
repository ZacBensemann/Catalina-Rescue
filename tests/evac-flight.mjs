import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import ts from 'typescript';
import {Group,Vector3,Quaternion} from 'three';
import {pacificMaps} from '../src/world/PacificMaps.ts';

import {FlightDynamics} from '../src/physics/FlightDynamics.ts';
import {WeatherSystem} from '../src/physics/WeatherSystem.ts';
import {AirframeContacts} from '../src/physics/AirframeContacts.ts';
import {computeAircraftStats} from '../src/types.ts';
import {EvacMission} from '../src/game/EvacMission.ts';
import {evacPilot} from './evac-pilot.mjs';
import {dispatchEvac,evacRoute} from '../src/game/EvacRoutes.ts';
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
const stats=computeAircraftStats({airframe:'rescue',engines:'standard',opsGear:'fast_winch'});
const up=new Vector3(0,1,0);

// Mirror the game spawn, then use pilot controls only. Sample the instruments
// five times a second. No heading locks, velocity corrections or force assists.
function attempt(world,route,passengerKg,full=false,difficulty='veteran'){
  const hz=full?20:30,dt=1/hz;
  const pilot=evacPilot();
  const flight=new FlightDynamics(), weather=new WeatherSystem('golden_clear');
  const mission=new EvacMission(route.pickups,world.tenderPosition,route.volcano,difficulty,route.name,route.condition);
  const first=route.pickups[0], pos=flight.position;
  const distance=()=>Math.hypot(first.x-pos.x,first.z-pos.z);
  const heading=Math.atan2(pos.x-first.x,pos.z-first.z);
  pos.y=Math.min(86,Math.max(25,distance()*.056));
  flight.reset(pos,heading);
  const breeze=weather.getWindAt(pos,0,world.islands);
  flight.configureApproach(breeze.applyAxisAngle(up,-heading));
  flight.velocity.applyAxisAngle(up,heading);
  flight.quaternion.premultiply(new Quaternion().setFromAxisAngle(up,heading));

  const input={pitch:0,roll:0,yaw:0,flaps:1,throttleDelta:0,trimPitch:0};
  const contacts=new AirframeContacts();
  const label=world.map+' / '+first.name+(full?' / seed ':' / ')+passengerKg+(full?'':' kg');
  let ash=0,touchdown,loaded,departure,damage=0;
  for(let i=1;i<=hz*(full?650:80);i++){
    const t=i*dt;
    const state=weather.update(dt,t,pos);
    const wind=weather.getWindAt(pos,t,world.islands);
    if(!flight.telemetry.isOnWater){
      wind.x+=ash*(4*Math.sin(t*2)+1.3*Math.sin(t*5.3));
      wind.y+=ash*Math.min(1,Math.max(0,pos.y)/35)*2.2*Math.cos(t*1.6);
    }
    const wave=world.getWaveHeight(pos.x,pos.z,t,state.seaState);
    const normal=world.getWaveNormal(pos.x,pos.z,t,state.seaState);
    if(!full && i%(hz/5)===1){
      const d=distance();
      input.throttleDelta=d>500?0:-1;
      if(loaded){
        input.yaw=0;
        input.throttleDelta=1;
        input.flaps=.5;
        input.pitch=flight.velocity.length()>25?.32:0;
      }else if(touchdown){
        // Point the hull at the beacon with gentle rudder while slowing.
        const fw=flight.getForwardVector();
        const cross=fw.x*(first.z-pos.z)-fw.z*(first.x-pos.x);
        input.yaw=Math.max(-.4,Math.min(.4,2*cross/Math.max(.1,d)));
        input.pitch=0;
      }else{
        // Aim for a 3 m/s descent, easing the sink rate near the surface.
        const sink=Math.min(3,Math.max(1,pos.y*.18));
        input.pitch=Math.max(-.1,Math.min(.35,(-sink-flight.velocity.y)*.055));
      }
    }
    contacts.begin(pos,flight.quaternion);
    const hit=flight.step(dt,full?pilot(flight,mission.hud,t):input,stats,state,wind,wave,normal,-10);
    damage+=hit.splashDamage+hit.terrainDamage;
    const reason=contacts.check(pos,flight.quaternion,world,t,state.seaState,[],false);
    if(reason)assert.fail(label+' '+reason+' at '+t+' s');
    const speed=Math.hypot(flight.velocity.x,flight.velocity.z)*1.94384;
    const onWater=flight.telemetry.isOnWater;
    const h=mission.update(dt,{...pos,onWater,speed});
    ash+=(h.hazard-ash)*(1-Math.exp(-dt*1.8));
    if(full){
      if(h.missed)assert.fail(label+' missed '+h.log.at(-1).name+' at '+t+' s, '+Math.round(pos.y)+' m high, '+Math.round(speed)+' kt, '+Math.round(Math.hypot(pos.x-route.pickups[h.log.length-1].x,pos.z-route.pickups[h.log.length-1].z))+' m away');
      flight.passengerKg=h.aboard*75;
      if(h.phase==='success'){
        assert.equal(h.groupsSaved,3);
        return t;
      }
      continue;
    }
    if(!touchdown && onWater)touchdown=distance();
    if(!loaded && h.groupsSaved){
      assert.equal(h.missed,0,label);
      assert.ok(touchdown>150 && touchdown<400,label+' touchdown distance '+touchdown);
      assert.ok(speed<=35 && distance()<=80,label+' failed pickup limits');
      assert.ok(t<60,label+' late pickup '+t);
      loaded=t;
      departure=pos.clone();
      // Stress the first water runway at full passenger capacity too.
      flight.passengerKg=passengerKg;
    }
    if(loaded && pos.y>10){
      const run=pos.distanceTo(departure);
      assert.ok(damage<10,label+' hull damage '+damage);
      assert.ok(t-loaded<20 && run<360,label+' takeoff '+run+' m');
      if(process.env.TRACE)console.log(label,'touch, board, damage, run, climb',
        [touchdown,loaded,damage,run,t-loaded].map(v=>v.toFixed(1)).join(' '));
      return run;
    }
  }
  assert.fail(label+(loaded?' failed takeoff':' missed boarding'));
}

for(const map of Object.keys(pacificMaps)){
  test(map+' opens with a flyable approach, boarding and loaded departure',()=>{
    const world=terrain(map);
    const seen=new Set();
    for(let seed=0;seed<100 && seen.size<3;seed++){
      const route=evacRoute(map,seed);
      const first=route.pickups[0];
      if(seen.has(first.name))continue;
      seen.add(first.name);
      const normal=attempt(world,route,75*first.people);
      const heavy=attempt(world,route,1350);
      assert.ok(heavy>normal,first.name+' full load should extend the takeoff run');
    }
    assert.equal(seen.size,3);
  });
}

// Opt in with EVAC_ALL=1 for the longer end-to-end route sweep.
if(process.env.EVAC_ALL==='1'){
  const difficulty=process.env.EVAC_DIFFICULTY??'veteran';
  const incident=process.env.EVAC_INCIDENT??'Standard';
  test('All 87 itineraries reach the tender with everyone aboard · '+difficulty+' '+incident,()=>{
    const times=[],failures=[];
    for(const map of Object.keys(pacificMaps)){
      const world=terrain(map);
      const seen=new Set();
      for(let seed=0;seed<300;seed++){
        const route=dispatchEvac(map,seed,incident);
        const key=route.pickups.map(p=>p.name).join('/');
        if(seen.has(key))continue;
        seen.add(key);
        try{times.push(attempt(world,route,seed,true,difficulty));}
        catch(error){failures.push(error.message);}
      }
    }
    assert.deepEqual(failures,[]);
    assert.equal(times.length,87);
    times.sort((a,b)=>a-b);
    console.log('Route seconds (min, median, max)',times[0],times[43],times.at(-1));
  });
}
