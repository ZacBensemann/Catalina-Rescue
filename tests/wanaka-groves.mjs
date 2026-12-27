import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Matrix4,Scene} from 'three';
import {wanakaGrid,wanakaHeight,wanakaStart,wanakaStrip} from '../src/world/WanakaGrid.ts';
import {createWanakaLandscape,createWanakaGroves} from '../src/graphics/WanakaLandscape.ts';

const bytes=readFileSync(new URL('../public/wanaka.bin',import.meta.url));
const grid=wanakaGrid(new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2));
const height=(x,z)=>wanakaHeight(grid,x,z);

for(const detailed of [false,true]){
  test('Wānaka groves follow dry ground, clear the airport and return unchanged · detailed '+detailed,t=>{
    const context=new Proxy({},{get:()=>()=>{}});
    globalThis.document={createElement:()=>({getContext:()=>context})};
    globalThis.Path2D=class {moveTo(){} lineTo(){}};
    t.after(()=>{delete globalThis.document;delete globalThis.Path2D;});
    const scene=new Scene(),developed=new Set();
    createWanakaLandscape(scene,height,detailed,developed);
    assert.ok(developed.size>1000);
    const count=scene.children.length;
    const update=createWanakaGroves(scene,height,detailed,developed);
    assert.equal(scene.children.length,count+1);
    const trees=scene.children.at(-1),pose=new Matrix4();
    assert.ok(trees.isInstancedMesh);
    update(0,0);
    const initial=trees.instanceMatrix.array.slice(0,trees.count*16);
    const version=trees.instanceMatrix.version;
    update(10,5);
    assert.equal(trees.instanceMatrix.version,version);
    for(const spawn of ['bay','hawea','peaks',undefined,'runway']){
      const p=spawn==='runway'?wanakaStart('runway').position:wanakaStart('air',spawn).position;
      update(p.x,p.z);
      assert.ok(trees.count*trees.geometry.index.count/3<(detailed?85000:35000));
      let visible=0,short=0;
      for(let i=0;i<trees.count;i++){
        trees.getMatrixAt(i,pose);
        const [x,y,z]=pose.elements.slice(12,15);
        assert.ok(Math.abs(height(x,z)-y)<.01 && y>=4 && y<790);
        for(const [a,b] of [[x-9,z],[x+9,z],[x,z-9],[x,z+9]])assert.ok(height(a,b)>0);
        assert.ok(!developed.has(Math.floor(x/20)+4096*Math.floor(z/20)));
        const {cross,along}=wanakaStrip(x,z);
        assert.ok(Math.abs(cross)>360||Math.abs(along)>820);
        assert.ok(Math.abs(cross)>160||Math.abs(along)>2450);
        if(Math.hypot(x-p.x,z-p.z)<(detailed?1800:1600)){
          visible++;
          if(pose.elements[5]<.5)short++;
        }
      }
      assert.ok(visible>(spawn==='hawea'?10:200),String(spawn));
      assert.ok(short>0 && short<visible);
    }
    update(0,0);
    assert.deepEqual(trees.instanceMatrix.array.slice(0,trees.count*16),initial);
  });
}
