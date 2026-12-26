import test from 'node:test';
import assert from 'node:assert/strict';
import {drawDispatchMap,reliefFor,reliefSize} from '../src/ui/DispatchMap.ts';
import {courses, start} from '../src/game/LagoonCircuit.ts';
import {pacificMaps} from '../src/world/PacificMaps.ts';

function pair(text) {
  const xy=text.split(',').map(Number);
  assert.equal(xy.length,2);
  assert.ok(xy.every(Number.isFinite));
  assert.ok(Math.hypot(...xy)<=42.01,'Point overlaps compass ticks: '+text);
  return xy;
}

// Reconstruct the compound paths with a ray crossing count. Every sample
// centre is strictly inside or outside, never on a marching-squares edge.
function region(path){
  assert.match(path,/^(M[-0-9, ]+Z)+$/);
  const loops=path.match(/M[^Z]+Z/g).map(loop=>loop.slice(1,-1).split(' ').map(pair));
  return (x,y)=>{
    let inside=false;
    for(const loop of loops){
      let [a,b]=loop.at(-1);
      for(const [c,d] of loop){
        if((b>y)!==(d>y) && x<a+(c-a)*(y-b)/(d-b))inside=!inside;
        a=c;b=d;
      }
    }
    return inside;
  };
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
      assert.ok(markup.length<16000,'Oversized chart for '+id);
      const art=[...markup.matchAll(/<g transform="translate\(([^)]+)\) scale\(([^)]+)\)">([\s\S]*?)<\/g>/g)];
      const centres=art.map(m=>pair(m[1]));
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
      if(!circuit)islands.forEach((island,i)=>{
        const heights=reliefFor(id,island);
        assert.equal(heights.length,reliefSize**2);
        assert.equal(reliefSize,96);
        const [, ,factor,body]=art[i];
        assert.ok(Math.abs(Number(factor)*24-island.r*scale*1.1)<.01);
        const regions=[...body.matchAll(/<path d="([^"]+)"/g)].map(m=>region(m[1]));
        assert.equal(regions.length,4);
        const [,u,v]=body.match(/<circle cx="([^"]+)" cy="([^"]+)"/);
        const peak=((Number(v)+24)*2-.5)*96+(Number(u)+24)*2-.5;
        assert.equal(heights[peak],Math.max(...heights));
        const samples=[];
        for(let z=2;z<96;z+=4)for(let x=2;x<96;x+=4){
          const k=z*96+x;
          const h=(heights[k]+heights[k-1]+heights[k-96]+heights[k-97])/4;
          samples.push({x:x/2-24,z:z/2-24,h});
        }
        const top=Math.max(...samples.map(s=>s.h));
        for(const [band,level] of [-2.5,0,top*.32,top*.65].entries()){
          for(const {x,z,h} of samples){
            assert.equal(regions[band](x,z),h>level,`${id} island ${i} band ${band} at ${x},${z}`);
          }
        }
      });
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

test('CV-47 replaces the start, aligns the first course leg and clears on airborne launch',()=>{
  const svg={setAttribute(){}};
  const carrier={x:1500,z:12000};
  for(const circuit of [false,true]){
    drawDispatchMap(svg,'lagoon',circuit,carrier);
    const marker=svg.innerHTML.match(/aria-label="CV-47" transform="translate\(([^)]+)\)"/)[1];
    const [u,v]=pair(marker);
    assert.ok(Math.abs(Math.hypot(u,v)-36)<.01);
    assert.ok(Math.abs(u/v-carrier.x/(carrier.z+240))<.001);
    assert.doesNotMatch(svg.innerHTML,/M0 -3L2.5 2/);
    if(circuit)assert.equal(svg.innerHTML.match(/<polyline points="([^ ]+)/)[1],marker);
    drawDispatchMap(svg,'lagoon',circuit);
    assert.doesNotMatch(svg.innerHTML,/CV-47/);
  }
});

test('Team carriers replace a single CV and show opposed bow directions and colors',()=>{
  const svg={setAttribute(){}};
  drawDispatchMap(svg,'fjord',false,{x:0,z:0},{
    red:{x:0,z:11000,reverse:false},blue:{x:0,z:-13000,reverse:true}});
  const markers=[...svg.innerHTML.matchAll(/aria-label="(CV-\d+)" transform="translate\(([^)]+)\)([^"]*)"/g)];
  assert.equal(markers.length,2);
  assert.deepEqual(markers.map(m=>[m[1],m[3]]),[['CV-47',''],['CV-48',' rotate(180)']]);
  assert.ok(pair(markers[0][2])[1]>0);
  assert.ok(pair(markers[1][2])[1]<0);
  assert.match(svg.innerHTML,/stroke="#ff8080"/);
  assert.match(svg.innerHTML,/stroke="#6cdcff"/);
});
