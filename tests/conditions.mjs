import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Vector3, Quaternion, PerspectiveCamera} from 'three';
import {Bailout} from '../src/game/Bailout.ts';
import {BoxGeometry,Group,Mesh,MeshStandardMaterial} from 'three';
import {CrashReplay} from '../src/game/CrashReplay.ts';

test('Crash camera shows separated airframe parts before debrief and releases them on retry',()=>{
  for(const [fps,aspect,water] of [[15,.48,true],[60,1.8,false]]){
    const scene=new Scene(),camera=new PerspectiveCamera(60,aspect,.1,2000);
    const source=new Group(),geometry=new BoxGeometry(4,2,5),material=new MeshStandardMaterial();
    for(const x of [-10,0,10]){
      const wing=new Mesh(geometry,material);
      wing.position.x=x;
      source.add(wing);
    }
    source.visible=false; // Cockpit view still needs a complete wreck.
    const origin=new Vector3(20,4,20);
    let released=0;
    geometry.addEventListener('dispose',()=>released++);
    const replay=new CrashReplay(scene,source,origin,new Quaternion(),new Vector3(10,-50,-40),
      (x,z)=>water?0:3+Math.max(0,x-20),water);
    assert.equal(replay.label,water?'WATER IMPACT':'GROUND IMPACT');
    const parts=scene.children.filter(o=>o.name.startsWith('Crash fragment'));
    assert.ok(parts.length>=3);
    const start=parts[0].position.clone();
    for(let t=0;t<fps*3;t++)replay.update(1/fps,camera);
    assert.equal(replay.done,false);
    assert.ok(parts[0].position.distanceTo(start)>1);
    assert.ok(camera.position.y>0);
    assert.ok(Math.abs(origin.clone().project(camera).y)<1);
    for(let t=0;t<fps;t++)replay.update(1/fps,camera);
    assert.ok(replay.done);
    replay.dispose();
    assert.equal(scene.children.length,0);
    assert.equal(released,0);
    assert.equal(source.children.length,3);
    geometry.dispose();
    material.dispose();
  }
});

test('Bailout opens, decelerates and tracks a pilot at 20 and 60 FPS, then releases its assets',()=>{
  const world={getIslandCollisionHeight:()=>-10,getWaveHeight:()=>1};
  const results=[];
  for(const fps of [20,60]){
    const scene=new Scene(),camera=new PerspectiveCamera(58,1.6,.1,2000);
    const rig=new Bailout(scene,[0,100,0,0,0,0,1,0,-25,-80]);
    const canopy=rig.root.children[1];
    assert.ok(canopy.scale.x<.1);
    let prev;
    for(let frame=1;frame<=fps*5;frame++){
      if(frame===4*fps)prev=rig.root.position.clone();
      rig.update(1/fps,world,frame/fps,1,camera);
    }
    assert.equal(canopy.scale.x,1);
    assert.ok(Math.abs(prev.y-rig.root.position.y-5.2)<.6);
    assert.ok(rig.root.position.y>2 && rig.root.position.z<0);
    assert.ok(Math.abs(rig.root.position.clone().project(camera).y)<1);
    results.push(rig.root.position.clone());
    rig.root.position.y=0;
    rig.update(1/fps,world,6,1);
    assert.equal(rig.root.position.y,2.1);
    let disposed=0;
    for(const child of rig.root.children){
      for(const asset of [child.geometry,child.material])asset.addEventListener('dispose',()=>disposed++);
    }
    rig.dispose();
    assert.equal(scene.children.length,0);
    assert.equal(disposed,6);
  }
  assert.ok(results[0].distanceTo(results[1])<.2);
});
import {CameraRig} from '../src/graphics/CameraRig.ts';
import {WeatherSystem} from '../src/physics/WeatherSystem.ts';
import {strip,runwayPosition} from '../src/world/Tasman.ts';

test('Switching external views follows the moving aircraft on the first frame in both directions', () => {
  for(const fps of [30,60,120]){
    const rig=new CameraRig(),camera=new PerspectiveCamera();
    const ctx={speed:72,position:new Vector3(10,150,0),quaternion:new Quaternion()};
    rig.update(camera,1/fps,ctx);
    for(const mode of ['locked','chase']){
      rig.setMode(mode);
      ctx.quaternion.setFromAxisAngle(new Vector3(1,1,1).normalize(),mode==='locked' ? .42 : .52);
      ctx.position.add(new Vector3(0,0,-ctx.speed/fps).applyQuaternion(ctx.quaternion));
      rig.update(camera,1/fps,ctx);
      const fresh=new CameraRig(),expected=new PerspectiveCamera();
      fresh.setMode(mode);
      fresh.update(expected,1/fps,ctx);
      assert.ok(camera.position.distanceTo(expected.position)<1e-6,mode);
      assert.ok(camera.quaternion.angleTo(expected.quaternion)<1e-6,mode);
    }
  }
});

