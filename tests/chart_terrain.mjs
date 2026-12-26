import test from 'node:test';
import assert from 'node:assert/strict';
import {pacificMaps} from '../src/world/PacificMaps.ts';
import {reliefFor,reliefSize} from '../src/world/ChartTerrain.ts';
import {terrain} from './nature-world.mjs';
import {islandSampler} from '../server/rescue-ground.mjs?dispatch';

for(const [map,{islands}] of Object.entries(pacificMaps)){
  test(map+' relief matches the flight mesh at all north-up cell centres',()=>{
    assert.equal(reliefSize,96);
    const world=terrain(map);
    const grids=world.terrainGrids;
    const tiles=new Set();
    for(const [index,island] of islands.entries()){
      // Isolate this mesh, even where neighbouring mountain ranges overlap.
      world.terrainGrids=[grids[index]];
      const {pos}=grids[index];
      const top=world.islands[index].summit;
      assert.equal(top.metres,Math.ceil(Math.max(...Array.from({length:pos.count},(_,i)=>pos.getY(i)))));
      assert(Math.abs(world.getIslandCollisionHeight(top.x,top.z)-top.metres)<1);
      const heights=reliefFor(map,island);
      const independent=islandSampler(map,island.seed);
      assert(heights instanceof Float32Array);
      assert.equal(heights.length,96*96);
      assert.equal(heights,reliefFor(map,{...island}));
      tiles.add(heights);
      const expected=new Float32Array(96*96);
      const spacing=2.2*island.r/96;
      for(let i=0;i<expected.length;i++){
        const x=island.x+((i%96)-47.5)*spacing;
        const z=island.z+(Math.floor(i/96)-47.5)*spacing;
        expected[i]=world.getIslandCollisionHeight(x,z);
        if(heights[i]!==Math.fround(independent(x,z)))assert.fail('Build-time chart differs from the terrain mesh');
        if(heights[i]!==expected[i])assert.fail(
          `Seed ${island.seed} at ${x}, ${z}: chart ${heights[i]}, flight ${expected[i]}`);
      }
      assert(heights[0]<0 && heights.at(-1)<0);
      assert(heights[48*96+48]>0);
    }
    assert.equal(tiles.size,islands.length);
  });
}
