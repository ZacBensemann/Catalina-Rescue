import assert from 'node:assert/strict';
import test from 'node:test';
import {createTasmanHomes} from '../src/graphics/TasmanHomes.ts';

test('Motueka roof variants stay within the same instanced house envelope',t=>{
  const ctx=new Proxy({},{get:()=>()=>{}});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const homes=createTasmanHomes();
  const {geometry}=homes;
  const {position,roofFace,roofProfile}=geometry.attributes;
  assert.equal(geometry.index.count,42);
  assert.equal(geometry.groups.length,0);
  assert.equal(roofFace.count,position.count);
  assert.equal(roofProfile.count,homes.instanceMatrix.count);
  assert.ok(roofProfile.isInstancedBufferAttribute);
  assert.deepEqual(roofProfile.array,createTasmanHomes().geometry.attributes.roofProfile.array);
  const styles=new Set();
  for(let i=0;i<roofProfile.count;i++){
    const hip=roofProfile.getX(i),ridge=roofProfile.getY(i),eave=roofProfile.getZ(i);
    // Both ridge endpoints remain inside the plot and separated. All
    // facades stay vertical through the night panes at wall centre.
    assert.ok(hip>=0 && hip<.5);
    assert.ok(Math.abs(ridge)<.5);
    assert.ok(eave>.2 && eave<.5);
    styles.add([hip>0,roofProfile.getW(i)].join(':'));
  }
  assert.equal(styles.size,16);
  for(let i=0;i<geometry.index.count;i+=3){
    const a=geometry.index.getX(i),b=geometry.index.getX(i+1),c=geometry.index.getX(i+2);
    assert.equal(roofFace.getX(a),roofFace.getX(b));
    assert.equal(roofFace.getX(a),roofFace.getX(c));
  }
});