test('Centred chase and body-relative chase preserve their respective axes', () => {
  const rig = new CameraRig(), camera = new PerspectiveCamera();
  const ctx = {speed:52, position:new Vector3(20,240,12), quaternion:new Quaternion()};
  rig.update(camera,1/60,ctx);
  assert.ok(Math.abs(camera.position.x-20)<1e-5);
  assert.ok(Math.abs(ctx.position.clone().project(camera).x)<1e-5);
  rig.setMode('locked');
  rig.reset();
  for(let i=0;i<=48;i++) {
    ctx.quaternion.setFromAxisAngle(new Vector3(0,0,1),i*Math.PI/24);
    rig.update(camera,1/60,ctx);
    const relative=camera.position.clone().sub(ctx.position).applyQuaternion(ctx.quaternion.clone().invert());
    assert.ok(relative.distanceTo(new Vector3(0,8.37,27))<1e-5);
  }
});
test('Frozen midnight, calm wind and accelerated dawn', () => {
  const config = {hour:0,timeRate:0,windSpeed:0,windFrom:90,weather:'golden_clear'};
  const system = new WeatherSystem(config.weather,config);
  system.update(10,10);
  assert.equal(system.hour,0);
  assert.equal(system.night,true);
  assert.equal(system.getWindAt(new Vector3(),10,[]).length(),0);
  system.setConditions({...config,hour:5.9,timeRate:900,windSpeed:20});
  system.update(1,11);
  assert.equal(system.night,false);
  assert.ok(system.getState().windX < -9);
});
test('Moving fronts have rainy and dry intervals even with the clock stopped', () => {
  const w = new WeatherSystem('dynamic',{weather:'dynamic',hour:12,timeRate:0,windFrom:120,windSpeed:17});
  const samples = Array.from({length:5000},(_,i)=>w.update(.1,i*.1,new Vector3()).rainIntensity);
  assert.ok(Math.max(...samples)>.5 && Math.min(...samples.slice(100))<.1);
});
test('NZMK paved and parallel grass strips use the same frame as the map', () => {
  function check(x,z){const p=runwayPosition(x,z);return strip(p.x,p.z);}
  assert.ok(check(0,-419).sealed);
  assert.ok(!check(0,392).sealed && !check(7,0).sealed);
  assert.ok(check(-32,365).grass && !check(-32,368).grass);
});

test('Chase stays on the centreline through a roll and clears rising terrain', () => {
  const rig = new CameraRig(), camera = new PerspectiveCamera();
  const ctx = {speed:52, position:new Vector3(20,240,12), quaternion:new Quaternion()};
  for (let i=0;i<=180;i++){
    ctx.quaternion.setFromAxisAngle(new Vector3(0,0,1),i*Math.PI/90);
    rig.update(camera,1/60,ctx);
    assert.ok(Math.abs(ctx.position.clone().project(camera).x)<1e-5);
    assert.ok(Math.abs(camera.quaternion.z)<1e-6);
  }
  rig.update(camera,1/60,{...ctx,terrain:{height:()=>251}});
  assert.ok(camera.position.y>=253.5);
});

import {FrameBudget} from '../src/graphics/FrameBudget.ts';
test('Adaptive rendering limits initial GPU allocations and sheds passes on sustained overload',()=>{
  const b=new FrameBudget(1.5,3840*2160);
  assert.ok(b.ratio*b.ratio*3840*2160<=2304001);
  for(let i=0;i<400;i++)b.sample(1/20);
  assert.equal(b.allowShadows,false);
  assert.equal(b.allowBloom,false);
  assert.equal(b.allowEffects,false);
  assert.equal(b.ratio,.5);
  for(let i=0;i<6000;i++)b.sample(1/60);
  assert.ok(b.allowEffects && b.allowShadows && b.allowBloom);
  assert.ok(b.ratio>.75);
  b.configure(false);
  assert.equal(b.ratio,1.5);
});

test('Adaptive detail ignores pauses, lowers under load and recovers slowly', () => {
  const budget = new FrameBudget(1.5);
  const frames = (n, fps) => { for(let i=0;i<n;i++) budget.sample(1/fps); };
  frames(30,1);
  frames(120,60);
  assert.equal(budget.ratio,1.5);
  frames(480,30);
  assert.equal(budget.ratio,0.75);
  frames(120,60);
  assert.equal(budget.ratio,0.75);
  frames(900,60);
  assert.ok(budget.ratio>0.75 && budget.ratio<1.5);
  budget.configure(false);
  frames(240,20);
  assert.equal(budget.ratio,1.5);
});

