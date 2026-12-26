import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CanvasTexture,Color,Matrix4,Scene} from 'three';
import {wanakaGrid,wanakaHeight,wanakaStrip} from '../src/world/WanakaGrid.ts';
import {createWanakaLandscape,wanakaColor} from '../src/graphics/WanakaLandscape.ts';
import {alpineSurface} from '../src/graphics/AlpineSurface.ts';

const data=readFileSync(new URL('../public/wanaka.bin',import.meta.url));
const grid=wanakaGrid(new Int16Array(data.buffer,data.byteOffset,data.byteLength/2));
const height=(x,z)=>wanakaHeight(grid,x,z);
for(const detailed of [false,true]){
  test('Wānaka district fits the lake, leaves both approaches clear and stays batched · detailed '+detailed,t=>{
    const context=new Proxy({},{get:()=>()=>{}});
    globalThis.document={createElement:()=>({getContext:()=>context})};
    globalThis.Path2D=class {moveTo(){} lineTo(){}};
    t.after(()=>{delete globalThis.document;delete globalThis.Path2D;});
    const scene=new Scene(),matrix=new Matrix4();
    const district=createWanakaLandscape(scene,height,detailed);
    const alpine=alpineSurface(detailed,district);
    const queenstown=alpineSurface(detailed,new CanvasTexture({}));
    assert.notEqual(alpine.customProgramCacheKey(),queenstown.customProgramCacheKey());
    assert.equal(district.image.width,detailed?2048:1024);
    let triangles=0;
    assert.equal(scene.children.length,5);
    for(const mesh of scene.children){
      triangles+=mesh.geometry.index.count/3*(mesh.count??1);
      if(!mesh.isInstancedMesh){
        assert.equal(mesh.name,'That Wānaka Tree');
        assert.equal(height(mesh.position.x,mesh.position.z),null);
        continue;
      }
      if(mesh.name.includes('Marina')){assert.ok(mesh.count>40);continue;}
      assert.ok(mesh.count>800,mesh.name);
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        const [x,,z]=matrix.elements.slice(12,15);
        assert.ok(height(x,z)>0,mesh.name);
        const {cross,along}=wanakaStrip(x,z);
        assert.ok(Math.abs(cross)>160||Math.abs(along)>2450);
        assert.ok(Math.abs(cross)>360||Math.abs(along)>820);
      }
    }
    assert.ok(triangles<(detailed?165000:75000));
    alpine.dispose();queenstown.dispose();
  });
}

test('Wānaka pigments distinguish dry sunny faces from sheltered gullies and snow',()=>{
  const tint=(h,a)=>{
    const color=new Color();
    wanakaColor(color,0,0,h,.38,a);
    return color;
  };
  const dry=tint(300,1),shaded=tint(300,-1);
  assert.ok(dry.r>dry.g && shaded.g>shaded.r);
  assert.ok(tint(1800,0).b>.85);
});
