import {test} from 'node:test';
import assert from 'node:assert/strict';
import {oceanIndices,oceanLevel,oceanSegments,oceanRanges} from '../src/world/OceanGrid.ts';

test('Ocean keeps dense landing geometry and avoids switching repeatedly around transition heights',()=>{
  let detail=0;
  const result=[0,230,250,210,655,600,540,300,190,179,5].map(h=>detail=oceanLevel(detail,h));
  assert.deepEqual(result,[0,0,1,1,2,2,1,1,1,0,0]);
  assert.equal(oceanLevel(2,0),0);
  assert.equal(oceanLevel(2,NaN),0);
  assert.equal(oceanRanges[0].count,6*oceanSegments**2);
  assert.ok(oceanRanges[2].count<oceanRanges[0].count*.4);
});

test('All ocean detail levels cover the same footprint with continuous upward-facing triangles',()=>{
  const stride=oceanSegments+1;
  for(const {start,count} of oceanRanges){
    let area=0;
    for(let i=start;i<start+count;i+=6){
      const a=oceanIndices[i],b=oceanIndices[i+1],d=oceanIndices[i+2],c=oceanIndices[i+4];
      if(b!==oceanIndices[i+3] || d!==oceanIndices[i+5] || c>=stride*stride ||
         d<=a || b<=a || (b-a)%stride || Math.floor(a/stride)!==Math.floor(d/stride) ||
         c-b!==d-a)assert.fail('Broken ocean cell at '+i);
      area+=(d-a)*(b-a)/stride;
    }
    assert.equal(area,oceanSegments**2);
  }
});
