import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Box3,BoxGeometry,Group,Mesh,MeshStandardMaterial,Scene,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {attachArt} from '../src/graphics/BlenderArt.ts';
import {JumpBody} from '../src/graphics/JumpBody.ts';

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

test('a jumper keeps the steering pose when the GLB arrives and plants both boots on landing',async t=>{
  const path=new URL('../src/graphics/art/jumper.glb',import.meta.url);
  const bytes=await readFile(path);
  const asset=await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
  const pending=Promise.withResolvers();
  const load=browser(t,()=>pending.promise);
  const body=new JumpBody(),scene=new Scene().add(body.root);
  const node=name=>body.root.getObjectByName(name);
  const position=name=>node(name).getWorldPosition(new Vector3());
  const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' differs from '+b);
  function joints(){
    for(const side of ['L','R']){
      close(position('Arm'+side).distanceTo(position('Glove'+side)),.303);
      close(position('Thigh'+side).distanceTo(position('Shin'+side)),.43);
      close(position('Shin'+side).distanceTo(position('Boot'+side)),.44);
      const grip=side==='L'?body.gripLeft:body.gripRight;
      const palm=node('Glove'+side).localToWorld(new Vector3(0,-.353,0));
      close(palm.distanceTo(grip),0);
    }
  }
  assert.equal(load.mock.calls[0].arguments[0],path.href);
  const fallback=node('Rig'),released=t.mock.fn();
  fallback.geometry.addEventListener('dispose',released);
  body.update(.45,-.7,0,3,false);
  joints();
  body.root.updateMatrixWorld(true);
  const pose=asset.scene.children.map(o=>[o.name,node(o.name).matrixWorld.clone()]);
  pending.resolve(asset);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(released.mock.callCount(),1);
  assert.ok(node('Blender jumper') && node('Rig')!==fallback);
  body.root.updateMatrixWorld(true);
  for(const [key,before] of pose)assert.ok(before.equals(node(key).matrixWorld),key+' shifted on load');
  body.update(0,0,0,4,false);
  assert.ok(position('Helmet').z<-.5 && position('BootL').z>.6);
  for(const open of [0,.25,.5,.75,1]){
    body.update(open,0,0,4+open,false);
    joints();
  }
  for(const bank of [-1,1]){
    body.update(1,bank,0,6,false);
    assert.ok(bank*(body.gripLeft.y-body.gripRight.y)>.3);
    joints();
  }
  body.update(1,0,1,7,false);
  assert.ok(position('BootL').z<-.7 && position('BootR').z<-.7);
  for(let i=0;i<=72;i++){
    body.update(1,0,1,8+i/60,true);
    body.root.updateMatrixWorld(true);
    for(const side of ['L','R']){
      const boot=node('Boot'+side);
      close(new Box3().setFromObject(boot,true).min.y,0);
    }
  }
  body.dispose();
  assert.equal(scene.children.length,0);
  assert.equal(body.root.children.length,0);
});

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
