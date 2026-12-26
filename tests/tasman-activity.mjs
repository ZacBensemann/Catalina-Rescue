import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene,Matrix4,Vector3} from 'three';
import {loadTerrain,runwayPosition,strip,Tasman} from '../src/world/Tasman.ts';
import {lap,onLane,serviceLane} from '../src/world/TasmanActivity.ts';

test('Apron vehicle follows a closed lane clear of the runway and hangars',()=>{
  let last=onLane(serviceLane,-.1);
  for(let s=0;s<lap(serviceLane)*2;s+=.1){
    const a=onLane(serviceLane,s);
    assert.ok(a.x>=41.99 && a.x<=55.01 && a.z>=-86.01 && a.z<=170.01);
    assert.ok(Math.abs(Math.hypot(a.u,a.v)-1)<1e-8);
    assert.ok(Math.hypot(last.x-a.x,last.z-a.z)<=.101);
    assert.ok(last.u*a.u+last.v*a.v>.99);
    last=a;
  }
});

test('Motueka traffic stays on dry roads, yields on the apron, and reacts to a low pass',async t=>{
  const image=(w,h)=>({data:new Uint8ClampedArray(w*h*4)});
  const ctx=new Proxy({createImageData:image,getImageData:(x,y,w,h)=>image(w,h)},
    {get:(obj,k)=>obj[k]??(()=>ctx)});
  globalThis.document={baseURI:'https://example.invalid/',createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  t.mock.method(globalThis,'fetch',async()=>new Response(readFileSync(new URL('../public/tasman.bin',import.meta.url))));
  await loadTerrain();
  const scene=new Scene(),world=new Tasman(scene);
  const apron=scene.getObjectByName('NZMK ground services');
  const town=scene.getObjectByName('Motueka traffic');
  const roads=world.activity.routes;
  console.log('Motueka road loops',roads.length);
  assert.ok(roads.length>=2);
  for(const road of roads)for(let d=0;d<lap(road);d+=2){
    const {x,z}=onLane(road,d);
    assert.ok(world.height(x,z)>0);
    assert.ok(Math.abs(strip(x,z).cross)>=145);
  }
  const track=()=>{
    const m=new Matrix4();
    apron.children[0].getMatrixAt(0,m);
    return new Vector3().setFromMatrixPosition(m);
  };
  const truck=track();
  const pilot=runwayPosition(truck.x-9,-truck.z,12);
  for(let i=1;i<25;i++)world.update(false,0,0,i*.05,pilot);
  assert.ok(track().distanceTo(truck)<.01);
  assert.ok(world.activity.awareness.some(a=>a>.95));
  for(let i=25;i<50;i++)world.update(false,0,0,i*.05,new Vector3(0,500,0));
  assert.ok(track().distanceTo(truck)>4);
  assert.ok(world.activity.awareness.every(a=>a<.01));
  for(const group of [apron,town])for(const mesh of group.children){
    assert.ok(mesh.count>0 && mesh.count<=mesh.instanceMatrix.count);
    assert.ok(Number.isFinite(mesh.boundingSphere.radius));
  }
  world.update(true,0,0,3,new Vector3(5000,200,5500));
  assert.ok(!apron.visible && !town.visible);
});
