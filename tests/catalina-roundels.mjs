import assert from 'node:assert/strict';
import test from 'node:test';
import {Raycaster,Scene,Vector3} from 'three';
import {CatalinaAircraft} from '../src/entities/Catalina.ts';
import {wingKit} from '../src/game/WingKits.ts';
import {computeAircraftStats} from '../src/types.ts';

test('both Catalina roundels follow the hull across the station seams without covering fittings',t=>{
  // Only substitute canvas painting. Use the real hull, gear and blister meshes.
  const gradient=()=>({addColorStop(){}});
  const ctx=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient},
    {get:(target,key)=>target[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const kit=wingKit();
  const plane=new CatalinaAircraft(new Scene(),kit,computeAircraftStats(kit));
  plane.root.position.setScalar(0);
  plane.root.quaternion.identity();
  plane.root.updateMatrixWorld(true);
  const decals=plane.fuselageOnlyGroup.getObjectByName('Catalina hull roundels');
  assert.ok(decals?.isMesh && decals.material.polygonOffset && !decals.material.depthWrite);
  assert.equal(decals.geometry.groups.length,0);
  assert.ok(decals.geometry.attributes.position.count<=300);
  const surfaces=[];
  plane.exteriorGroup.traverseVisible(obj=>{
    if(obj.isMesh && obj!==decals && !obj.isInstancedMesh)surfaces.push(obj);
  });
  for(const side of [-1,1]){
    // Start inside the diagonal wing braces, just outside the wheel housings.
    const ray=new Raycaster();
    ray.ray.direction.set(-side,0,0);
    for(let i=-9;i<=9;i++)for(let j=-5;j<=5;j++){
      if(i*i+j*j>25 && Math.abs(j)>2)continue;
      const u=.5+i/20,v=.5+j/20;
      ray.ray.origin.set(side*1.73,.8+1.34*(v-.5),.46-side*1.34*(u-.5));
      const [skin]=ray.intersectObjects(surfaces,false);
      const [mark]=ray.intersectObject(decals,false);
      assert.equal(skin.object.geometry.type,'LatheGeometry');
      assert.ok(mark && Math.abs(mark.distance-skin.distance)<1e-5);
      assert.ok(Math.abs(mark.uv.x-u)<1e-5 && Math.abs(mark.uv.y-v)<1e-5);
    }
  }
});
