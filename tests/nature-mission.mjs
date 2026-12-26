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
import {NatureMission} from '../src/game/NatureMission.ts';
import {CloudField} from '../src/physics/CloudField.ts';
import {metres} from '../src/game/NatureRoutes.ts';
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
const clamp=(v,n=1)=>Math.min(n,Math.max(-n,v));
const launch=(mode,seed=0)=>new NatureMission(mode,'fjord',seed,'veteran',()=>-10);
const sample=(position,onWater=false,speed=0)=>({position,velocity:{x:0,y:0,z:-speed},onWater,bankDeg:0});
const offset=(g,along,cross=0,y=g.y)=>({
  x:g.x+along*g.nx+cross*g.nz,z:g.z+along*g.nz-cross*g.nx,y
});

test('A lost raft needs a low search pass, gentle water taxi and a steady pickup',()=>{
  const m=launch('search'), h=m.hud, raft=m.gates[0];
  assert.ok(metres(raft,h)>350 && metres(raft,h)<h.radius);
  m.update(3,sample({...raft,y:191}));
  assert.equal(h.progress,0);
  m.update(3,sample({...raft,y:145}));
  assert.equal(h.progress,.5);
  m.update(3,sample(raft,true,14));
  assert.equal(h.progress,.5);
  m.update(2,sample(raft,true,8));
  assert.equal(h.rescued,0);
  m.update(.1,sample(offset(raft,82),true));
  assert.equal(h.progress,.5);
  m.update(3,sample(raft,true,8));
  assert.equal(h.rescued,3);
  assert.equal(h.phase,'success');
  const result={...h};
  m.update(30,sample(raft,true));
  assert.deepEqual(h,result);
  m.dispose();
});

test('Landing outside the marked lane fails, accurate touchdowns score more',()=>{
  function land(along,cross){
    const m=launch('emergency'),p=offset(m.gates[0],along,cross);
    m.update(1,sample(p,true,30));
    if(!cross)assert.equal(m.hud.phase,'playing');
    m.update(1,sample(p,true,7));
    m.dispose();
    return m.hud;
  }
  assert.equal(land(0,90).phase,'failed');
  assert.equal(land(300,1).phase,'failed');
  assert.ok(land(0,0).score>land(170,31).score);
});

test('A stone arch checks wing clearance on a skipped frame and rejects overflight',()=>{
  for(const [dx,y,outcome] of [[0,5,'playing'],[86,39,'failed'],[0,134,'failed'],[0,260,'playing']]){
    const m=launch('canyon'),g=m.gates[0];
    m.update(.1,sample(offset(g,-70,dx,y)));
    m.update(.1,sample(offset(g,70,dx,y)));
    assert.equal(m.hud.phase,outcome);
    assert.equal(!!m.hud.crashed,outcome==='failed');
    assert.equal(m.hud.progress>0,y===5);
    m.dispose();
  }
});

test('Both hurricane transects agree with the weather field and require correct altitude',()=>{
  for(const map of Object.keys(pacificMaps))for(const seed of [0,1,2,3]){
    const m=new NatureMission('hurricane',map,seed,'veteran',()=>-10);
    const cloud=new CloudField({hurricane:true,seed});
    const weather=new WeatherSystem('tropical_squall');
    m.update(10,sample({...m.gates[0],y:50}));
    assert.equal(m.hud.score,0);
    for(const [i,g] of m.gates.entries()){
      cloud.sample(i,g,weather.getState(),new Vector3());
      if([0,2,7,9].includes(i))assert.ok(cloud.wall>.95);
      if(i===1||i===8)assert.equal(cloud.immersion,0);
      m.update(15,sample(g));
      assert.equal(m.hud.progress,(i+1)/m.gates.length);
    }
    assert.equal(m.hud.phase,'success');
    m.dispose();
  }
});

test('Timeout loses every nature mission, retry preserves course, disposal detaches meshes',()=>{
  for(const mode of ['hurricane','canyon','search','emergency']){
    const m=launch(mode,46),repeat=launch(mode,46);
    assert.deepEqual(m.gates,repeat.gates);
    const root=new Group();
    root.add(m.group);
    const start=sample(m.spawn);
    const initial={...m.hud};
    for(const t of [0,-1,NaN])m.update(t,start);
    assert.deepEqual(m.hud,initial);
    m.update(999,start);
    assert.equal(m.hud.phase,'failed');
    assert.equal(m.hud.seconds,0);
    m.dispose();
    repeat.dispose();
    assert.equal(root.children.length,0);
  }
});

