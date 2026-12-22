import test from 'node:test';
import assert from 'node:assert/strict';
import {distinction} from '../src/ui/RoundReport.ts';
import {roundMedal} from '../src/ui/RoundMedal.ts';

test('Round distinctions use personal stats, with a plain flight report when none apply',()=>{
  const select=(kills,assists,deaths,won=false)=>distinction({kills,assists,deaths},won);
  assert.equal(select(0,0,0),'sortie');
  assert.equal(select(1,2,0,true),'victory');
  assert.equal(select(2,0,0),'survivor');
  assert.equal(select(4,2,1),'sortie');
  assert.equal(select(2,3,0,true),'support');
  assert.equal(select(5,3,0,true),'ace');
  assert.equal(new Set(['ace','support','survivor','victory','sortie'].map(roundMedal)).size,5);
});
