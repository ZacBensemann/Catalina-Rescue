import test from 'node:test';
import assert from 'node:assert/strict';
import {itinerary,metres} from '../src/game/NatureRoutes.ts';
import {pacificMaps} from '../src/world/PacificMaps.ts';

const route=(map,seed)=>itinerary('canyon',map,seed,()=>-10);

test('All twelve Canyon Run directions have distinct, repeatable maneuvers between stone arches',()=>{
  const sequences=new Set();
  for(const map of Object.keys(pacificMaps))for(const seed of [0,1]){
    const {origin,gates}=route(map,seed);
    assert.deepEqual(route(map,seed+2),{origin,gates});
    assert.equal(gates.length,14);
    assert.equal(new Set(gates.map(g=>g.name)).size,14);
    assert.ok(gates.every(g=>g.name?.length));
    const arches=gates.filter(g=>!g.maneuver);
    assert.equal(arches.length,6);
    assert.ok(arches.every(g=>Number.isInteger(g.formation)));
    assert.equal(arches[0],gates[0]);
    assert.equal(arches.at(-1),gates.at(-1));
    const sequence=gates.map(g=>g.maneuver?.[0]??'a').join('');
    assert.match(sequence,/lr|rl/);
    assert.equal(sequence.match(/cd/g)?.length,2);
    assert.ok(!sequences.has(sequence),map+' '+seed);
    sequences.add(sequence);

    for(const [i,g] of gates.entries()){
      const a=gates[i-1]??origin,b=gates[i+1];
      const label=map+' '+seed+' '+g.name;
      assert.ok(Math.abs(g.y-a.y)<metres(a,g)*.12,label+' grade');
      if(!g.maneuver)continue;
      assert.equal(g.formation,undefined);
      if(g.maneuver==='climb')assert.ok(g.y-a.y>=40,label);
      else if(g.maneuver==='dive')assert.ok(a.y-g.y>=45,label);
      else{
        const inbound=Math.atan2(g.x-a.x,a.z-g.z);
        const outbound=Math.atan2(b.x-g.x,g.z-b.z);
        const turn=Math.sin(outbound-inbound);
        assert.ok(Math.abs(turn)>.22,label+' needs a discernible turn');
        assert.equal(g.maneuver,turn<0?'left':'right',label);
      }
    }
  }
  assert.equal(sequences.size,12);
});
