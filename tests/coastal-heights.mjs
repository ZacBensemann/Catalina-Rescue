import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {coastalHeights} from '../src/world/CoastalHeights.ts';

test('Only six isolated coastal peaks change on the full Motueka grid',()=>{
  const file=readFileSync(new URL('../public/tasman.bin',import.meta.url));
  const input=new Int16Array(file.buffer,file.byteOffset,file.byteLength/2);
  assert.equal(input.length,601*801);
  const original=input.slice();
  const heights=coastalHeights(input,601);
  assert.deepEqual(input,original);
  const edits=[];
  for(let i=0;i<input.length;i++){
    if(input[i]===heights[i])continue;
    const x=(i%601)*80-24000,z=Math.floor(i/601)*80-40000;
    edits.push([x,z,input[i],heights[i]]);
  }
  assert.deepEqual(edits,[
    [-15040,-33760,146,1],
    [5040,-17200,578,9], // left spike on final approach
    [2960,-4480,173,1], // in line with the Motueka coast
    [2720,-4320,69,2],
    [23440,14400,197,3],
    [9680,15040,331,1]
  ]);
  assert.deepEqual(coastalHeights(heights,601),heights);
});

test('Inland peaks, supported ridges, gentle drops and grid edges are preserved',()=>{
  for(const cells of [
    [1,1,1, 1,173,1, 1,1,1],
    [31,0,1, 1,173,1, 1,1,1],
    [0,2,1, 1,62,1, 1,1,1],
    [173,0,1, 1,0,1, 1,1,1],
    [1,0,1, 1,173,1, 1,1,170]
  ]){
    const input=Int16Array.from(cells);
    assert.deepEqual(coastalHeights(input,3),input);
  }
});

test('Deep negative samples count as sea level and cannot turn land into water',()=>{
  const input=Int16Array.from([-3100,-100,-70, -55,210,8, 9,10,12]);
  assert.equal(coastalHeights(input,3)[4],4);
  input[5]=-200;
  assert.equal(coastalHeights(input,3)[4],1);
  assert.throws(()=>coastalHeights(input,4),RangeError);
});
