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
    // A tilted water plane gives an exact reference independent of heading.
    // Keep the height bounded around each of the three widely separated hulls.
    const slope=(x,z)=>{
      const origin=before.find(p=>Math.hypot(x-p.x,z-p.z)<500);
      assert.ok(origin);
      return 1.2+.03*(x-origin.x)-.02*(z-origin.z);
    };
    update(0,true,slope);
    const n=vertices.count/boats.length;
    boats.forEach((boat,i)=>{
      const {x,y,z}=boat.position,c=Math.cos(boat.rotation.y),s=Math.sin(boat.rotation.y);
      assert.ok(Math.abs(y-slope(x,z))<1e-8);
      assert.ok(Math.abs(Math.tan(boat.rotation.x)-(-.03*s+.02*c))<1e-8);
      assert.ok(Math.abs(Math.tan(boat.rotation.z)-(.03*c+.02*s))<1e-8);
      for(let j=i*n;j<(i+1)*n-3;j++){
        const gap=vertices.getY(j)-slope(vertices.getX(j),vertices.getZ(j));
        assert.ok(gap>.17&&gap<.51);
      }
      const lamp=new Vector3(0,12.7,-2.4).applyMatrix4(boat.matrix);
      assert.ok(lamp.distanceTo(new Vector3().fromBufferAttribute(vertices,(i+1)*n-3))<.001);
    });
    update(0,false,()=>0);
    for(const boat of boats){
      assert.equal(boat.position.y,0);
      assert.equal(boat.rotation.x,0);
      assert.equal(boat.rotation.z,0);
    }
  });
}
