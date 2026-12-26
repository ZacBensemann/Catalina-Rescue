import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {Matrix4,Scene,Vector3} from 'three';
import {createMilfordLandscape} from '../src/graphics/MilfordLandscape.ts';
import {milfordGrid,milfordHeight,milfordStrip} from '../src/world/MilfordGrid.ts';

const raw=readFileSync(new URL('../public/milford.bin',import.meta.url));
const grid=milfordGrid(new Int16Array(raw.buffer,raw.byteOffset,raw.byteLength/2));
const height=(x,z)=>milfordHeight(grid,x,z);
for(const detailed of [false,true]){
  test('Milford landscape fits local terrain and draw budget, detailed='+detailed,()=>{
    const scene=new Scene();
    const update=createMilfordLandscape(scene,height,detailed);
    assert.equal(scene.children.length,4);
    const trees=scene.children.filter(c=>c.isInstancedMesh);
    const woodland=trees.find(c=>c.material.map);
    const water=scene.children.find(c=>c.userData.falls);
    const birds=scene.children.find(c=>c.geometry.attributes.orbit);
    assert.equal(water.userData.falls.length,2);
    for(const [i,f] of water.userData.falls.entries()){
      const [cx,cz,rise]=i?[-4128,-7130,151]:[227,-914,162];
      assert.ok(Math.hypot(cx-f.x,cz-f.z)<=435);
      assert.equal(height(f.x,f.z),null);
      assert.ok(Math.abs(height(f.x+f.dx*f.length,f.z+f.dz*f.length)-rise)<4);
    }
    assert.ok(woodland.count>=19000);
    assert.ok(woodland.material.map.image.data.some(v=>v===255));
    const matrix=new Matrix4(),p=new Vector3();
    const bands=[0,0,0];
    for(const grove of trees)for(let i=0;i<grove.count;i++){
      grove.getMatrixAt(i,matrix);
      const {x,y,z}=p.setFromMatrixPosition(matrix);
      bands[z<-9000?2:z<-3800?1:0]++;
      assert.ok(y>0 && Math.abs(y-height(x,z))<.01);
      const {along,cross}=milfordStrip(x,z);
      assert.ok(Math.abs(cross)>220 || Math.abs(along)>520);
    }
    assert.ok(bands.every(n=>n>1000));
    let triangles=0;
    for(const mesh of scene.children){
      assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
      triangles+=mesh.geometry.index.count/3*(mesh.count??1);
    }
    assert.ok(triangles<=(detailed?166000:75000));
    const pilot=new Vector3();
    update(11,false,pilot);
    assert.ok(birds.visible);
    const u=water.material.uniforms,day=u.light.value;
    update(12,true,pilot);
    assert.ok(woodland.material.color.r<.1);
    assert.equal(u.clock.value,12);
    assert.ok(u.light.value<day);
    assert.ok(!birds.visible);
    update(13,false,pilot.set(23000,0,-35000));
    assert.ok(!birds.visible);
  });
}
