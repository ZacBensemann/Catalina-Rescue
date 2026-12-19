import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from 'three';
import {SettledWrecks} from '../src/game/SettledWrecks.ts';

const record=[7,0,-1,1,20,550,-30,0,0,0,1,0,0,-65];
function simulation(){
  const scene=new Scene();
  const sites=new SettledWrecks(scene);
  const world={getIslandCollisionHeight:()=>-10,getWaveHeight:()=>.2};
  const eye=new Vector3(0,40,0);
  const fx={spawnSoftSmoke(){}};
  let time=0;
  const frame=()=>sites.update(1/60,world,fx,time+=1/60,1,eye);
  return {scene,sites,frame};
}

test('A falling plane gets one marker after impact at the same location for a late joiner',()=>{
  const live=simulation(),late=simulation();
  live.sites.sync([record]);
  live.frame();
  assert.equal(live.sites.markers.length,0);
  for(let i=0;i<360;i++)live.frame();
  assert.equal(live.sites.markers.length,1);
  for(const age of [6,7]){
    late.sites.sync([record.with(1,age)]);
    late.frame();
    assert.equal(late.sites.markers.length,1);
    const [{x,z}]=late.sites.markers;
    assert.ok(Number.isFinite(x)&&Number.isFinite(z));
    assert.deepEqual([x,z],[live.sites.markers[0].x,live.sites.markers[0].z]);
  }
  live.sites.dispose();
  late.sites.dispose();
});

test('An empty snapshot clears expired sites and rematch disposal removes scene objects',()=>{
  const {sites,scene,frame}=simulation();
  const crash=record.with(3,0).with(5,1).with(1,2);
  sites.sync([crash]);
  frame();
  assert.equal(sites.markers.length,1);
  assert.ok(scene.children.length>0);
  sites.sync([]);
  frame();
  assert.equal(sites.markers.length,0);
  sites.sync([crash.with(0,8)]);
  frame();
  assert.equal(sites.markers.length,1);
  sites.dispose();
  assert.equal(scene.children.length,0);
});
