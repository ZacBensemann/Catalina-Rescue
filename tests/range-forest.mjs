import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRange} from '../src/world/MissionRange.ts';

// Hold rainfall and rock noise constant so we can compare bank and upland
// stand footprints independently of random gaps in either biome.
const route=[{x:-6000,z:0},{x:6000,z:0}];
for(const [map,storm] of [['rift',false],['lagoon',true]]){
  test(map+' range fills banks and ridges without adding sites or covering the channel',()=>{
    const {geo,grid,crowns}=makeRange(map,route,storm,()=>.48);
    const {segs,size,pos}=grid;
    const sites=new Set();
    const banks=[],ridges=[];
    for(const {elements:e} of crowns){
      const x=e[12],z=e[14],radius=Math.hypot(e[0],e[2]),width=Math.hypot(e[8],e[10]);
      const col=Math.round((x/size+.5)*segs),row=Math.round((z/size+.5)*segs);
      const i=col+row*(segs+1);
      assert.ok(!sites.has(i));
      sites.add(i);
      const h=pos.getY(i);
      assert.ok(h>=9 && geo.attributes.normal.getY(i)>=.48);
      assert.ok(radius<=41.001 && Math.abs(z)>=(storm?940:224)+1.8*radius);
      if(Math.abs(x)>5200 || Math.abs(z)>(storm?1700:1340))continue;
      (h<160?banks:ridges).push(Math.PI*radius*width);
    }
    const mean=values=>values.reduce((sum,d)=>sum+d,0)/values.length;
    assert.ok(banks.length>300 && ridges.length>2000);
    assert.ok(mean(ridges)>1350,'broad ridge cover in square metres per stand');
    assert.ok(mean(banks)>1.15*mean(ridges),'sheltered banks support wider stands');
    assert.ok(Math.max(...banks)>2*Math.min(...banks),'varied canopy sizes');
    geo.dispose();
  });
}