import {SceneryContacts} from '../src/world/SceneryContacts.ts';
test('A wingtip can hit a mast between frames even when the nose misses', () => {
  const scene=new SceneryContacts(), q=new Quaternion();
  scene.add('mast',new Vector3(65,5,0),.17,10,.17);
  scene.begin(new Vector3(59.5,5,4),q);
  assert.equal(scene.check(new Vector3(59.5,5,-4),q,'cessna'),'mast');
  scene.begin(new Vector3(58,5,4),q);
  assert.equal(scene.check(new Vector3(58,5,-4),q,'cessna'),'');
  scene.begin(new Vector3(59.5,13,4),q);
  assert.equal(scene.check(new Vector3(59.5,13,-4),q,'cessna'),'');
});
test('Airport buildings leave open space between rotated roofs', () => {
  const scene=new SceneryContacts(),q=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),-.73);
  for(const z of [-21,21]) scene.add('roof',new Vector3(0,3,z).applyQuaternion(q),34,7,32,-.73);
  const p=new Vector3(0,3,0);
  scene.begin(p,q);
  assert.equal(scene.check(p,q,'cessna'),'');
  assert.equal(scene.check(new Vector3(0,3,3).applyQuaternion(q),q,'cessna'),'roof');
});

import { Escorts } from '../src/game/Escorts.ts';

test('Escorts hold loose formation through lead rolls and climb over scenery', () => {
  const lead = new Vector3(0, 34, 0), q = new Quaternion(), axis = new Vector3(0,0,1);
  const terrain = (x,z) => z < -120 && z > -300 ? 70 : 0;
  const group = new Escorts(2,lead,terrain);
  for (let i=0;i<960;i++) {
    lead.z -= 52 / 60;
    group.update(1/60,lead,q.setFromAxisAngle(axis,i/40),{enemies:[]});
    for (const ship of group.ships) {
      assert.ok(ship.position.y >= terrain(ship.position.x,ship.position.z) + 14);
      assert.ok(Math.abs(ship.quaternion.length()-1) < 1e-6);
    }
  }
  for (const ship of group.ships) {
    assert.ok(Math.abs(ship.position.z - lead.z - 42) < 5);
    assert.ok(Math.abs(Math.abs(ship.position.x) - 43) < 5);
  }
});

test('Escorts contribute game projectiles and stop when a target disappears', () => {
  const lead = new Vector3(0,80,0), q = new Quaternion();
  const group = new Escorts(2,lead);
  const enemies = [-43,43].map(x=>({position:new Vector3(x,78,-150),velocity:new Vector3(),hp:10}));
  const effects = [];
  const entities = { enemies, spawnPlayerProjectile(p,v){effects.push([p.clone(),v.clone()]);} };
  for (let i=0;i<60;i++) group.update(1/60,lead,q,entities);
  assert.equal(effects.length,2);
  assert.ok(effects.every(([p,v])=>Math.abs(v.length()-1)<1e-6 && p.y>0));
  for (const enemy of enemies) enemy.hp=0;
  for (let i=0;i<180;i++) group.update(1/60,lead,q,entities);
  assert.equal(effects.length,2);
});

import {FormationHold} from '../src/game/FormationHold.ts';
test('Wingmen wait for matching fresh snapshots, including after a lead pause',()=>{
  const hold=new FormationHold();
  assert.match(hold.message('free',0),/Waiting/);
  hold.snapshot('dogfight',100);
  assert.match(hold.message('free',120),/Dogfight/);
  assert.equal(hold.message('dogfight',120),'');
  hold.announce('dogfight',true);
  assert.match(hold.message('dogfight',160),/paused/);
  hold.announce('dogfight',false);
  assert.match(hold.message('dogfight',180),/Waiting/);
  hold.snapshot('dogfight',200);
  assert.equal(hold.message('dogfight',201),'');
  assert.match(hold.message('dogfight',4100),/Waiting/);
  hold.clear();
  assert.match(hold.message('free',4101),/Waiting/);
});

test('Joining a formation copies live storm, clock, sea state and air motion',()=>{
  const lead=new WeatherSystem('dynamic',{weather:'tropical_squall',hour:23,timeRate:60,windSpeed:24,windFrom:275});
  const wing=new WeatherSystem();
  const location=new Vector3(900,230,170);
  for(let i=0;i<480;i++)lead.update(1/60,i/60,location);
  const packet=JSON.parse(JSON.stringify(lead.formationSample(8)));
  assert.equal(wing.applyFormationSample(packet),8);
  assert.deepEqual(wing.getState(),lead.getState());
  assert.ok(wing.night && wing.sharedClock);
  assert.equal(wing.hour,lead.hour);
  assert.deepEqual(wing.getWindAt(location,8,[]),lead.getWindAt(location,8,[]));
  packet[5]=null;
  assert.equal(wing.applyFormationSample(packet),null);
  assert.deepEqual(wing.getState(),lead.getState());
  lead.setConditions({weather:'golden_clear',hour:12,timeRate:0,windSpeed:0,windFrom:0});
  wing.applyFormationSample(lead.formationSample(12));
  assert.equal(wing.getWindAt(location,12,[]).length(),0);
  assert.equal(wing.night,false);
});

