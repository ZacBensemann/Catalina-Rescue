import assert from 'node:assert/strict';
import test from 'node:test';
import {Scene,Vector3} from 'three';
import {TorpedoTrail} from '../src/graphics/TorpedoTrail.ts';

const shot={phase:'air',x:100,y:38,z:-142,vx:12,vy:-8,vz:16,run:0};

test('Torpedo pitches into its fall, levels at entry and leaves the wake behind its heading',()=>{
  const scene=new Scene(),visual=new TorpedoTrail(scene);
  const [body,wash]=visual.root.children;
  assert.equal(visual.root.visible,false);
  visual.update(shot,1);
  assert.equal(wash.visible,false);
  assert.deepEqual(visual.root.position.toArray(),[100,38,-142]);
  const forward=new Vector3(0,0,-1).applyQuaternion(body.quaternion).applyQuaternion(visual.root.quaternion);
  assert.ok(forward.distanceTo(new Vector3(12,-8,16).normalize())<1e-6);
  visual.update({...shot,phase:'water',y:1.2,run:17},2,.65);
  assert.equal(body.rotation.x,0);
  assert.ok(body.position.y<0);
  assert.ok(wash.visible);
  assert.equal(wash.material.uniforms.run.value,17);
  assert.equal(wash.material.uniforms.sea.value,.65);
  assert.equal(wash.material.uniforms.clock.value,2);
  const aft=new Vector3(0,0,1).applyQuaternion(visual.root.quaternion);
  assert.ok(aft.distanceTo(new Vector3(-12,0,-16).normalize())<1e-6);
  assert.ok(wash.material.forceSinglePass);
  assert.equal(wash.material.depthWrite,false);
  visual.dispose();
});

test('Two draws per surface run, pooled reuse, independent foam timing and disposal',()=>{
  const scene=new Scene(),a=new TorpedoTrail(scene),b=new TorpedoTrail(scene);
  const original=a.root.children.flatMap(mesh=>[mesh.geometry,mesh.material]);
  let releases=0;
  for(const resource of original)resource.addEventListener('dispose',()=>releases++);
  assert.equal(original.length,4);
  b.update({...shot,phase:'water',run:21},1);
  for(let i=0;i<400;i++)a.update({...shot,phase:'water',run:i},i/60);
  assert.equal(b.root.children[1].material.uniforms.run.value,21);
  assert.equal(a.root.children[1].material.uniforms.run.value,399);
  a.hide();
  assert.equal(a.root.visible,false);
  a.update(shot,8);
  assert.ok(a.root.visible);
  assert.equal(a.root.children[1].visible,false);
  a.root.children.flatMap(mesh=>[mesh.geometry,mesh.material]).forEach((resource,i)=>assert.equal(resource,original[i]));
  assert.equal(releases,0);
  a.dispose();
  assert.equal(releases,4);
  assert.equal(scene.children.length,1);
  b.dispose();
  assert.equal(scene.children.length,0);
});
