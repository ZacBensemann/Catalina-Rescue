import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,Group,Mesh,MeshStandardMaterial,Scene} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {attachArt} from '../src/graphics/BlenderArt.ts';

// Use a different asset key per test so the production cache stays intact.
function browser(t,load){
  const previous=Object.getOwnPropertyDescriptor(globalThis,'window');
  globalThis.window={};
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'window',previous);
    else delete globalThis.window;
  });
  return t.mock.method(GLTFLoader.prototype,'loadAsync',load);
}

function painted(){
  const geometry=new BoxGeometry();
  const colour=geometry.attributes.normal.clone();
  colour.array.fill(.8);
  geometry.setAttribute('color',colour);
  const mesh=new Mesh(geometry,new MeshStandardMaterial({vertexColors:true}));
  mesh.name='Painted';
  return {scene:new Group().add(mesh)};
}

test('a restart during a shared download skips the detached aircraft',async t=>{
  const pending=Promise.withResolvers();
  const load=browser(t,()=>pending.promise);
  const oldFlight=new Group(),oldPlane=new Group(),newPlane=new Group();
  const scene=new Scene().add(oldFlight.add(oldPlane));
  scene.userData.artReady=t.mock.fn();
  const stalePlacement=t.mock.fn();
  const oldRequest=attachArt(oldPlane,'corsair',stalePlacement);
  oldFlight.removeFromParent();
  scene.add(newPlane);
  const newRequest=attachArt(newPlane,'corsair');
  assert.equal(load.mock.callCount(),1);
  pending.resolve(painted());
  await Promise.all([oldRequest,newRequest]);
  assert.equal(oldPlane.children.length,0);
  assert.equal(stalePlacement.mock.callCount(),0);
  assert.ok(newPlane.getObjectByName('Painted').receiveShadow);
  assert.equal(scene.userData.artReady.mock.callCount(),1);
});

test('a failed load leaves the base model intact and the next flight retries',async t=>{
  const load=browser(t,async()=>painted());
  load.mock.mockImplementationOnce(async()=>{throw Error('interrupted');});
  const warn=t.mock.method(console,'warn',()=>{});
  const base=new Group(),plane=new Group().add(base);
  const scene=new Scene().add(plane);
  scene.userData.artReady=t.mock.fn();
  await attachArt(plane,'catalina');
  assert.deepEqual(plane.children,[base]);
  assert.equal(warn.mock.callCount(),1);
  assert.equal(scene.userData.artReady.mock.callCount(),0);
  await attachArt(plane,'catalina');
  assert.equal(load.mock.callCount(),2);
  assert.ok(plane.getObjectByName('Painted'));
  assert.equal(scene.userData.artReady.mock.callCount(),1);
});

test('disposing one owner preserves the other owner and the cached template',async t=>{
  const template=painted();
  const load=browser(t,async()=>template);
  const scene=new Scene();
  async function spawn(){
    const parent=new Group();
    scene.add(parent);
    await attachArt(parent,'damage');
    return parent.getObjectByName('Painted');
  }
  const first=await spawn(),second=await spawn();
  const original=template.scene.getObjectByName('Painted');
  for(const key of ['geometry','material']){
    const disposed=t.mock.fn();
    for(const mesh of [second,original])mesh[key].addEventListener('dispose',disposed);
    first[key].dispose();
    assert.equal(disposed.mock.callCount(),0);
    assert.notEqual(second[key],original[key]);
  }
  first.geometry.attributes.color.setX(0,.25);
  first.material.opacity=.25;
  const later=await spawn();
  for(const mesh of [second,original,later]){
    assert.equal(mesh.material.opacity,1);
    assert.notEqual(mesh.geometry.attributes.color.getX(0),.25);
  }
  assert.equal(load.mock.callCount(),1);
});
