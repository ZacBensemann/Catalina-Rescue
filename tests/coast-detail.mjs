import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {BoxGeometry,Color,Group,InstancedMesh,Matrix4,Mesh,MeshStandardMaterial,Vector3} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {CoastDetail} from '../src/world/CoastDetail.ts';

function instances(mesh){
  const rows=[];
  for(let i=0;i<mesh.count;i++){
    const m=new Matrix4();
    mesh.getMatrixAt(i,m);
    rows.push(m.toArray());
  }
  return rows;
}

test('coastal detail preserves every rotated and scaled instance across distance and altitude changes',()=>{
  const group=new Group();
  const base=new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial(),5);
  const detail=new Mesh(new BoxGeometry(),new MeshStandardMaterial());
  detail.name='rock';
  group.add(base);
  for(const [i,x] of [0,150,165,300,430].entries()){
    base.setMatrixAt(i,new Matrix4().makeRotationY(i*.47)
      .scale(new Vector3(2,.65+i*.1,1)).setPosition(x,0,0));
    base.setColorAt(i,new Color(i/5,.6,.35));
  }
  const original=instances(base);
  const data=base.instanceMatrix.array.slice();
  const colors=base.instanceColor.array.slice();
  const camera=new Vector3();
  const lod=new CoastDetail(base,detail);
  lod.update(camera);
  const near=group.getObjectByName('near-rock');
  assert.ok(near?.isInstancedMesh);
  const check=(x,y,indices)=>{
    lod.update(camera.set(x,y,0));
    const byX=(a,b)=>a[12]-b[12];
    assert.deepEqual(instances(near).sort(byX),indices.map(i=>original[i]));
    assert.deepEqual(instances(base).sort(byX),original.filter((_,i)=>!indices.includes(i)));
    assert.equal(near.visible,indices.length>0);
    for(const mesh of [base,near])for(const [i,row] of instances(mesh).entries()){
      const src=original.findIndex(m=>m[12]===row[12]);
      assert.deepEqual(mesh.instanceColor.array.slice(3*i,3*i+3),colors.slice(3*src,3*src+3));
      assert.ok(mesh.boundingSphere.containsPoint(new Vector3(row[12],0,0)));
    }
  };
  check(0,0,[0,1]); // 150 m enters, 165 m starts far
  check(-30,0,[0,1]); // 180 m remains near
  check(-60,0,[0]);
  check(-15,0,[0]); // 165 m stays far on approach
  check(300,0,[1,2,3,4]);
  check(300,210,[]);
  check(0,0,[0,1]);
  base.visible=false;
  lod.update(camera);
  assert.equal(near.visible,false);
  base.visible=true;
  lod.update(camera);
  assert.equal(near.visible,true);
  lod.dispose();
  lod.dispose();
  assert.deepEqual(group.children,[base]);
  assert.equal(base.count,original.length);
  assert.deepEqual(base.instanceMatrix.array,data);
  assert.deepEqual(base.instanceColor.array,colors);
});

test('bundled coastline GLB loads with untransformed geometry in PacificWorld units',async()=>{
  const file=await readFile(new URL('../src/world/coast.glb',import.meta.url));
  assert.ok(file.byteLength<256*1024,'coastal detail must stay compact');
  const buffer=file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength);
  const {scene}=await new Promise((resolve,reject)=>new GLTFLoader().parse(buffer,'',resolve,reject));
  scene.updateMatrixWorld(true);
  const meshes=[];
  scene.traverse(object=>{if(object.isMesh)meshes.push(object);});
  assert.deepEqual(meshes.map(m=>m.name).sort(),['frond','rock','trunk']);
  for(const {name,matrixWorld,geometry:g} of meshes){
    assert.ok(matrixWorld.equals(new Matrix4()),name+' requires a baked transform');
    const {position,normal,color}=g.attributes;
    assert.ok(position.count>0 && normal.count===position.count && color.count===position.count,name);
    for(const attr of [position,normal,color]){
      assert.ok(attr.itemSize>=3 && attr.array.every(Number.isFinite),name+' malformed attribute');
    }
    const v=new Vector3();
    for(let i=0;i<normal.count;i++){
      assert.ok(Math.abs(v.fromBufferAttribute(normal,i).length()-1)<.02,name+' invalid normal '+i);
    }
    if(g.index)assert.ok(g.index.array.every(i=>i<position.count),name+' index range');
    g.computeBoundingBox();
    const {min,max}=g.boundingBox;
    if(name==='rock'){
      for(const axis of ['x','y','z'])assert.ok(min[axis]<-.5 && max[axis]>.5 && min[axis]>-1.2 && max[axis]<1.2);
    }else if(name==='trunk'){
      assert.ok(Math.abs(min.y)<.25 && Math.abs(max.y-9)<.25,'foot and crown anchor');
    }else{
      assert.ok(Math.abs(min.z)<.1 && Math.abs(max.z-6.2)<.2,'frond grows along positive Z');
    }
  }
});
