import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene,Vector3,Matrix4} from 'three';
import {loadTerrain,strip,Tasman} from '../src/world/Tasman.ts';
import {SceneryContacts} from '../src/world/SceneryContacts.ts';
import {tasmanGroves} from '../src/graphics/TasmanTrees.ts';

test('A split farm boundary keeps both hedges clear of the access gate',()=>{
  const trees={count:0,instanceMatrix:{array:[]}};
  const spans=[[250,-80,-9],[250,9,80]];
  const hedge=()=>tasmanGroves(trees,spans,()=>11,strip);
  const a=hedge(),b=hedge();
  assert.deepEqual(a.instanceMatrix.array,b.instanceMatrix.array);
  const ends=new Set();
  for(let i=0;i<a.count;i++){
    const z=a.instanceMatrix.array[16*i+14];
    assert.ok(Math.abs(z)>=13.5 && Math.abs(z)<=75.5);
    ends.add(Math.sign(z));
  }
  assert.equal(ends.size,2);
});

test('Tasman undergrowth respects live terrain, airfield clearance and original contacts',async t=>{
  const image=(w,h)=>({data:new Uint8ClampedArray(w*h*4)});
  const ctx=new Proxy({createImageData:image,getImageData:(x,y,w,h)=>image(w,h)},
    {get:(obj,k)=>obj[k]??(()=>ctx)});
  globalThis.document={baseURI:'https://example.invalid/',createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  t.mock.method(globalThis,'fetch',async()=>new Response(readFileSync(new URL('../public/tasman.bin',import.meta.url))));
  const trunks=[],add=SceneryContacts.prototype.add;
  t.mock.method(SceneryContacts.prototype,'add',function(label,p,...rest){
    if(label==='Tree strike')trunks.push(p);
    return add.call(this,label,p,...rest);
  });
  await loadTerrain();
  const scene=new Scene(),world=new Tasman(scene);
  const trees=scene.children.find(o=>o.isInstancedMesh && o.instanceMatrix.count===8000);
  assert.equal(trees.count,6278);
  assert.equal(trunks.length,trees.count);
  const m=new Matrix4(),p=new Vector3();
  for(let i=0;i<trees.count;i++){
    trees.getMatrixAt(i,m);
    p.setFromMatrixPosition(m);
    assert.ok(Math.hypot(p.x-trunks[i].x,p.z-trunks[i].z)<.001);
  }
  assert.ok(Math.hypot(p.x+1623.647,p.z-2284.958)<.001,'original final seeded tree');
  const shrubs=scene.getObjectByName('Motueka hedges and scrub');
  assert.ok(shrubs.isInstancedMesh && !shrubs.castShadow);
  const {position,flex}=shrubs.geometry.attributes;
  assert.equal(position.count,flex.count);
  assert.ok(shrubs.geometry.index.count*shrubs.count/3<=58000);
  let rows=0,hills=0,fields=0;
  for(let i=0;i<shrubs.count;i++){
    shrubs.getMatrixAt(i,m);
    p.setFromMatrixPosition(m);
    if(p.y>=45)hills++;
    else if(Math.abs(strip(p.x,p.z).cross)<184)rows++;
    else fields++;
    for(let j=0;j<position.count;j++){
      p.fromBufferAttribute(position,j).applyMatrix4(m);
      const {cross,along}=strip(p.x,p.z);
      assert.ok(Math.abs(cross)>160 || Math.abs(along)>920);
      assert.ok(p.x<550 || p.x>2630 || p.z< -3410 || p.z>610);
      assert.ok(world.height(p.x,p.z)>=2);
    }
  }
  assert.ok(rows>700 && fields>1100 && hills>1000);
});
