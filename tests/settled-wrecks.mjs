import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from 'three';
import {SettledWrecks} from '../src/game/SettledWrecks.ts';

const record=[7,0,-1,1,20,550,-30,0,0,0,1,0,0,-65];
test('A downed fighter leaves single-engine wreckage, even on late join',()=>{
  const {sites,scene,frame}=simulation();
  for(const cut of [-1,1,2]){
    const row=[...record.with(0,cut+10).with(1,40).with(2,cut),1];
    sites.sync([row]);
    frame();
    assert.equal(scene.children.length,1);
    const [mesh]=scene.children;
    assert.equal(mesh.name,'Fighter salvage');
    mesh.geometry.computeBoundingBox();
    const span=mesh.geometry.boundingBox.getSize(new Vector3()).x;
    assert.ok(span>8 && span<14);
    sites.sync([row]);
    frame();
    assert.equal(scene.children[0],mesh);
  }
  sites.dispose();
  assert.equal(scene.children.length,0);
});
function simulation(){
  const scene=new Scene();
  const sites=new SettledWrecks(scene);
  const world={getIslandCollisionHeight:()=>-10,getWaveHeight:()=>.2};
  const eye=new Vector3(0,40,0);
  const fx={smoke:0,splashes:0,spawnSoftSmoke(){this.smoke++},spawnWaterSplash(){this.splashes++}};
  let time=0;
  const frame=()=>sites.update(1/60,world,fx,time+=1/60,1,eye);
  return {scene,sites,frame,fx,eye};
}

test('Flooded wrecks sink in place with splashes and release the mesh at eight seconds',()=>{
  const {sites,scene,frame,fx}=simulation();
  const flooded=record.with(3,2).with(5,2);
  sites.sync([flooded]);
  frame();
  const [mesh]=scene.children;
  assert.deepEqual([mesh.position.x,mesh.position.z],[20,-30]);
  assert.ok(Math.abs(mesh.position.y-.2)<.001);
  assert.equal(fx.splashes,0,'the aircraft loss already plays the initial splash');
  for(let i=0;i<72;i++)frame();
  assert.equal(fx.splashes,1);
  sites.sync([flooded.with(1,4)]);
  frame();
  assert.ok(Math.abs(mesh.position.y-(.2-7*.25))<.02);
  assert.equal(fx.splashes,2);
  sites.sync([flooded.with(1,8)]);
  frame();
  assert.equal(scene.children.length,0);
  assert.equal(sites.markers.length,1);
  assert.equal(fx.smoke,0);
  assert.equal(flooded[3],2);
  sites.dispose();
});

test('Flooded sites retain their age out of view and release their mesh once at eight seconds',()=>{
  const {sites,scene,frame,fx,eye}=simulation();
  const flooded=record.with(3,2).with(5,2);
  sites.sync([flooded]);
  frame();
  const [mesh]=scene.children;
  let disposals=0;
  mesh.geometry.addEventListener('dispose',()=>disposals++);
  mesh.material.addEventListener('dispose',()=>disposals++);
  eye.x=3000;
  for(let i=1;i<479;i++)frame();
  assert.equal(mesh.visible,false);
  assert.equal(disposals,0);
  sites.sync([flooded.with(1,5)]);
  frame();
  assert.equal(disposals,2);
  eye.x=0;
  sites.sync([flooded.with(1,NaN)]);
  frame();
  assert.equal(scene.children.length,0);
  assert.equal(fx.splashes,0);
  assert.equal(sites.markers.length,1);
  sites.dispose();
  assert.equal(disposals,2);
});

test('A mid-sink arrival waits for the next spray pulse without replaying the initial splash',()=>{
  const {sites,frame,fx}=simulation();
  sites.sync([record.with(3,2).with(5,2).with(1,4)]);
  frame();
  assert.equal(fx.splashes,0);
  for(let i=0;i<48;i++)frame();
  assert.equal(fx.splashes,1);
  sites.dispose();
});

test('Late arrivals see a submerged wreck marker without replaying the sinking',()=>{
  const {sites,scene,frame,fx}=simulation();
  const submerged=record.with(3,2).with(5,2).with(1,20);
  sites.sync([submerged]);
  frame();
  assert.equal(scene.children.length,0);
  assert.equal(fx.splashes+fx.smoke,0);
  assert.deepEqual(sites.markers.map(({x,z})=>[x,z]),[[20,-30]]);
  sites.sync([submerged.with(1,90)]);
  frame();
  assert.equal(sites.markers.length,0);
  sites.dispose();
});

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
