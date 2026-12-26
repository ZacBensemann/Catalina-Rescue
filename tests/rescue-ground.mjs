import test from 'node:test';
import assert from 'node:assert/strict';
import {pacificMaps} from '../src/world/PacificMaps.ts';
// Keep the standalone referee cache independent from PacificWorld's vertex upload.
import {rescueGround} from '../server/rescue-ground.mjs?standalone';
import {terrain} from './nature-world.mjs';

for(const map of Object.keys(pacificMaps)){
  test(map+' rescue heights match flight collision triangles and shorelines',()=>{
    const world=terrain(map);
    function check(x,z){
      const expected=world.getIslandCollisionHeight(x,z);
      assert.equal(rescueGround(map,x,z),expected,map+' at '+x+', '+z);
      return expected;
    }
    assert.ok(check(50000,50000)<0);
    for(const {x,z,segs,size} of world.terrainGrids){
      assert.ok(check(x,z)>0);
      const step=size/segs;
      // Sample both triangle interiors, their shared edge and grid boundaries.
      for(let j=0;j<=segs;j+=4)for(let i=0;i<=segs;i+=4){
        for(const [u,v] of [[0,0],[.1,.3],[.75,.25],[.85,.8]]){
          check(x-size/2+(i+u)*step,z-size/2+(j+v)*step);
        }
      }
      // Find an actual shoreline and compare points within millimetres of it.
      let dry=x,wet=x+size/2;
      if(check(wet,z)>=0)wet=x-size/2;
      if(check(wet,z)>=0)continue; // Another island covers both edges.
      for(let i=0;i<24;i++){
        const middle=(dry+wet)/2;
        if(check(middle,z)>=0)dry=middle;
        else wet=middle;
      }
      assert.ok(check(dry,z)>=0 && check(wet,z)<0);
    }
  });
}
