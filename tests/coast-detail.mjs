import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {BoxGeometry,Color,Group,InstancedMesh,Matrix4,Mesh,MeshStandardMaterial,Vector3} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {CoastDetail} from '../src/world/CoastDetail.ts';
import {addCanopyLayers,loadCoastModels} from '../src/world/CoastModels.ts';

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

test('only dense island palms and rocks switch at 85 m and stay detailed through 105 m',async t=>{
  const file=await readFile(new URL('../src/world/coast.glb',import.meta.url));
  const buffer=file.buffer.slice(file.byteOffset,file.byteOffset+file.length);
  t.mock.method(GLTFLoader.prototype,'loadAsync',function(){return this.parseAsync(buffer,'');});
  for(const map of ['coral','lagoon','spires','reach','fjord','rift']){
    const group=new Group();
    new Group().add(group);
    const keys=['trunk','frond','rock','canopy'];
    for(const key of keys){
      const base=new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial(),1);
      base.name='coast-'+key;
      group.add(base);
    }
    const layers=await loadCoastModels(group,{bind(){}},map);
    const dense=map==='coral'||map==='lagoon';
    for(const [x,close] of [[95,false],[85,true],[95,true],[105,true],[115,false],[95,false]]){
      for(const layer of layers)layer.update(new Vector3(x,0,0));
      for(const key of keys){
        const expected=dense && key!=='canopy'?Number(close):1;
        assert.equal(group.getObjectByName('near-'+key).count,expected,map+' '+key+' at '+x);
        assert.equal(group.getObjectByName('coast-'+key).count,1-expected);
      }
    }
    for(const layer of layers)layer.dispose();
  }
});

test('mission crowns reuse island detail and retain each tree and tint across sparse swaps',()=>{
  const group=new Group(),layers=[];
  const island=new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial(),1);
  island.name='coast-canopy';
  island.setMatrixAt(0,new Matrix4());
  const range=new InstancedMesh(island.geometry,island.material,1024);
  range.name='range-canopy';
  group.add(island,range);
  for(let i=0;i<range.count;i++){
    range.setMatrixAt(i,new Matrix4().makeRotationY(i*.3).setPosition(i%32*51,0,Math.floor(i/32)*51));
    range.setColorAt(i,new Color(i/1024,.67,.9));
  }
  const original=instances(range),colors=range.instanceColor.array.slice();
  let bindings=0;
  addCanopyLayers(group,{bind(){bindings++;}},'fjord',layers);
  const near=group.getObjectByName('near-range-canopy'),local=group.getObjectByName('near-canopy');
  assert.equal(bindings,1);
  assert.equal(layers.length,2);
  assert.equal(near.geometry,local.geometry);
  assert.equal(near.material,local.material);
  assert.equal(near.instanceMatrix.count,64);
  for(const [x,y,z] of [[0,0,0],[850,0,910],[1581,0,1581],[1570,0,1410],[700,300,800],[0,0,0]]){
    const eye=new Vector3(x,y,z);
    for(const layer of layers)layer.update(eye);
    assert.equal(near.visible,y===0);
    assert.equal(range.count+near.count,1024);
    const seen=new Set();
    for(const mesh of [range,near])for(const [slot,row] of instances(mesh).entries()){
      const id=(row[12]+32*row[14])/51;
      assert.deepEqual(row,original[id]);
      assert.equal(mesh.instanceColor.array[3*slot],colors[3*id]);
      const d=Math.hypot(row[12]-x,y,row[14]-z);
      assert.ok(mesh===near?d<=180:d>150);
      seen.add(id);
    }
    assert.equal(seen.size,1024);
    assert.ok(range.instanceMatrix.updateRanges.length<=128);
    range.instanceMatrix.clearUpdateRanges();
    range.instanceColor.clearUpdateRanges();
  }
  for(const layer of layers)layer.dispose();
  assert.deepEqual(group.children,[island,range]);
  assert.deepEqual(instances(range),original);
  assert.deepEqual(range.instanceColor.array,colors);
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
