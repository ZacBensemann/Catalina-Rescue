import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene,Vector3} from 'three';
import {milfordGrid,milfordHeight} from '../src/world/MilfordGrid.ts';
import {createMilfordCruises,milfordCruiseRoutes} from '../src/graphics/MilfordCruises.ts';

const data=readFileSync(new URL('../public/milford.bin',import.meta.url));
const grid=milfordGrid(new Int16Array(data.buffer,data.byteOffset,data.byteLength/2));

test('Milford cruises keep the entire hull and trailing wake in open water',()=>{
  const p=new Vector3(),q=new Vector3();
  for(const route of milfordCruiseRoutes()){
    route.at(0,p);
    route.at(route.length,q);
    assert.ok(p.distanceTo(q)<.01);
    for(let d=0;d<route.length;d+=4){
      route.at(d,p);
      route.at(d+4,q);
      assert.ok(p.distanceTo(q)>3.6&&p.distanceTo(q)<4.4,'steady cruise through turns');
      // The wake follows historical positions and extends at most 36 m
      // sideways. Use a larger 80 m square to include the foam radius.
      for(let dx=-40;dx<=40;dx+=20)for(let dz=-40;dz<=40;dz+=20){
        assert.equal(milfordHeight(grid,p.x+dx,p.z+dz),null);
      }
    }
  }
});

for(const detailed of [false,true]){
  test('Milford launches move with three hull draws plus one wake, detailed '+detailed,()=>{
    const scene=new Scene(),update=createMilfordCruises(scene,detailed);
    assert.equal(scene.children.length,4);
    const boats=scene.children.filter(mesh=>mesh.isMesh);
    assert.equal(boats.length,3);
    const wake=scene.children.find(mesh=>mesh.isPoints);
    const before=boats.map(mesh=>mesh.position.clone());
    const vertices=wake.geometry.attributes.position;
    update(1,true);
    assert.equal(wake.material.uniforms.night.value,1);
    boats.forEach((mesh,i)=>{
      const distance=mesh.position.distanceTo(before[i]);
      assert.ok(distance>8&&distance<11);
      assert.ok(mesh.geometry.index.count/3<1700);
    });
    update(1800,false);
    assert.equal(wake.material.uniforms.night.value,0);
    assert.equal(vertices,wake.geometry.attributes.position);
    for(let i=0;i<vertices.count;i++){
      assert.equal(milfordHeight(grid,vertices.getX(i),vertices.getZ(i)),null);
    }
  });
}
