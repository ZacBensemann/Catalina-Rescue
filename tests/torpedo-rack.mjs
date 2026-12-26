import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from 'three';
import {TorpedoRack,torpedoWarning,torpedoArm,torpedoRadius,torpedoRange} from '../src/game/TorpedoRack.ts';

const origin=new Vector3(0,19.62,0),velocity=new Vector3(0,0,-50);
function rig(run=200,authority=true){
  const scene=new Scene(),rack=new TorpedoRack(scene);
  const world={getWaveHeight:()=>0,getIslandCollisionHeight:()=>-10};
  const boat={kind:'gunboat',position:new Vector3(0,0,-100-run),hp:128};
  const splashes=[],explosions=[];
  const entities={enemies:[boat],
    spawnExplosion:p=>explosions.push(p.clone()),
    spawnWaterSplash:p=>splashes.push(p.clone())};
  let time=0,sounds=0;
  const step=dt=>rack.step(dt,world,entities,time+=dt,1,authority,()=>sounds++);
  return {scene,rack,world,boat,entities,splashes,explosions,step,sounds:()=>sounds};
}

test('The release envelope accepts boundary values and rejects bad or out-of-band drops before allocating a mesh',()=>{
  const {rack,scene}=rig();
  for(const [height,speed,vertical] of [[8,30,15],[85,110,-15]]){
    assert.equal(torpedoWarning(new Vector3(0,height,0),new Vector3(speed,vertical,0)),'');
  }
  for(const [height,speed,vertical] of [[7,60,0],[86,60,0],[30,29,0],[30,111,0],[30,80,-16],[30,80,16],[30,NaN,0]]){
    const p=new Vector3(0,height,0),v=new Vector3(speed,vertical,0);
    assert.equal(rack.release(p,v),false);
    assert.ok(rack.feedback);
    assert.equal(rack.feedback,torpedoWarning(p,v));
  }
  assert.equal(scene.children.length,0);
});

test('Ballistic motion enters at the swell, carries excess time into the run and does not track a moving target',()=>{
  const {rack,scene,step,boat,splashes,world}=rig();
  const p=origin.clone(),v=velocity.clone();
  p.y+=1.2;
  world.getWaveHeight=()=>1.2;
  assert.ok(rack.release(p,v));
  p.x=v.x=999;
  step(1);
  const body=scene.children[0];
  assert.ok(body.position.distanceTo(new Vector3(0,15.915,-50))<1e-6);
  assert.equal(splashes.length,0);
  step(1.5);
  assert.ok(splashes[0].distanceTo(new Vector3(0,1.2,-100))<1e-6);
  boat.position.x=100;
  step(5);
  assert.ok(body.position.distanceTo(new Vector3(0,1.2,-320))<1e-6);
  assert.equal(boat.hp,128);
  assert.equal(splashes.length,1);
  rack.dispose();
  assert.equal(scene.children.length,0);
});

for(const hz of [20,60,120])test('Contact before arming is a dud and after arming damages one ship at '+hz+' Hz',()=>{
  for(const armed of [false,true]){
    const {rack,step,boat,entities,explosions,sounds}=rig(torpedoArm+torpedoRadius+(armed?.1:-.1));
    const fighter={...boat,kind:'fighter'},other={...boat};
    entities.enemies.unshift(fighter);
    entities.enemies.push(other);
    rack.release(origin,velocity);
    for(let i=0;i<4*hz;i++)step(1/hz);
    assert.equal(boat.hp,armed?-52:128);
    assert.equal(fighter.hp,128);
    assert.equal(other.hp,128);
    assert.equal(sounds(),Number(armed));
    assert.equal(explosions.length,armed?2:0);
    assert.match(rack.feedback,armed?/HIT/:/UNARMED/);
  }
});

test('Wingmen see and hear the impact without applying a second hit',()=>{
  const {rack,step,boat,explosions,sounds}=rig(200,false);
  rack.release(origin,velocity);
  step(8);
  assert.equal(boat.hp,128);
  assert.equal(explosions.length,1);
  assert.equal(sounds(),1);
  step(3);
  assert.equal(rack.feedback,'');
});

test('Islands intercept both the falling body and its wake without damaging a target behind them',()=>{
  for(const distance of [60,181]){
    const {rack,step,boat,world,sounds}=rig();
    world.getIslandCollisionHeight=(_,z)=>Math.abs(z+distance)<2?30:-10;
    rack.release(origin,velocity);
    step(9);
    assert.match(rack.feedback,/SHORE/);
    assert.equal(sounds(),0);
    assert.equal(boat.hp,128);
  }
});

test('A spent run cannot strike beyond range, and a later launch reuses the hidden trail',()=>{
  const {rack,step,scene,boat}=rig(torpedoRange+torpedoRadius+.1);
  rack.release(origin,velocity);
  step(32);
  assert.equal(boat.hp,128);
  assert.match(rack.feedback,/RUN ENDED/);
  const root=scene.children[0];
  assert.equal(root.visible,false);
  rack.release(origin,velocity);
  step(.1);
  assert.equal(scene.children.length,1);
  assert.equal(root.visible,true);
  rack.release(origin,velocity);
  assert.equal(scene.children.length,2);
  rack.dispose();
  assert.equal(scene.children.length,0);
});
