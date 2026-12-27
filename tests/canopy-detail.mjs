import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import {canopyDetail} from '../src/world/CanopyDetail.ts';
import {shapeCanopy} from '../src/world/CanopySites.ts';
import {CoastDetail} from '../src/world/CoastDetail.ts';
import {pacificMaps} from '../src/world/PacificMaps.ts';
import {makeRange} from '../src/world/MissionRange.ts';

const maps=Object.keys(pacificMaps);

test('mission groves sit on their terrain triangles and stay inside the near batch budget',()=>{
  const noise=(x,z)=>.56+.16*Math.sin(x+z*.4)+.1*Math.cos(z*.67);
  const route=[{x:-6000,z:0},{x:6000,z:0}];
  for(const [map,storm] of [['rift',false],['lagoon',true]]){
    const {crowns,grid}=makeRange(map,route,storm,noise);
    const {size,segs,pos}=grid,step=size/segs,stride=segs+1;
    assert.ok(360/step+.9<8);
    const sites=new Set();
    const point=i=>new T.Vector3().fromBufferAttribute(pos,i);
    const plane=new T.Plane();
    let grouped=0;
    for(const matrix of crowns){
      const p=new T.Vector3().setFromMatrixPosition(matrix);
      const radius=new T.Vector3().setFromMatrixColumn(matrix,0).length();
      assert.ok(Math.abs(p.z)>(storm?940:224)+radius);
      const u=p.x/step+segs/2,v=p.z/step+segs/2;
      const x=Math.round(u),z=Math.round(v),id=x+z*stride;
      assert.ok(!sites.has(id));
      sites.add(id);
      assert.ok(Math.abs(u-x)<.45 && Math.abs(v-z)<.45);
      if(Math.hypot(u-x,v-z)>.3)grouped++;
      const a=Math.floor(u)+Math.floor(v)*stride,b=a+stride;
      plane.setFromCoplanarPoints(point(a+1),point(b),point(u%1+v%1<=1?a:b+1));
      p.y+=.12*radius;
      assert.ok(Math.abs(plane.distanceToPoint(p))<1e-5);
    }
    assert.ok(crowns.length>100 && grouped>crowns.length*.45);
  }
});

test('Pacific crowns retain a closed lower skirt and fit the existing flight detail budget',()=>{
  const base=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial(),1);
  const tops={};
  for(const map of maps){
    const {geometry:g,material}=canopyDetail(map,base);
    assert.ok(material.vertexColors && material!==base.material);
    const {position,normal,color,uv}=g.attributes;
    for(const attr of [position,normal,color,uv]){
      assert.equal(attr.count,position.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
    assert.ok(position.count<=248 && g.index.count<=216*3);
    assert.ok(g.index.array.every(i=>i<position.count));
    const v=new T.Vector3();
    for(let i=0;i<position.count;i++)
      assert.ok(Math.abs(v.fromBufferAttribute(normal,i).length()-1)<1e-5,map);
    g.computeBoundingBox();
    const {min,max}=g.boundingBox;
    assert.ok(min.y<-.95 && min.y>=-1 && max.y<1.15);
    tops[map]=max.y;
  }
  assert.ok(tops.coral<tops.lagoon && tops.lagoon<tops.rift);
});

test('grove variation is stable at each site and survives switching detail levels',()=>{
  for(const map of maps){
    const group=new T.Group();
    const base=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial(),8);
    group.add(base);
    const heights=[];
    for(let i=0;i<base.count;i++){
      const matrix=new T.Matrix4().makeRotationY(.72).setPosition(15*i,26,-35);
      const color=new T.Color(.76,.85,.35);
      const again=matrix.clone(),tint=color.clone();
      shapeCanopy(map,matrix,color);
      shapeCanopy(map,again,tint);
      assert.deepEqual(matrix,again);
      assert.deepEqual(color,tint);
      assert.deepEqual(matrix.elements.slice(12),[15*i,26,-35,1]);
      assert.ok(matrix.determinant()>0);
      heights.push(matrix.elements[5]);
      base.setMatrixAt(i,matrix);
      base.setColorAt(i,color);
    }
    assert.ok(Math.max(...heights)-Math.min(...heights)>.1,map);
    const lod=new CoastDetail(base,canopyDetail(map,base));
    lod.update(new T.Vector3());
    const near=group.getObjectByName('near-canopy');
    assert.equal(near.count,8);
    lod.update(new T.Vector3(0,250,0));
    assert.equal(base.count,8);
    assert.deepEqual(base.instanceMatrix.array,near.instanceMatrix.array);
    assert.deepEqual(base.instanceColor.array,near.instanceColor.array);
    lod.dispose();
  }
});
