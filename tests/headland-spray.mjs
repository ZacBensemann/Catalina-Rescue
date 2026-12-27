import assert from 'node:assert/strict';
import test from 'node:test';
import {headlandSpray} from '../src/graphics/HeadlandSpray.ts';
import {pacificMaps} from '../src/world/PacificMaps.ts';
import {terrain} from './nature-world.mjs';

test('Pacific headland jets launch at sea level with rock behind and clear water ahead',()=>{
  for(const map of Object.keys(pacificMaps)){
    const world=terrain(map);
    const height=(x,z)=>world.getIslandCollisionHeight(x,z);
    const {points,update}=headlandSpray(world.terrainGrids,height);
    const {position,jet}=points.geometry.attributes;
    assert.ok(points.isPoints && position.count>0 && position.count<=3584,map);
    assert.equal(position.count,jet.count);
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),z=position.getZ(i),nx=jet.getX(i),nz=jet.getY(i);
      assert.ok(Math.abs(height(x,z))<.01,map);
      assert.ok(height(x-12*nx,z-12*nz)>2.49,map);
      for(let d=1;d<=25;d++)assert.ok(height(x+d*nx,z+d*nz)<=0,map);
    }
    update(14,1.8,12,0,0);
    const {daylight,upwind,seaState,time}=points.material.uniforms;
    assert.equal(upwind.value.x,-1);
    assert.equal(time.value,14);
    assert.equal(seaState.value,1.8);
    assert.ok(daylight.value<.05);
    update(15,1,0,0,1);
    assert.equal(daylight.value,1);
    assert.equal(upwind.value.length(),0);
    assert.equal(position.version,0);
    assert.equal(jet.version,0);
    points.geometry.dispose();
    points.material.dispose();
    if(map==='lagoon'){
      assert.equal(headlandSpray(world.terrainGrids,()=>10),undefined);
      assert.equal(headlandSpray(world.terrainGrids,()=>-10),undefined);
    }
  }
});