import {joinPosition} from '../src/game/JoinPosition.ts';
test('Late join follows live lead track, clears terrain and avoids occupied slots',()=>{
  const lead={pos:new Vector3(900,18,300),vel:new Vector3(68,0,0),quat:new Quaternion(0,0,1,0)};
  const floor=(x,z)=>x>900&&z>375?190:0;
  const one=joinPosition(lead,0,floor,[]);
  assert.deepEqual(one.pos.toArray(),[790,240,363]);
  assert.deepEqual(one.velocity.toArray(),[68,0,0]);
  assert.equal(one.heading,-Math.PI/2);
  const two=joinPosition(lead,1,floor,[]);
  assert.equal(two.pos.z,237);
  assert.ok(two.pos.y>=75);
  const reuse=joinPosition(lead,0,floor,[one.pos]);
  assert.ok(one.pos.distanceTo(reuse.pos)>=45);
  const parked=joinPosition({...lead,vel:new Vector3()},0,floor,[]);
  assert.ok(parked.velocity.length()>=56);
});

test('Formation escorts take swept hits, disengage when critical and leave play once',()=>{
  const lead=new Vector3(0,110,0);
  const group=new Escorts(2,lead);
  const [a,b]=group.ships;
  const location=a.position.clone();
  const pass=new Vector3(0,0,-800);
  const end=location.clone().add(new Vector3(0,0,-20));
  const effects=[];
  const scene={
    enemies:[{hp:10,position:location.clone().add(new Vector3(0,0,-125)),velocity:new Vector3()}],
    spawnFireFlash:()=>effects.push('hit'),
    spawnExplosion:()=>effects.push('lost'),
    spawnPlayerProjectile:()=>effects.push('active'),
  };
  assert.equal(group.opponent(0,location),undefined);
  assert.equal(group.opponent(1,location),a);
  assert.equal(group.opponent(1,new Vector3(1000,0,0)),undefined);
  assert.equal(group.absorb(end.clone().add(new Vector3(10,0,0)),pass,.05,72,scene),false);
  assert.equal(group.absorb(end,pass,.05,72,scene),true);
  assert.equal(a.integrity,28);
  assert.equal(b.integrity,100);
  a.cooldown=0;
  group.update(1/60,lead,new Quaternion(),scene);
  assert.deepEqual(effects,['hit']);
  assert.equal(group.absorb(end,pass,.05,40,scene),true);
  assert.equal(group.absorb(end,pass,.05,40,scene),false);
  assert.equal(group.opponent(1,location),b);
  const last=a.position.clone();
  group.update(1/60,lead,new Quaternion(),scene);
  assert.deepEqual(a.position,last);
  assert.deepEqual(effects,['hit','lost']);
});

import {FriendlyContacts} from '../src/game/FriendlyContacts.ts';

function contactPass(){
  const contacts=new FriendlyContacts();
  const lead={position:new Vector3(),quaternion:new Quaternion()};
  return (x,y=0,roll=0)=>{
    const hits=[];
    contacts.record('lead',lead);
    contacts.record('wing',{position:new Vector3(x,y,0),quaternion:new Quaternion().setFromAxisAngle(new Vector3(0,0,1),roll)});
    contacts.resolve(id=>hits.push(id));
    return hits;
  };
}

import {Breakup} from '../src/game/Breakup.ts';
import {ArenaWrecks} from '../src/game/ArenaWrecks.ts';

test('Remote wrecks preserve fracture priority, cap active models and retire unique geometry only',()=>{
  const scene=new Scene(),wrecks=new ArenaWrecks(scene);
  const pose=[0,550,0,0,0,0,1,0,0,-72];
  wrecks.add(0,pose.slice(1),undefined);
  assert.equal(scene.children.length,0);
  wrecks.add(0,pose,[28,14,28]);
  const [root,panel]=scene.children;
  assert.ok(panel.position.z>6);
  const disposed=[];
  for(const asset of [root.children[0].geometry,panel.geometry,root.children[1].geometry,panel.material]){
    asset.addEventListener('dispose',()=>disposed.push(asset));
  }
  wrecks.add(1,pose,[42,14,0]);
  wrecks.add(2,pose,[0,42,0]);
  wrecks.add(3,pose,undefined);
  assert.equal(scene.children.length,6);
  assert.equal(root.parent,null);
  assert.equal(panel.parent,null);
  assert.deepEqual(scene.children.filter(c=>c.isMesh).map(c=>Math.sign(c.position.x)),[-1,1,1]);
  assert.equal(disposed.length,2);
  assert.ok(disposed.includes(root.children[0].geometry) && disposed.includes(panel.geometry));
  const world={getIslandCollisionHeight:()=>-1e6,getWaveHeight:()=>-1e6};
  const fx={spawnSoftSmoke(){},spawnFireFlash(){}};
  for(let frame=0;frame<98;frame++)wrecks.update(.05,world,fx,0,0);
  assert.equal(scene.children.length,0);
  assert.equal(disposed.length,2);
});

