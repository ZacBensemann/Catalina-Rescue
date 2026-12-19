import test from 'node:test';
import assert from 'node:assert/strict';
import {AdditiveBlending,Group,Raycaster,ShaderLib,Vector3} from 'three';
import {PositionLights} from '../src/graphics/PositionLights.ts';

// Existing lens centres and the back of the tail cone, in aircraft space.
const locations={
  catalina:[13.48,3.36,-2.25,.26,9.85,.18],
  mitchell:[10.26,.5,.36,.5,8.06,.09],
  cessna:[5.455,1.38,.27,.23,5.25,.059],
  corsair:[6.205,.265,-.2,.30,5.8,.059],
  mustang:[5.605,.24,-.37,.20,5.38,.059],
  spitfire:[5.575,.24,-.32,.24,5.26,.059],
  zero:[5.955,.24,-.32,.245,5.22,.059]
};

test('All seven local airframes carry a single port, starboard and tail batch',()=>{
  for(const [model,[x,y,z,tailY,tailZ,radius]] of Object.entries(locations)){
    const parent=new Group(),lights=new PositionLights(parent,model);
    assert.equal(parent.children.length,1);
    const [batch]=parent.children;
    assert.ok(batch.isPoints && !batch.isMesh && !batch.castShadow);
    const {position,color}=batch.geometry.attributes;
    assert.equal(position.count,3);
    assert.equal(color.count,3);
    for(const [i,side] of [[0,-1],[1,1]]){
      const tip=new Vector3().fromBufferAttribute(position,i);
      const gap=tip.distanceTo(new Vector3(side*x,y,z))-radius;
      assert.ok(gap>=0 && gap<.03,model+' lamp should sit just outside its lens');
    }
    const tail=new Vector3().fromBufferAttribute(position,2);
    assert.equal(tail.x,0);
    assert.ok(Math.abs(tail.y-tailY)<.01 && tail.z>tailZ && tail.z-tailZ<.06);
    assert.ok(color.getX(0)>color.getY(0)*5 && color.getY(1)>color.getX(1)*5);
    assert.ok(color.getZ(2)>.5 && color.getX(2)>=color.getZ(2));
    assert.equal(batch.material.blending,AdditiveBlending);
    assert.ok(batch.material.depthTest && !batch.material.depthWrite && batch.material.transparent);
    lights.update(true,true,true);
    const ray=new Raycaster(tail.clone().add(new Vector3(0,0,5)),new Vector3(0,0,-1));
    assert.deepEqual(ray.intersectObject(parent),[]);
    lights.dispose();
    assert.equal(parent.children.length,0);
  }
});

test('Only an external running aircraft at night shows its own lights, reusing buffers',()=>{
  const parent=new Group(),other=new Group();
  const lights=new PositionLights(parent,'catalina'),second=new PositionLights(other,'corsair');
  const [batch]=parent.children,{material,geometry}=batch;
  assert.equal(batch.visible,false);
  for(let bits=7;bits>=0;bits--){
    lights.update(!!(bits&4),!!(bits&2),!!(bits&1));
    assert.equal(batch.visible,bits===7);
    assert.equal(other.children[0].visible,false);
    assert.equal(batch.material,material);
    assert.equal(batch.geometry,geometry);
  }
  // Verify that both edits still attach to the installed Three shader.
  const {vertexShader,fragmentShader}=ShaderLib.points;
  const shader={vertexShader,fragmentShader};
  material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/position\.x == 0\.0\) gl_PointSize \*=/);
  assert.match(shader.fragmentShader,/gl_PointCoord/);
  assert.match(shader.fragmentShader,/smoothstep/);
  lights.dispose();
  second.dispose();
});
