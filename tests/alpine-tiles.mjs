import test from 'node:test';
import assert from 'node:assert/strict';
import {MeshStandardMaterial,Scene} from 'three';
import {createAlpineTiles} from '../src/world/AlpineTiles.ts';

// A sloping, island-studded inlet cuts across the edge of two central
// tiles. The rest of the grid is submerged, including one isolated islet.
function fixture(detailed){
  const scene=new Scene(),material=new MeshStandardMaterial({vertexColors:true});
  const grid=new Float32Array(601*801).fill(-4),colors=new Float32Array(3*grid.length);
  for(let z=400;z<=500;z++)for(let x=200;x<=400;x++){
    const k=z*601+x;
    if(z>431 && z<469 && (x-300)**2+(z-450)**2<32**2 && x!==295)continue;
    grid[k]=200+(x-200)*4+60*Math.sin(z*.21);
    colors[k*3]=x/600;
    colors[k*3+1]=z/800;
  }
  grid[55*601+55]=12;
  const update=createAlpineTiles(scene,grid,colors,material,detailed);
  const at=(x,z)=>scene.children.filter(m=>m.position.x===x && m.position.z===z);
  return {scene,update,grid,at};
}

// Remove matching interior edges. A T junction leaves extra unmatched
// segments even when both sides cover exactly the same projected area.
function footprint(geo){
  const p=geo.attributes.position,indices=geo.index.array;
  let area=0;
  const edges=new Set();
  function edge(a,b){
    if(!edges.delete(b*10201+a))edges.add(a*10201+b);
  }
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    const y=(p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))-
      (p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a));
    assert.ok(y>0,'all triangles face up');
    assert.ok(Math.max(p.getY(a),p.getY(b),p.getY(c))>0,'no submerged triangles');
    area+=y;
    edge(a,b);edge(b,c);edge(c,a);
  }
  return {area,edges};
}

for(const detailed of [true,false]){
  test('Alpine LOD preserves the exact waterline, boundary and shared normals · detailed '+detailed,()=>{
    const {at,grid}=fixture(detailed);
    const west=at(-4000,-4000),east=at(4000,-4000);
    for(const levels of [west,east]){
      assert.equal(levels.length,3);
      const full=levels[0].geometry,outline=footprint(full);
      assert.ok(full.boundingSphere.radius<6000);
      for(const {geometry:g} of levels.slice(1)){
        assert.equal(g.attributes.position,full.attributes.position);
        assert.equal(g.attributes.normal,full.attributes.normal);
        assert.ok(g.index.count<full.index.count);
        assert.deepEqual(footprint(g),outline);
      }
    }
    const left=west[0].geometry.attributes,right=east[2].geometry.attributes;
    for(let i=0;i<=100;i++){
      const a=i*101+100,b=i*101;
      assert.equal(left.position.getY(a),grid[(400+i)*601+300]);
      assert.equal(left.position.getY(a),right.position.getY(b));
      for(const key of ['normal','color']){
        for(const axis of ['getX','getY','getZ'])assert.equal(left[key][axis](a),right[key][axis](b));
      }
    }
    assert.equal(at(20000,20000).length,0);
    const island=at(-20000,-36000);
    assert.equal(island.length,3);
    for(const mesh of island)assert.equal(mesh.geometry.index.count,18);
  });

  test('Alpine LOD only switches visibility, keeps nearby tiles full and reuses buffers · detailed '+detailed,()=>{
    const {scene,at,update}=fixture(detailed);
    const east=at(4000,-4000),west=at(-4000,-4000);
    const indices=scene.children.map(m=>m.geometry.index);
    const versions=indices.map(index=>index.version);
    const active=levels=>levels.map(m=>m.visible);
    for(let i=0;i<5;i++){
      update(0,-4000);
      assert.deepEqual(active(east),[true,false,false]);
      assert.deepEqual(active(west),[true,false,false]);
      update(-7600,-4000);
      assert.deepEqual(active(east),[false,true,false]);
      assert.deepEqual(active(west),[true,false,false]);
      update(-20000,-4000);
      assert.deepEqual(active(east),[false,false,true]);
    }
    assert.equal(scene.children.length,indices.length);
    for(const [i,m] of scene.children.entries()){
      assert.equal(m.geometry.index,indices[i]);
      assert.equal(m.geometry.index.version,versions[i]);
    }
  });
}