test('Remote aircraft impact once before respawn with bounded smoke across frame rates',()=>{
  const world={getIslandCollisionHeight:()=>-1,getWaveHeight:()=>0};
  for(const fps of [20,60]){
    const scene=new Scene(),wrecks=new ArenaWrecks(scene);
    let impacts=0,splashes=0,smoke=0;
    const fx={spawnSoftSmoke(){smoke++},spawnFireFlash(){},spawnExplosion(){impacts++},
      spawnWaterSplash(_,size){if(size===4)splashes++}};
    wrecks.add(1,[0,10000,0,0,0,0,1,0,0,-72],undefined);
    for(let frame=0;frame<4*fps;frame++)wrecks.update(1/fps,world,fx,0,0);
    assert.equal(impacts,1);
    assert.equal(splashes,1);
    assert.ok(smoke>0 && smoke<=33);
    for(let frame=0;frame<fps;frame++)wrecks.update(1/fps,world,fx,0,0);
    assert.equal(scene.children.length,0);
  }
});

test('Swept contacts identify the opposing outer wings and distinguish tail strikes',()=>{
  const contact=(x,y,z)=>{
    const contacts=new FriendlyContacts();
    contacts.record('lead',{position:new Vector3(),quaternion:new Quaternion()});
    contacts.record('wing',{position:new Vector3(x,y,z),quaternion:new Quaternion()});
    const limbs=[];
    contacts.resolve((id,part)=>limbs.push(part));
    return limbs;
  };
  assert.deepEqual(contact(25,0,0),[1,-1]);
  assert.deepEqual(contact(-25,0,0),[-1,1]);
  assert.deepEqual(contact(4,2,12),[2,0]);
  assert.deepEqual(contact(0,0,0),[0,0]);
});

test('Breakup detaches a panel, falls to water or terrain and ends after one impact at all frame rates',()=>{
  for(const height of [320,10000])for(const part of [-1,1,2]){
    const points=[];
    for(const fps of [20,60]){
      const scene=new Scene(),camera=new PerspectiveCamera();
      const replay=new Breakup([[0,part,0,height,0,0,0,0,1,0,0,-72]],scene,true);
      const land=part===2?80:-1;
      const world={getIslandCollisionHeight:()=>land,getWaveHeight:()=>0};
      let splashes=0,impacts=0;
      const fx={spawnSoftSmoke(){},spawnFireFlash(){},spawnExplosion(){},spawnWaterSplash(_,size){if(size===4)splashes++},updateEffects(){}};
      const {root,debris}=replay.focus.plane;
      const offset=debris.position.clone().sub(root.position);
      for(let frame=0;frame<fps*8;frame++){
        replay.update(1/fps,camera,world,fx,0,0,()=>impacts++);
        if(frame===fps/2)assert.ok(debris.position.clone().sub(root.position).distanceTo(offset)>1);
      }
      assert.ok(replay.done);
      assert.equal(root.visible,false);
      assert.equal(impacts,1);
      assert.equal(splashes,part===2?0:1);
      assert.equal(root.position.y,Math.max(0,land));
      points.push(root.position);
    }
    assert.ok(points[0].distanceTo(points[1])<.001);
  }
});

test('Detached panels cross wave crests or strike terrain once, even after hull impact',()=>{
  for(const ground of [-4,5]){
    const replay=new Breakup([[0,1,0,8,0,0,0,0,1,0,-22,-30]],new Scene(),true);
    const f=replay.focus, piece=f.plane.debris;
    const camera=new PerspectiveCamera(),contacts=[];
    const world={getIslandCollisionHeight:()=>ground,getWaveHeight:()=>3};
    const fx={spawnSoftSmoke(p,color){if(color===0xb69b78)contacts.push(['dust',p.y,f.impacted]);},
      spawnFireFlash(){},spawnExplosion(){},updateEffects(){},
      spawnWaterSplash(p,size){if(size<4)contacts.push(['spray',p.y,f.impacted]);}};
    for(let i=0;i<140;i++)replay.update(1/60,camera,world,fx,0,1,()=>{});
    assert.equal(piece.visible,false);
    assert.deepEqual(contacts,[[ground>3?'dust':'spray',Math.max(ground,3),true]]);
  }
});

