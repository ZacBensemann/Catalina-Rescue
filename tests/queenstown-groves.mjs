import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene,Matrix4,Vector3} from 'three';
import {createQueenstownForest} from '../src/graphics/QueenstownForest.ts';
import {queenstownGrid,queenstownHeight,queenstownStrip} from '../src/world/QueenstownGrid.ts';

const raw=readFileSync(new URL('../public/queenstown.bin',import.meta.url));
const terrain=queenstownGrid(new Int16Array(raw.buffer,raw.byteOffset,raw.length/2));
for(const detailed of [false,true]){
  test('Queenstown foliage preserves the flight grid, runway and lake · '+(detailed?'high':'low'),()=>{
    const grid=terrain.slice(),rgb=new Float32Array(3*grid.length).fill(.25);
    const height=(x,z)=>queenstownHeight(grid,x,z);
    const scene=new Scene();
    createQueenstownForest(scene,height,detailed,{grid,rgb});
    assert.deepEqual(grid,terrain);
    assert.equal(scene.children.length,3);
    let triangles=0;
    const matrix=new Matrix4(),p=new Vector3();
    const stands=scene.getObjectByName('Queenstown · Mountainside stands');
    // Cover more ground within the previous budget at both quality levels.
    assert.ok(stands.count>(detailed?6259:2727)*1.25);
    let island=0,valley=0;
    for(const mesh of scene.children){
      assert.ok(mesh.isInstancedMesh);
      triangles+=mesh.count*mesh.geometry.index.count/3;
      const positions=mesh.geometry.attributes.position;
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        const {x,y,z}=p.setFromMatrixPosition(matrix);
        assert.ok(height(x,z)>0);
        assert.ok(Math.abs(x)>1310 || Math.abs(z)>610);
        if(mesh!==stands){
          const {along,cross}=queenstownStrip(x,z);
          if(Math.abs(cross)<230 && Math.abs(along)<5000){
            assert.ok(y+20*matrix.elements[5]<48+.058*(Math.abs(along)-800)-15);
          }
          continue;
        }
        assert.ok(y>=165 || x<=-7450 || x>=420 || z<=-1900 || z>=1950);
        if(Math.hypot(x+5480,z-2380)<500)island++;
        if(x>5200 && z<0)valley++;
        for(let j=0;j<positions.count;j++){
          p.fromBufferAttribute(positions,j).applyMatrix4(matrix);
          assert.ok(height(p.x,p.z)>0);
          assert.ok(Math.abs(queenstownStrip(p.x,p.z).cross)>215);
        }
      }
    }
    assert.ok(island>8 && valley>25);
    assert.ok(triangles<=(detailed?138072:54816));
    let shaded=0;
    for(let k=0;k<grid.length;k++){
      if(rgb[k*3]===.25)continue;
      assert.ok(grid[k]>=24 && rgb[k*3]>.02 && rgb[k*3]<.25);
      shaded++;
    }
    assert.ok(shaded>2500);
  });
}
