import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BoxGeometry} from 'three';
import {itinerary} from '../src/game/NatureRoutes.ts';
import {NatureScene} from '../src/graphics/NatureScene.ts';
import {archSurge} from '../src/graphics/ArchWater.ts';
import {archSpray} from '../src/graphics/ArchSpray.ts';

test('rotated arch spray launches out of all four wet faces and skips dry rock',()=>{
  const gate={x:70,z:-320,nx:1,nz:0};
  const box=new BoxGeometry(96,32,40).translate(150,0,0);
  const dry=box.clone().translate(0,25,0);
  const {points}=archSpray([gate,gate],[box,dry]);
  const {position,jet}=points.geometry.attributes;
  const sides=new Set();
  for(let i=0;i<position.count;i++){
    const x=position.getX(i)-gate.x,z=position.getZ(i)-gate.z+150;
    const dx=jet.getX(i),dz=jet.getY(i);
    assert.equal(position.getY(i),0);
    assert.ok(Math.abs(Math.max(Math.abs(x)/20,Math.abs(z)/48)-1)<.0001);
    assert.ok(Math.abs(dx*x+dz*z-(dx?20:48))<.0001);
    sides.add(dx+','+dz);
  }
  assert.equal(sides.size,4);
  points.material.dispose();
  points.geometry.dispose();
  box.dispose();
  dry.dispose();
});

test('Rift course keeps spray on both shores in one static batch driven by the foam clock',()=>{
  const {gates}=itinerary('canyon','rift',0,()=>0);
  const scene=new NatureScene('canyon',gates,0,0);
  const points=scene.group.getObjectByName('Canyon breaking spray');
  const {geometry,material}=points;
  assert.ok(points.isPoints && !material.depthWrite && material.transparent && material.fog);
  assert.ok(material.vertexShader.includes(archSurge));
  const {position,jet}=geometry.attributes;
  assert.equal(position.count,jet.count);
  assert.ok(position.count<13000);
  assert.ok(jet.array.every(Number.isFinite));
  for(const g of gates){
    const banks=[0,0];
    for(let i=0;i<position.count;i++){
      const dx=position.getX(i)-g.x,dz=position.getZ(i)-g.z;
      if(Math.abs(dx*g.nx+dz*g.nz)>190)continue;
      const x=dx*g.nz-dz*g.nx;
      if(Math.abs(x)>360)continue;
      assert.ok(Math.abs(x)>g.radius-5,g.name);
      banks[Number(x>0)]++;
    }
    assert.ok(banks.every(n=>g.maneuver?n===0:n>50),g.name);
  }
  scene.waves(2,0);
  assert.ok(!points.visible);
  scene.waves(16.25,1.8);
  assert.ok(points.visible);
  assert.equal(material.uniforms.time.value,16.25);
  assert.equal(material.uniforms.seaState.value,1.8);
  assert.equal(position.version,0);
  assert.equal(jet.version,0);
  let released=0;
  for(const obj of [geometry,material])obj.addEventListener('dispose',()=>released++);
  scene.dispose();
  assert.equal(released,2);
});