test('Wingtip contact applies once to both aircraft until separated',()=>{
  const pass=contactPass();
  assert.deepEqual(pass(28),[]);
  assert.deepEqual(pass(27),['lead','wing']);
  assert.deepEqual(pass(26),[]);
  pass(30);
  pass(30);
  assert.equal(pass(27).length,2);
});

test('Swept wings catch a crossing between frames but ignore relay jumps',()=>{
  const pass=contactPass();
  assert.deepEqual(pass(22,4),[]);
  assert.equal(pass(22,-4).length,2);
  assert.deepEqual(pass(-22,4),[]);
  assert.deepEqual(contactPass()(22,0,Math.PI/2),[]);
});

test('Fighters can engage a live human wingman and only the first aircraft receives the hit',()=>{
  const origin=new Vector3(0,100,0);
  const group=new Escorts(1,origin);
  const escort=group.ships[0];
  escort.position.copy(origin);
  const human=origin.clone().add(new Vector3(0,0,18));
  const hits=[];
  group.onWingHit=(id,damage)=>hits.push([id,damage]);
  group.trackWing('gone',human,new Vector3(),0);
  group.trackWing('two',human,new Vector3(0,0,-70),.6);
  assert.equal(group.opponent(0,human),undefined);
  assert.equal(group.opponent(1,human).pilotId,'two');
  assert.equal(group.opponent(1,human).velocity.z,-70);
  assert.equal(group.absorb(origin,new Vector3(0,0,-500),.05,6,{spawnFireFlash(){}}),true);
  assert.deepEqual(hits,[['two',6]]);
  assert.equal(escort.integrity,100);
  group.update(0,origin,new Quaternion(),{});
  assert.equal(group.opponent(1,human),escort);
});

test('A human wing remains a target with AI escorts switched off',()=>{
  const origin=new Vector3();
  const group=new Escorts(0,origin);
  group.trackWing('two',origin,origin,1);
  assert.equal(group.opponent(1,origin).pilotId,'two');
  group.update(.02,origin,new Quaternion(),{});
  assert.equal(group.opponent(1,origin),undefined);
});

import {readShot,wingShotAllowed,WingCadence} from '../src/game/SharedShots.ts';

test('Formation shot checks isolate flights and reject invalid tracer data',()=>{
  const packet=[5,170,-2,0,0,-1,250,1];
  assert.equal(readShot(packet,3,2),undefined);
  assert.equal(readShot(packet,undefined,undefined),undefined);
  for(const invalid of [null,[],[...packet,0],packet.with(2,NaN),packet.with(4,1),packet.with(6,900),packet.with(7,3)])
    assert.equal(readShot(invalid,3,3),undefined);
  const shot=readShot(packet,3,3);
  const pilot=new Vector3(0,170,0);
  assert.ok(wingShotAllowed(shot,pilot));
  assert.ok(!wingShotAllowed(shot,new Vector3()));
  assert.ok(!wingShotAllowed({...shot,kind:0},pilot));
  assert.ok(!wingShotAllowed({...shot,speed:280},pilot));
});

import {DuelSeries,Duel,crossedHull,hitSection,SurfaceDamage} from '../src/game/Duel.ts';
test('First to three draws, ready gate, round deduplication, replication and match point',()=>{
  const m=new DuelSeries(), copy=new DuelSeries();
  m.finish(100,true,true);
  assert.equal(m.advance(5099,true),false);
  assert.equal(m.advance(5100,false),false);
  assert.equal(m.advance(5150,true),true);
  assert.deepEqual(m.wire(),[0,0,2,0,0,0]);
  for(const now of [6000,12000,18000,24000]){
    m.finish(now,now!==12000,false);
    m.finish(now+50,false,false);
    copy.sync(m.wire());
    assert.deepEqual(copy.wire(),m.wire());
    assert.equal(m.advance(now+5000,true),now!==24000);
  }
  assert.equal(m.complete,true);
  assert.deepEqual(m.wire(),[3,1,5,0,0,0]);
});

test('Series counts lethal player shots separately from AI, crashes and round wins',()=>{
  const duel=new Duel(),series=new DuelSeries();
  duel.queueShot('rival',96);
  duel.queueShot('rival',14,true);
  duel.queueShot('lead',110);
  duel.queueShot('lead',14,true);
  duel.resolveShots();
  series.finish(0,false,duel.draw,duel.kills);
  series.finish(0,false,duel.draw,duel.kills);
  assert.deepEqual(series.wire(),[0,0,1,5,1,0]);
  const copy=new DuelSeries();
  copy.sync(series.wire());
  assert.equal(copy.leadKills,1);
  assert.equal(copy.rivalKills,0);
});

