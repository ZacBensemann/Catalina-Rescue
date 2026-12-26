import assert from 'node:assert/strict';
import test from 'node:test';
import {packArenaRows, unpackArenaRows} from '../server/arena-codec.mjs';

const pilot = {
  id:'pilot', slot:0, life:1, hp:0, kills:0, deaths:1,
  model:'corsair', weapon:'fifty_cal', pose:null, seconds:3, bailed:true,
};
const wing = {...pilot, id:'wing', slot:1, hp:100, deaths:0, seconds:0, bailed:false};
const beacon = {x:-112.5, y:0, z:381, signal:120, progress:0};
const decode = rows => unpackArenaRows(JSON.parse(JSON.stringify(packArenaRows(rows))));

test('Compact rescue snapshots track pickup and clear stale rescuers, beacon and counters',()=>{
  const next = {...pilot, life:2, hp:100, bailed:false, seconds:0};
  for (const rows of [
    [{...pilot, rescue:beacon}, wing],
    [{...pilot, rescue:{...beacon, y:23.5, signal:0, onLand:true}}, wing],
    [{...pilot, rescue:{...beacon, signal:93, by:'wing', progress:0.5}}, wing],
    [{...pilot, rescue:{...beacon, signal:0}}, wing],
    [{...pilot, rescue:{...beacon, signal:0, savedBy:'wing', progress:1}}, {...wing, rescues:1}],
    [next, {...wing, rescues:1}],
    [next, wing],
  ]) assert.deepEqual(decode(rows),rows);
});

test('Invalid rescue details reject the whole roster',()=>{
  for (const rescue of [null, [], {}, ...[
    {x:NaN}, {y:-1}, {z:Infinity}, {signal:121}, {signal:-1}, {signal:0.5},
    {progress:-0.1}, {progress:1.01}, {progress:'0'}, {by:''}, {savedBy:1},
    {by:'x'.repeat(65)}, {unknown:true}, {onLand:1},
  ].map(change=>({...beacon,...change}))]) {
    assert.equal(unpackArenaRows(packArenaRows([{...pilot, rescue},wing])),null);
  }
  for (const rescues of [null, -1, 0, 1.5, '1', 2 ** 53]) {
    assert.equal(decode([pilot,{...wing,rescues}]),null);
  }
});
