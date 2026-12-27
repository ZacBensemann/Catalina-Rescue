import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,ShaderLib} from 'three';
import {itinerary} from '../src/game/NatureRoutes.ts';
import {NatureScene} from '../src/graphics/NatureScene.ts';
import {archSurge,archWater,archWaterline,updateArchWater} from '../src/graphics/ArchWater.ts';

test('wash follows only the submerged edge and rotates into the gate frame',()=>{
  const box=new BoxGeometry(96,32,96).translate(150,0,0);
  const gate={x:70,z:-320,nx:1,nz:0};
  let length=0;
  archWaterline(box,(x,z,u,v)=>{length+=Math.hypot(u-x,v-z);});
  assert.equal(length,4*96);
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

test('swell, whitewater and retreat share simulation time without rebuilding the atlas',()=>{
  const box=new BoxGeometry(9,12,10);
  const mesh=archWater([{x:0,z:0,nx:0,nz:1}],[box]);
  const shader={...ShaderLib.basic,uniforms:{}};
  mesh.material.onBeforeCompile(shader);
  assert.ok(shader.vertexShader.includes(archSurge));
  for(const source of [shader.vertexShader,shader.fragmentShader])assert.doesNotMatch(source,/\S[ \t]*#include/);
  assert.match(shader.vertexShader,/vPulse=vec2\(wave.y,surge\(p,t-.83\)\)/);
  assert.match(shader.vertexShader,/transformed.y=wave.x\*uSurf.y/);
  assert.match(shader.fragmentShader,/band\*retreat/);
  const surf=shader.uniforms.uSurf.value;
  const map=mesh.material.map,version=map.version;
  updateArchWater(mesh,54.5,1.58);
  assert.deepEqual(surf.toArray(),[54.5,1.58]);
  updateArchWater(mesh,19,.88);
  assert.deepEqual(surf.toArray(),[19,.88]);
  assert.equal(map,mesh.material.map);
  assert.equal(map.version,version);
  mesh.geometry.dispose();
  map.dispose();
  mesh.material.dispose();
  box.dispose();
});

test('nearby whitewater follows both bent chop components before wave set modulation',()=>{
  assert.ok(archSurge.includes('smoothstep(100.,310.,length(delta))'));
  assert.ok(archSurge.includes('smoothstep(85.,180.,cameraPosition.y)'));
  assert.ok(archSurge.includes('dot(p,vec2(.109,.237))-t*1.60+1.45*s4'));
  assert.ok(archSurge.includes('dot(p,vec2(.308,-.142))+t*1.82+1.27*c5'));
  assert.ok(archSurge.includes('weight*(.25*sin(p7)+.15*cos(p8))'));
  assert.ok(archSurge.includes('setHeight(h+chop,strength)'));
});

test('Rift Valley batches all contact in one draw, leaves the lane open and releases the atlas',()=>{
  const {gates}=itinerary('canyon','rift',0,()=>0);
  const scene=new NatureScene('canyon',gates,0,0);
  const mesh=scene.group.getObjectByName('Canyon tidal wash');
  const rocks=gates.filter(g=>!g.maneuver);
  assert.equal(scene.obstacles.length,rocks.length);
  assert.equal(mesh.geometry.groups.length,0);
  assert.ok(mesh.geometry.index.count<3*3200*rocks.length);
  assert.equal(mesh.material.depthWrite,false);
  const map=mesh.material.map;
  const {width,data}=map.image;
  assert.ok(data.byteLength<3*1024*1024);
  for(let i=0;i<rocks.length;i++){
    const counts=[0,0];
    const tx=i%4*272,tz=Math.floor(i/4)*160;
    for(let y=0;y<160;y++)for(let x=0;x<272;x++){
      const p=4*((tz+y)*width+tx+x);
      if(!data[p+3])continue;
      assert.ok(Math.abs(x-136)>=14);
      assert.ok(y>0&&y<159&&x>0&&x<271);
      if(data[p+3]>200)counts[Number(x>136)]++;
    }
    assert.ok(counts.every(n=>n>50),rocks[i].name);
  }
  let disposed=0;
  for(const asset of [map,mesh.geometry,mesh.material])asset.addEventListener('dispose',()=>disposed++);
  scene.dispose();
  assert.equal(disposed,3);
});
