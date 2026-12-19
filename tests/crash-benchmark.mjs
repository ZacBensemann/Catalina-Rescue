// Run node tests/crash-benchmark.mjs on an idle machine. Measures CPU time
// for aircraft splitting and scene insertion, excluding GPU work and disposal.
import assert from 'node:assert/strict';
import {Euler,Group,Mesh,MeshBasicMaterial,Quaternion,Scene,SphereGeometry,Vector3} from 'three';
import {CrashFragments} from '../src/game/CrashFragments.ts';

const source=new Group(),scene=new Scene(),material=new MeshBasicMaterial();
const origin=new Vector3(20,500,-50),velocity=new Vector3(5,-40,-30);
const rotation=new Quaternion().setFromEuler(new Euler(.1,.3,.5));
const samples=[];
let triangles=0;

try{
  // Mix indexed and unindexed skins across all seven sections.
  for(let i=0;i<80;i++){
    const sphere=new SphereGeometry(1,24,14);
    const geometry=i%4===0?sphere.toNonIndexed():sphere;
    if(geometry!==sphere)sphere.dispose();
    triangles+=(geometry.index?.count??geometry.attributes.position.count)/3;
    const mesh=new Mesh(geometry,material);
    mesh.position.set((i%10-4.5)*3,i%3,Math.floor(i/10)*3-10);
    mesh.rotation.set(.1,.4,i);
    source.add(mesh);
  }
  source.visible=false;
  assert.equal(triangles,49920);
  for(let i=0;i<35;i++){
    const start=performance.now();
    const wreck=new CrashFragments(scene,source,origin,rotation,velocity);
    const elapsed=performance.now()-start;
    try{
      assert.equal(scene.children.length,7);
      if(i>=5)samples.push(elapsed);
    }finally{
      wreck.dispose();
    }
    assert.equal(scene.children.length,0);
  }
}finally{
  for(const mesh of source.children)mesh.geometry.dispose();
  source.clear();
  material.dispose();
  scene.clear();
}

samples.sort((a,b)=>a-b);
const ms=value=>Number(value.toFixed(2));
console.log({triangles,samples:samples.length,medianMs:ms((samples[14]+samples[15])/2),
  p95Ms:ms(samples[28]),maxMs:ms(samples[29])});
