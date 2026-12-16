import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3, Quaternion, PerspectiveCamera} from 'three';
import {CameraRig} from '../src/graphics/CameraRig.ts';
import {WeatherSystem} from '../src/physics/WeatherSystem.ts';
import {strip,runwayPosition} from '../src/world/Tasman.ts';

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
