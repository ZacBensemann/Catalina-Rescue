import test from 'node:test';
import assert from 'node:assert/strict';
import {formationGuide} from '../src/ui/FormationGuide.ts';

test('North-up pilot bearings follow the actual wingman, including across north',()=>{
  const guide=(dx,dz,dy=0)=>formationGuide({x:7+dx,y:300+dy,z:540+dz},7,300,540).readout;
  assert.equal(guide(0,-100,1),'000° · 100 m · Level');
  assert.equal(guide(12,0,41),'090° · 12 m · ↑ 41 m');
  assert.equal(guide(0,46,-13),'180° · 46 m · ↓ 13 m');
  assert.equal(guide(-1700,0),'270° · 1.7 km · Level');
  assert.equal(guide(-1,-2000),'000° · 2.0 km · Level');
  assert.equal(guide(0,0,-100),'— · 0 m · ↓ 100 m');
});