// Test pilots read the instruments five times a second and operate only
// rudder, throttle, elevators, ailerons and flaps. No trajectory snapping.
function fly(world,mode,seed){
  const emergency=mode==='emergency',hurricane=mode==='hurricane';
  const w=new WeatherSystem(hurricane?'tropical_squall':'dynamic');
  const cloud=new CloudField({hurricane,seed});
  const m=new NatureMission(mode,world.map,seed,'veteran',(x,z)=>world.getIslandCollisionHeight(x,z));
  const f=new FlightDynamics(),p=f.position,v=f.velocity,r=f.angularVelocity;
  const start=m.spawn,contacts=new AirframeContacts();
  f.reset(new Vector3(start.x,start.y,start.z),emergency?0:start.heading);
  if(emergency){
    const wind=w.getWindAt(p,0,world.islands);
    f.configureApproach(wind.applyAxisAngle(up,-start.heading));
    v.applyAxisAngle(up,start.heading);
    f.quaternion.premultiply(new Quaternion().setFromAxisAngle(up,start.heading));
    f.leftEngineDamage=100;
  }else f.throttle=.78;
  const input={pitch:0,roll:0,yaw:0,flaps:emergency?1:0,throttleDelta:0,trimPitch:0};
  const dt=1/20,label=world.map+' '+mode+' seed '+seed;
  let damage=0;
  for(let i=1;m.hud.phase==='playing';i++){
    const t=dt*i;
    const ambient=w.update(dt,t,p),wind=w.getWindAt(p,t,world.islands);
    const state=cloud.sample(t,p,ambient,wind);
    f.icing=cloud.icing;
    const wave=world.getWaveHeight(p.x,p.z,t,state.seaState);
    const normal=world.getWaveNormal(p.x,p.z,t,state.seaState);
    if(i%4===1){
      const a=f.telemetry;
      const g=m.gates[Math.round(m.hud.progress*m.gates.length)]??m.gates[0];
      const dx=g.x-p.x,dz=g.z-p.z,dist=metres(p,g);
      const speed=Math.hypot(v.x,v.z);
      const angle=(x,z)=>Math.atan2(v.x*z-v.z*x,v.x*x+v.z*z);
      if(emergency){
        const along=dx*g.nx+dz*g.nz;
        const target=Math.max(0,along)*.052+2;
        const climb=clamp((target-p.y)*.25-speed*.052,3);
        const error=angle(dx+g.nx*180,dz+g.nz*180);
        input.throttleDelta=along>330?clamp((.85-f.throttle)*5):-1;
        input.roll=clamp((clamp(error*85,12)-a.bankDeg)*.04+r.z*.3);
        input.pitch=clamp((climb-v.y)*.055,.32);
        input.yaw=clamp(error*.4+r.y*.4+f.throttle*.24,.5);
      }else{
        const ahead=Math.max(0,250-dist);
        const error=angle(dx+g.nx*ahead,dz+g.nz*ahead);
        const climb=clamp((g.y-p.y)*speed/Math.max(100,dist),6);
        input.pitch=clamp((climb-v.y)*.06-r.x*.28,.32);
        input.roll=clamp((clamp(error*83,36)-a.bankDeg)*.04+r.z*.3);
        input.yaw=clamp(error*.6+r.y*.3,.29);
        input.throttleDelta=clamp((.55-f.throttle)*8);
      }
      if(process.env.TRACE && i%40===1)console.log(label,[t,p.x,p.y,p.z,dist,speed,a.bankDeg,input.pitch,input.roll,input.yaw,m.hud.progress].map(n=>n.toFixed(2)).join(' '));
    }
    contacts.begin(p,f.quaternion);
    const hit=f.step(dt,input,stats,state,wind,wave,normal,-10);
    damage+=hit.splashDamage+hit.terrainDamage;
    const reason=contacts.check(p,f.quaternion,world,t,state.seaState,[],false);
    assert.ok(!reason && damage<25,label+' '+reason+' hull loss '+damage+' at '+t);
    m.update(dt,{position:p,velocity:v,onWater:f.telemetry.isOnWater,bankDeg:f.telemetry.bankDeg,quaternion:f.quaternion});
  }
  assert.equal(m.hud.phase,'success',label+' '+m.hud.objective+' at '+m.hud.progress);
  m.dispose();
}

for(const map of Object.keys(pacificMaps))test(map+' · nature mission flight checks',()=>{
  const world=terrain(map);
  const ground=(x,z)=>world.getIslandCollisionHeight(x,z);
  for(const seed of [0,1,2,3]){
    const mission=new NatureMission('search',map,seed,'veteran',ground);
    const site=mission.gates[0];
    assert.ok(metres(mission.spawn,site)>1400);
    assert.ok(ground(mission.spawn.x,mission.spawn.z)<0);
    for(let i=0;i<24;i++){
      const t=Math.PI*i/12;
      assert.ok(ground(site.x+95*Math.sin(t),site.z+95*Math.cos(t))<0);
    }
    mission.update(23,sample({...site,y:130}));
    mission.update(3,sample(site,true,6));
    assert.equal(mission.hud.rescued,3);
    mission.dispose();
  }
  for(const mode of ['emergency','canyon','hurricane']){
    if(process.env.NATURE_TEST && process.env.NATURE_TEST!==mode)continue;
    for(const seed of (process.env.NATURE_ALL?[0,1,2,3]:[0]))fly(world,mode,seed);
  }
});
