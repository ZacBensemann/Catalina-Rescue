import assert from 'node:assert/strict';
import test from 'node:test';
import {InstancedMesh,MeshStandardMaterial,Texture,Vector2} from 'three';
import {canopyDetail} from '../src/world/CanopyDetail.ts';
import {pacificMaps} from '../src/world/PacificMaps.ts';

test('near foliage keeps solid cores, broken leaf outlines and independent texture ownership',()=>{
  const far=new Texture();
  const base=new InstancedMesh(undefined,new MeshStandardMaterial({map:far}),1);
  let farDisposed=false;
  far.addEventListener('dispose',()=>farDisposed=true);
  for(const map of Object.keys(pacificMaps)){
    const {material,geometry}=canopyDetail(map,base);
    assert.ok(!material.transparent && material.alphaTest>0 && material.depthWrite);
    assert.equal(base.material.map,far);
    const atlas=material.map;
    assert.ok(atlas.generateMipmaps);
    const {data,width,height}=atlas.image;
    assert.equal(data.length,512*512*4);
    const visible=[0,0,0,0];
    let high=0,low=255;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const i=(y*width+x)*4;
      if(y<height/2)assert.equal(data[i+3],255);
      else if(data[i+3]>material.alphaTest*255){
        visible[Math.floor(x*4/width)]++;
        high=Math.max(high,data[i+1]); low=Math.min(low,data[i+1]);
      }
    }
    for(const count of visible){
      const cover=count/(width*height/8);
      assert.ok(cover>.2 && cover<.7,map+' spray coverage '+cover);
    }
    assert.ok(high-low>65,map+' leaf pigment');
    // An edge-on branch must never collapse its texture into a line.
    const {uv}=geometry.attributes;
    const [a,b,c]=[new Vector2(),new Vector2(),new Vector2()];
    const ids=geometry.index.array;
    for(let i=0;i<ids.length;i+=3){
      a.fromBufferAttribute(uv,ids[i]);
      b.fromBufferAttribute(uv,ids[i+1]).sub(a);
      c.fromBufferAttribute(uv,ids[i+2]).sub(a);
      assert.ok(Math.abs(b.cross(c))>.001,map+' leaf UV area');
    }
    let disposed=false;
    atlas.addEventListener('dispose',()=>disposed=true);
    material.dispose();
    assert.ok(disposed && !farDisposed);
  }
});
