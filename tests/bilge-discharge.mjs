import test from 'node:test';
import assert from 'node:assert/strict';
import {Euler,Quaternion,Scene,Vector3} from 'three';
import {BilgeDischarge} from '../src/graphics/BilgeDischarge.ts';

test('Bilge outlets follow hull roll while spray lands at the local waterline',()=>{
  const scene=new Scene(),pump=new BilgeDischarge(scene);
  const jets=scene.children[0],u=jets.material.uniforms;
  const position=new Vector3(120,3.42,-87);
  const q=new Quaternion().setFromEuler(new Euler(.07,1.1,-.12));
  const normal=new Vector3(.083,1,-.14).normalize();
  assert.equal(jets.visible,false);
  pump.update(position,q,7,true,1.8,normal);
  assert.ok(jets.visible);
  assert.deepEqual(jets.position,position);
  assert.equal(u.clock.value,7);
  for(let i=0;i<2;i++){
    const local=u.outlet.value[i].clone().applyQuaternion(q.clone().invert());
    assert.ok(Math.abs(local.x-(i?1.45:-1.45))<1e-6);
    assert.ok(Math.abs(local.z-.65)<1e-6);
    const point=u.impact.value[i].clone();
    point.y+=position.y-1.8-.055;
    assert.ok(Math.abs(normal.dot(point))<1e-6);
  }
  pump.update(position,q,8,false);
  assert.equal(jets.visible,false);
  pump.dispose();
});

test('Both pumps share one fixed instance buffer through repeated starts and stops',()=>{
  const scene=new Scene(),pump=new BilgeDischarge(scene);
  const jets=scene.children[0],u=jets.material.uniforms,seeds=jets.geometry.attributes.seed;
  assert.equal(scene.children.length,1);
  assert.ok(jets.geometry.instanceCount<=150);
  assert.equal(jets.material.depthWrite,false);
  const start=u.outlet.value[0],end=u.impact.value[1];
  const position=new Vector3(0,1.77,0),rotation=new Quaternion();
  for(let i=0;i<600;i++){
    pump.update(position,rotation,i/60,i%3!==0);
    assert.equal(jets.visible,i%3!==0);
  }
  assert.ok(Math.abs(end.y+1.715)<1e-6);
  assert.equal(u.outlet.value[0],start);
  assert.equal(u.impact.value[1],end);
  assert.equal(jets.geometry.attributes.seed,seeds);
  assert.equal(seeds.version,0);
  let released=0;
  for(const asset of [jets.geometry,jets.material])asset.addEventListener('dispose',()=>released++);
  pump.dispose();
  assert.equal(scene.children.length,0);
  assert.equal(released,2);
});