test('Swept duel shots track the first physical surface in a moving, banked target frame',()=>{
  const q=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),Math.PI/2);
  const centre=new Vector3(120,76,20),motion=new Vector3(15,0,40);
  const section=(x,y,z=12,v=500)=>hitSection(
    new Vector3(x,y,z).applyQuaternion(q).add(centre),new Vector3(0,0,v).add(motion),.05,centre,motion,q);
  assert.equal(section(-12,3),'left');
  assert.equal(section(12,3),'right');
  assert.equal(section(0,2,-12,-500),'tail');
  assert.equal(section(0,0),'hull');
  assert.equal(section(14,3),undefined);
  assert.equal(section(9,0),undefined);
  assert.equal(section(12,3,-6),undefined);
});

test('Duel wing damage biases roll, tail hits reduce pitch and rudder, and controls reset each round',()=>{
  const match=new Duel();
  const stick={roll:0,pitch:1,yaw:-1};
  const d=match.surfaces.rival;
  assert.equal(d.controls(stick),stick);
  match.queueShot('rival',14,true,'left');
  match.resolveShots();
  assert.equal(d.fracture,-1);
  assert.ok(d.controls(stick).roll<0);
  match.queueShot('rival',28,true,'tail');
  match.resolveShots();
  const guest=new SurfaceDamage();
  guest.sync(d.wire());
  guest.sync([0,0,0]);
  guest.sync([100,0,NaN]);
  assert.deepEqual(guest.wire(),[14,0,28]);
  assert.equal(guest.fracture,2);
  assert.equal(guest.warning,'L WING + TAIL DAMAGED');
  assert.ok(guest.controls(stick).pitch<1 && guest.controls(stick).yaw>-1);
  assert.equal(new Duel().surfaces.rival.warning,'');
  assert.equal(match.surfaces.lead.warning,'');
  assert.equal(stick.roll,0);
});

test('Mixed surface damage warns about both wings and replicates a consistent breakup section',()=>{
  const pilot=new SurfaceDamage(),observer=new SurfaceDamage();
  pilot.strike('right',28);
  pilot.strike('left',14);
  assert.equal(pilot.warning,'WINGS DAMAGED');
  assert.equal(pilot.fracture,1);
  pilot.strike('left',14);
  assert.equal(pilot.fracture,-1);
  assert.equal(pilot.controls({roll:0,pitch:0,yaw:0}).roll,0);
  pilot.strike('tail',28);
  observer.sync(pilot.wire());
  assert.equal(observer.warning,'WINGS + TAIL DAMAGED');
  assert.equal(observer.fracture,2);
  assert.equal(observer.fracture,pilot.fracture);
});

test('Duel shots sweep the current step without extending the ray',()=>{
  const end=new Vector3(0,0,-10),velocity=new Vector3(0,0,-400);
  assert.ok(crossedHull(end,velocity,.05,new Vector3()));
  assert.ok(!crossedHull(end,velocity,.05,new Vector3(10,0,0)));
  assert.ok(!crossedHull(end,velocity,.05,new Vector3(0,0,20)));
  assert.ok(!crossedHull(end,velocity,.05,new Vector3(0,0,-20)));
});
test('Duel referee awards a single loss and ignores further damage',()=>{
  const match=new Duel();
  assert.equal(match.hit('lead',NaN),false);
  for(let i=0;i<7;i++)assert.ok(match.hit('rival',14));
  assert.equal(match.rival,2);
  assert.ok(match.hit('lead',100));
  assert.equal(match.lead,0);
  assert.ok(match.over);
  assert.equal(match.hit('rival',14),false);
  assert.equal(match.rival,2);
});

test('Duel collisions resolve both aircraft together and freeze the result',()=>{
  const match=new Duel();
  match.hit('lead',85);
  match.hit('rival',80);
  match.collide();
  assert.equal(match.draw,true);
  assert.equal(match.over,true);
  assert.equal(match.hit('lead',10),false);
  const unequal=new Duel();
  unequal.hit('lead',90);
  unequal.collide();
  unequal.collide();
  assert.equal(unequal.draw,false);
  assert.equal(unequal.lead,0);
  assert.equal(unequal.rival,80);
});

test('A duel forfeit never invents damage or accepts late shots',()=>{
  const match=new Duel();
  match.interruption='forfeit';
  match.collide();
  assert.equal(match.hit('rival',14),false);
  assert.equal(match.draw,false);
  assert.equal(match.rival,100);
  assert.equal(match.lead,100);
});

import {FlightScores,escortsId} from '../src/game/FlightScores.ts';

