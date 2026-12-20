import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {BoxGeometry,InstancedMesh,Matrix4,MeshBasicMaterial,Scene,Vector3} from 'three';
import {siteTasmanHomes} from '../src/graphics/TasmanHomes.ts';
import {SceneryContacts} from '../src/world/SceneryContacts.ts';
import {loadTerrain,strip,Tasman} from '../src/world/Tasman.ts';

test('reserve existing clear lots before relocating duplicates and keep all trees fixed',()=>{
  const homes=new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial(),4);
  const trees=new InstancedMesh(new BoxGeometry(),new MeshBasicMaterial(),1);
  trees.setMatrixAt(0,new Matrix4().makeTranslation(1082,5,90));
  const original=trees.instanceMatrix.array.slice();
  const run=()=>{
    [1070,1070,1112,1154].forEach((x,i)=>{
      homes.setMatrixAt(i,new Matrix4().makeScale(12+i,5,18).setPosition(x,6.9,90));
    });
    const centres=[];
    siteTasmanHomes(homes,trees,()=>5,strip,{add:(_,p,w)=>centres.push([p.x,p.z,w])});
    assert.deepEqual(trees.instanceMatrix.array,original);
    assert.deepEqual(centres.slice(2),[[1112,90,14],[1154,90,15]]);
    assert.equal(new Set(centres.map(([x,z])=>x+','+z)).size,4);
    assert.ok(!centres.some(([x,z])=>x===1070 && z===90));
    return centres;
  };
  assert.deepEqual(run(),run());
});

test('real Motueka district has distinct dry sites, matching contact boxes and attached night lights',async t=>{
  // Exercise the real raster and obstacle stream. Only the canvas paint is skipped.
  const image=(w,h)=>({data:new Uint8ClampedArray(w*h*4)});
  const ctx=new Proxy({createImageData:image,getImageData:(x,y,w,h)=>image(w,h)},
    {get:(obj,k)=>obj[k]??(()=>ctx)});
  globalThis.document={baseURI:'https://example.invalid/',createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  t.mock.method(globalThis,'fetch',async()=>new Response(readFileSync(new URL('../public/tasman.bin',import.meta.url))));
  const boxes=[],add=SceneryContacts.prototype.add;
  t.mock.method(SceneryContacts.prototype,'add',function(label,p,w,h,d,yaw){
    if(label==='Building collision')boxes.push([p.x,p.y,p.z,w,h,d]);
    return add.call(this,label,p,w,h,d,yaw);
  });
  await loadTerrain();
  const scene=new Scene(),world=new Tasman(scene);
  scene.updateMatrixWorld(true);
  const homes=scene.getObjectByName('Motueka homes');
  const windows=scene.getObjectByName('Motueka house windows');
  const trees=scene.children.find(o=>o.isInstancedMesh && o.instanceMatrix.count===8000);
  assert.equal(homes.count,1743);
  assert.equal(boxes.length,homes.count);
  assert.equal(homes.geometry.index.count,14*3);
  assert.equal(homes.geometry.groups.length,0);
  const sites=new Map(),m=new Matrix4(),p=new Vector3();
  const lot=(x,z)=>Math.round((x-650)/42)+','+Math.round((500-z)/41);
  for(let i=0;i<homes.count;i++){
    homes.getMatrixAt(i,m);
    const {x,y,z}=p.setFromMatrixPosition(m);
    const w=m.elements[0],h=m.elements[5],d=m.elements[10];
    assert.deepEqual(boxes[i],[x,y,z,w,h,d]);
    assert.ok(w<=20 && d<=22 && (x-650)%42===0 && (500-z)%41===0);
    assert.ok(Math.abs(strip(x,z).cross)>=180);
    assert.ok(Math.abs(y-1.9-world.height(x,z))<.001);
    for(const dx of [-w/2,w/2])for(const dz of [-d/2,d/2])assert.ok(world.height(x+dx,z+dz)>=2);
    sites.set(lot(x,z),m.clone().invert());
  }
  assert.equal(sites.size,homes.count);
  for(let i=0;i<trees.count;i++){
    trees.getMatrixAt(i,m);
    const {x,z}=p.setFromMatrixPosition(m);
    if(sites.has(lot(x,z)))assert.ok(Math.abs(x-650-Math.round((x-650)/42)*42)>=17 ||
      Math.abs(z-500+Math.round((500-z)/41)*41)>=18);
  }
  assert.ok(windows.count>350);
  for(let i=0;i<windows.count;i++){
    windows.getMatrixAt(i,m);
    p.setFromMatrixPosition(m.premultiply(windows.matrixWorld));
    assert.ok(Math.abs(strip(p.x,p.z).cross)>450);
    p.applyMatrix4(sites.get(lot(p.x,p.z)));
    const wall=Math.max(Math.abs(p.x),Math.abs(p.z));
    assert.ok(wall>.5 && wall<.506 && Math.abs(p.y)<.05);
  }
});
