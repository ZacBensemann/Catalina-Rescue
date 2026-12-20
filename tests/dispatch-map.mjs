import test from 'node:test';
import assert from 'node:assert/strict';
import {drawDispatchMap} from '../src/ui/DispatchMap.ts';
import {courses, start} from '../src/game/LagoonCircuit.ts';
import {pacificMaps} from '../src/world/PacificMaps.ts';
import {highlandHeight} from '../server/highlands.mjs';

function pair(text) {
  const xy=text.split(',').map(Number);
  assert.equal(xy.length,2);
  assert.ok(xy.every(Number.isFinite));
  assert.ok(Math.hypot(...xy)<=42.01,'Point overlaps compass ticks: '+text);
  return xy;
}

for(const [id,{islands}] of Object.entries(pacificMaps)){
  test(id+' dispatch chart aligns the start and gates with the islands and clears the course on mode change',()=>{
    const svg={setAttribute(key,value){this[key]=value;}};
    for(const circuit of [true,false]){
      drawDispatchMap(svg,id,circuit);
      assert.equal(svg.viewBox,'-50 -50 100 100');
      const markup=svg.innerHTML;
      assert.doesNotMatch(markup,/NaN|Infinity|undefined/);
      assert.equal(markup.match(/<circle\b/g)?.length,islands.length);
      const centres=Array.from(markup.matchAll(/<g transform="translate\(([^)]+)\)"/g),m=>pair(m[1]));
      assert.equal(centres.length,islands.length);

      // Infer the projected scale from the farthest east/west island. The
      // chart is allowed to zoom out for courses that run beyond the coast.
      const anchor=islands.reduce((a,b)=>Math.abs(a.x)>Math.abs(b.x)?a:b);
      const scale=centres[islands.indexOf(anchor)][0]/anchor.x;
      assert.ok(scale>0);
      const centreZ=id==='reach'?-300:-240;
      const check=([u,v],x,z)=>{
        assert.ok(Math.abs(u-x*scale)<.025);
        assert.ok(Math.abs(v-(z-centreZ)*scale)<.025);
      };
      islands.forEach(({x,z},i)=>check(centres[i],x,z));
      if(id==='fjord'||id==='rift'){
        const relief=[...markup.matchAll(/<polygon points="([^"]+)" fill="([^"]+)"/g)];
        assert.equal(relief.length,2*islands.length);
        islands.forEach((island,i)=>{
          assert.ok(Math.abs(highlandHeight(id,island,0,0)-island.h)<1,'summit at chart centre');
          const coast=relief[2*i][1].split(' ').map(pair);
          const ridge=relief[2*i+1][1].split(' ').map(pair);
          assert.equal(coast.length,ridge.length);
          assert.ok(coast.every((p,k)=>Math.hypot(...p)+.02>=Math.hypot(...ridge[k])));
          assert.ok(coast.some((p,k)=>Math.hypot(...p)>Math.hypot(...ridge[k])+.5));
        });
      }
      const paths=[...markup.matchAll(/<polyline points="([^"]+)"/g)];
      assert.equal(paths.length,circuit?1:0);
      if(!circuit)continue;
      const [first,...gates]=paths[0][1].split(' ').map(pair);
      check(first,start.x,start.z);
      const route=courses[id].points;
      assert.equal(gates.length,route.length);
      route.forEach(([x,,z],i)=>check(gates[i],x,z));
    }
  });
}
