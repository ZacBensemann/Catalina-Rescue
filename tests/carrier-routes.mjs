import test from 'node:test';
import assert from 'node:assert/strict';
import {carrierRoute} from '../src/game/CarrierRoutes.ts';
import {pacificMaps} from '../src/world/PacificMaps.ts';
import {terrain} from './nature-world.mjs';

test('Default carrier approach is Island Fury and each attempt starts fresh',()=>{
  const attempt=carrierRoute();
  attempt.z-=attempt.distance;
  assert.notEqual(attempt.z,carrierRoute().z);
  assert.deepEqual(carrierRoute(),carrierRoute('lagoon'));
});

for(const map of Object.keys(pacificMaps)){
  test(map+' keeps the entire moving deck, approach and flyaway clear',()=>{
    const {x,z,speed,distance}=carrierRoute(map);
    assert.ok(speed>0 && speed<=16 && distance/speed>=90);
    const world=terrain(map);
    const width=100; // 23 m half beam plus 77 m for drift and corrections
    const north=z-distance-135-500,south=z+900;
    const tender=world.tenderPosition;
    const dx=Math.max(0,Math.abs(tender.x-x)-width);
    const dz=Math.max(0,north-tender.z,tender.z-south);
    // PacificWorld's 115 m mooring ring is absent in the mesh-only fixture.
    assert.ok(Math.hypot(dx,dz)>115,'tender or mooring ring in lane');
    for(const island of world.islands){
      const along=Math.max(0,north-island.z,island.z-south);
      assert.ok(Math.hypot(island.x-x,along)>island.radius+width,'island in lane');
    }
    // Include every vertex of every cell touching the swept rectangle.
    // All three corners below sea level guarantees that the whole triangle
    // is submerged, including narrow headlands between simulation ticks.
    for(const grid of world.terrainGrids){
      const {size,segs,pos}=grid;
      const index=d=>(d/size+.5)*segs;
      const west=Math.max(0,Math.floor(index(x-width-grid.x)));
      const east=Math.min(segs,Math.ceil(index(x+width-grid.x)));
      const first=Math.max(0,Math.floor(index(north-grid.z)));
      const last=Math.min(segs,Math.ceil(index(south-grid.z)));
      for(let j=first;j<=last;j++)for(let i=west;i<=east;i++){
        assert.ok(pos.getY(j*(segs+1)+i)<0,'exposed terrain inside approach');
      }
    }
  });
}
