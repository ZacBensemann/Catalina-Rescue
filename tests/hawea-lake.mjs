import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MeshStandardMaterial,Scene,DirectionalLight,Raycaster,Vector3} from 'three';
import {createHaweaLake} from '../src/graphics/HaweaLake.ts';
import {createAlpineTiles} from '../src/world/AlpineTiles.ts';
import {haweaLevel,wanakaGrid,hasHaweaVertex} from '../src/world/WanakaGrid.ts';

test('Hāwea mesh matches the terrain diagonal, interpolated banks and dry valleys',()=>{
  const raw=new Int16Array(601*801).fill(74);
  const k=200*601+250;
  raw[k]=raw[k+601]=raw[k+1]=-65;
  raw[k+602]=61;
  raw[k-1]=65;
  raw[k-601]=66;
  raw[k-602]=61;
  const grid=wanakaGrid(raw),scene=new Scene();
  createHaweaLake(scene,grid,false);
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  for(let x=-4187;x<-3815;x+=9)for(let z=-24165;z<-23810;z+=11){
    ray.ray.origin.set(x+.146,101,z+.357);
    const level=haweaLevel(grid,ray.ray.origin.x,ray.ray.origin.z);
    assert.equal(ray.intersectObjects(scene.children).length,Number(level===65));
  }
  const empty=new Scene();
  createHaweaLake(empty,new Float32Array(601*801).fill(61),true)(0,false);
  assert.equal(empty.children.length,0);
});

test('Hāwea uses one static indexed lake mesh and a live sun on the Wānaka DEM',()=>{
  const data=readFileSync(new URL('../public/wanaka.bin',import.meta.url));
  const grid=wanakaGrid(new Int16Array(data.buffer,data.byteOffset,data.byteLength/2));
  const scene=new Scene(),sun=new DirectionalLight();
  scene.add(sun);
  const tick=createHaweaLake(scene,grid,true);
  assert.equal(scene.children.length,2);
  const lake=scene.children[1],g=lake.geometry,p=g.attributes.position,id=g.index.array;
  assert.ok(id.length/3>37000 && id.length/3<50000);
  assert.ok(p.count<31000);
  for(let i=0;i<id.length;i+=3){
    const a=id[i],b=id[i+1],c=id[i+2];
    const area=(p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))-
      (p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a));
    assert.ok(area>0);
    assert.equal(p.getY(a),65);
    assert.equal(haweaLevel(grid,(p.getX(a)+p.getX(b)+p.getX(c))/3,(p.getZ(a)+p.getZ(b)+p.getZ(c))/3),65);
  }
  const u=lake.material.uniforms;
  tick(45,false);
  assert.equal(u.uDay.value,1);
  const day=u.uGlint.value;
  sun.position.set(0,0,1);
  tick(52,true);
  assert.equal(u.uClock.value,52);
  assert.equal(u.uDay.value,0);
  assert.ok(u.uGlint.value<day);
  assert.equal(u.uSun.value.z,1);
  assert.equal(g.attributes.position.version,0);
});

for(const detailed of [false,true])test('alpine tiles preserve upper shoreline at all distances · '+detailed,()=>{
  const grid=new Float32Array(601*801).fill(-4);
  for(let z=130;z<184;z++)for(let x=322;x<387;x++){
    grid[z*601+x]=Math.hypot(x-350,z-150)<14?61:90;
  }
  const scene=new Scene();
  createAlpineTiles(scene,grid,new Float32Array(grid.length*3),new MeshStandardMaterial(),detailed,
    (g,k)=>g[k]===61);
  assert.equal(scene.children.length,3);
  let near;
  for(const tile of scene.children){
    const g=tile.geometry,p=g.attributes.position,ids=g.index.array;
    const edges=[];
    for(let i=0;i<ids.length;i+=3){
      const a=ids[i],b=ids[i+1],c=ids[i+2];
      const wet=Number(p.getY(a)===61)+Number(p.getY(b)===61)+Number(p.getY(c)===61);
      assert.ok(wet<3);
      if(wet)edges.push([a,b,c].join(','));
    }
    assert.ok(edges.length>100);
    near??=edges.sort();
    assert.deepEqual(edges.sort(),near);
  }
});
