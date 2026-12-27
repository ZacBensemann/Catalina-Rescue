import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry} from 'three';
import {itinerary} from '../src/game/NatureRoutes.ts';
import {NatureScene} from '../src/graphics/NatureScene.ts';
import {archWater} from '../src/graphics/ArchWater.ts';

test('wash follows only the submerged edge and rotates into the gate frame',()=>{
  const box=new BoxGeometry(96,32,96).translate(150,0,0);
  const gate={x:70,z:-320,nx:1,nz:0};
  const mesh=archWater([gate],[box]);
  const {width,height,data}=mesh.material.map.image;
  const tile=width/4;
  const alpha=x=>data[4*((height/2)*width+tile/2+x/3)+3];
  assert.equal(alpha(0),0);
  assert.equal(alpha(150),0);
  assert.ok(alpha(102)>alpha(90)&&alpha(90)>0);
  assert.equal(alpha(198+36),0);
  const p=mesh.geometry.attributes.position;
  assert.equal(p.getX(0),gate.x-height*1.5);
  assert.equal(p.getZ(0),gate.z+tile*1.5);
  mesh.geometry.dispose();
  mesh.material.map.dispose();
  mesh.material.dispose();
  box.dispose();
});

test('Rift Valley batches all contact in one draw, leaves the lane open and releases the atlas',()=>{
  const {gates}=itinerary('canyon','rift',0,()=>0);
  const scene=new NatureScene('canyon',gates,0,0);
  const mesh=scene.group.getObjectByName('Canyon tidal wash');
  assert.equal(scene.obstacles.length,gates.length);
  assert.equal(mesh.geometry.index.count,6*gates.length);
  assert.equal(mesh.material.depthWrite,false);
  const map=mesh.material.map;
  const {width,data}=map.image;
  assert.ok(data.byteLength<3*1024*1024);
  for(let i=0;i<gates.length;i++){
    const counts=[0,0];
    const tx=i%4*272,tz=Math.floor(i/4)*160;
    for(let y=0;y<160;y++)for(let x=0;x<272;x++){
      const p=4*((tz+y)*width+tx+x);
      if(!data[p+3])continue;
      assert.ok(Math.abs(x-136)>=14);
      assert.ok(y>0&&y<159&&x>0&&x<271);
      if(data[p]>130)counts[Number(x>136)]++;
    }
    assert.ok(counts.every(n=>n>50),gates[i].name);
  }
  let disposed=0;
  for(const asset of [map,mesh.geometry,mesh.material])asset.addEventListener('dispose',()=>disposed++);
  scene.dispose();
  assert.equal(disposed,3);
});