test('Formation scoring credits the finishing aircraft and each contributor once',()=>{
  const scores=new FlightScores();
  scores.register('lead','Kea');
  scores.register('wing','Tui');
  scores.register(escortsId,'AI escorts');
  scores.hit('enemy1','lead',false);
  scores.hit('enemy1','lead',false);
  scores.hit('enemy1',escortsId,false);
  scores.hit('enemy1','wing',true);
  scores.hit('enemy1','lead',true);
  scores.register('wing','Tui');
  assert.deepEqual(scores.rows.map(r=>[r.name,r.kills,r.assists]),[['Tui',1,0],['Kea',0,1],['AI escorts',0,1]]);
  scores.hit('enemy2','lead',true);
  assert.equal(scores.rows[0].name,'Kea');
});

test('Late wingman gets authoritative standings and rematch clears them',()=>{
  const guest=new FlightScores();
  const rows=[{id:'a',name:'Tui',kills:2,assists:1}];
  guest.sync([...rows,null,{id:3},{...rows[0],kills:-2}]);
  assert.deepEqual(guest.rows,rows);
  guest.sync([]);
  assert.deepEqual(guest.rows,[]);
});

import {WingRecovery} from '../src/game/WingRecovery.ts';

test('Co-op recovery waits for six lead flight seconds and resets on each loss',()=>{
  const recovery=new WingRecovery();
  assert.equal(recovery.update(14,'playing'),'waiting');
  assert.equal(recovery.update(14,'playing'),'waiting');
  assert.equal(recovery.seconds,6);
  assert.equal(recovery.update(19.9,'playing'),'waiting');
  assert.equal(recovery.seconds,1);
  assert.equal(recovery.update(20,'playing'),'rejoin');
  assert.equal(recovery.seconds,undefined);
  assert.equal(recovery.update(21,'playing'),'waiting');
  assert.equal(recovery.seconds,6);
});

test('The team result takes priority even on the exact rejoin tick',()=>{
  for(const result of ['victory','defeat']){
    const recovery=new WingRecovery();
    recovery.update(4,'playing');
    assert.equal(recovery.update(10,result),result);
    assert.equal(recovery.seconds,undefined);
  }
});

import {pacificMaps,readPacificMap} from '../src/world/PacificMaps.ts';

test('Pacific maps share the eight-island shader budget and keep all starts clear',()=>{
  assert.equal(readPacificMap('__proto__'),'lagoon');
  assert.equal(readPacificMap(undefined),'lagoon');
  for(const [id,map] of Object.entries(pacificMaps)){
    assert.equal(readPacificMap(id),id);
    assert.equal(map.islands.length,8);
    const starts=[[0,130],[0,260],[28,-245],[30,-430]];
    for(let i=0;i<6;i++)starts.push([(i-1)*95,-235-i*75]);
    for(const {x,z,r} of map.islands){
      for(const [sx,sz] of starts){
        assert.ok(Math.hypot(x-sx,z-sz)>r*1.18+20, id+' spawn '+sx+','+sz);
      }
    }
  }
});

test('Delayed shot pairs survive jitter without duplicate or sustained excess fire',()=>{
  const clock=new WingCadence();
  assert.ok(clock.accept(300,10));
  assert.ok(clock.accept(301,110));
  assert.ok(!clock.accept(302,210));
  assert.ok(!clock.accept(450,110));
  assert.ok(!clock.accept(450,NaN));
  assert.ok(clock.accept(500,210));
  assert.ok(clock.accept(501,310));
  const old=new WingCadence();
  assert.ok(old.accept(0));
  assert.ok(!old.accept(30));
  assert.ok(old.accept(100));
});

test('Duel exchanges on one step produce a draw in either tracer order',()=>{
  for(const first of ['lead','rival']){
    const match=new Duel();
    match.hit('lead',90);
    match.hit('rival',90);
    match.queueShot(first,14,true);
    match.queueShot(first==='lead'?'rival':'lead',14,true);
    match.resolveShots();
    assert.ok(match.draw);
    assert.deepEqual(match.hits,{lead:1,rival:1});
    assert.ok(!match.queueShot(first,14,true));
  }
});

test('AI damage does not count as confirmed pilot hits',()=>{
  const match=new Duel();
  match.queueShot('lead',7);
  match.queueShot('rival',14,true);
  match.resolveShots();
  match.resolveShots();
  assert.deepEqual([match.lead,match.rival],[93,86]);
  assert.deepEqual(match.hits,{lead:1,rival:0});
});

test('Relative sweeps detect crossing aircraft and reject parallel misses',()=>{
  const end=new Vector3(0,0,-10),velocity=new Vector3(0,0,-250);
  const centre=new Vector3(11,0,0);
  assert.ok(!crossedHull(end,velocity,.05,centre));
  assert.ok(crossedHull(end,velocity,.05,centre,new Vector3(100,0,0)));
  assert.ok(!crossedHull(end,velocity,.05,centre,velocity));
});
