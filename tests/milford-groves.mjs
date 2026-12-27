import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Matrix4,Scene} from 'three';
import {createMilfordLandscape} from '../src/graphics/MilfordLandscape.ts';
import {milfordGrid,milfordHeight} from '../src/world/MilfordGrid.ts';

const raw=readFileSync(new URL('../public/milford.bin',import.meta.url));
const grid=milfordGrid(new Int16Array(raw.buffer,raw.byteOffset,raw.byteLength/2));

for(const detailed of [false,true]){
  test('Milford lower forest spreads along both banks and clears waterfall channels, detailed='+detailed,()=>{
    const scene=new Scene();
    createMilfordLandscape(scene,(x,z)=>milfordHeight(grid,x,z),detailed);
    const stands=scene.children.find(c=>c.isInstancedMesh && c.material.map);
    const falls=scene.children.find(c=>c.userData.falls).userData.falls;
    // Measure occupied 50 m cells. More roots in one clump would not
    // fill gaps in the forest on the opposite bank or higher on the wall.
    const low=new Set(),slopes=new Set(),matrix=new Matrix4();
    for(let i=0;i<stands.count;i++){
      stands.getMatrixAt(i,matrix);
      const e=matrix.elements,w=e[0],tall=e[5],x=e[12],y=e[13],z=e[14];
      assert.ok(y-.23*tall>0,'lower silhouette crosses sea level');
      const cell=Math.round(x/50)+','+Math.round(z/50);
      if(y<120)low.add(cell);
      else if(y<400)slopes.add(cell);
      for(const f of falls){
        const d=Math.max(0,Math.min(f.length,(x-f.x)*f.dx+(z-f.z)*f.dz));
        assert.ok((x-f.x-d*f.dx)**2+(z-f.z-d*f.dz)**2>(f.width+w*.5)**2);
      }
    }
    assert.ok(low.size>(detailed?5500:4800));
    assert.ok(slopes.size>(detailed?6500:5800));

    const {width,height,data}=stands.material.map.image;
    assert.equal(width,4*height);
    for(let n=0;n<4;n++){
      let dense=0;
      for(let y=0;y<height;y++)for(let x=0;x<height;x++){
        const alpha=data[4*(width*y+height*n+x)+3];
        if(Math.min(x,y,height-1-x,height-1-y)<2)assert.equal(alpha,0);
        if(alpha>128)dense++;
      }
      const coverage=dense/(height*height);
      assert.ok(coverage>.55 && coverage<.74,'keep gaps around interlocking crowns');
    }
  });
}
