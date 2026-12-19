import assert from 'node:assert/strict';
import test from 'node:test';
import {Box3,Color,Scene,Vector3} from 'three';
import {FormationPlane} from '../src/entities/FormationPlane.ts';
import {FallingAircraft} from '../src/game/Breakup.ts';

// Count main-pass geometry submissions. The body and both spinning props
// share one opaque material, with one extra mesh during separation.
function inspect(plane){
  const meshes=[];
  plane.root.traverse(node=>{if(node.isMesh)meshes.push(node);});
  if(plane.debris)meshes.push(plane.debris);
  assert.equal(meshes.length,plane.debris?4:3);
  let vertices=0,triangles=0;
  const point=new Vector3();
  for(const {geometry:g,material} of meshes){
    assert.equal(material,meshes[0].material);
    assert.ok(material.vertexColors && !material.transparent && !material.map);
    const {position,normal,color}=g.attributes;
    assert.equal(color.count,position.count);
    assert.equal(normal.count,position.count);
    assert.ok(normal.array.every(Number.isFinite));
    assert.ok(color.array.every(x=>x>=0 && x<=1));
    assert.ok(g.index.array.every(i=>i<position.count));
    assert.equal(g.index.count%3,0);
    const sphere=g.boundingSphere;
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i);
      assert.ok(point.distanceTo(sphere.center)<=sphere.radius+1e-5,'local culling bounds');
    }
    vertices+=position.count;
    triangles+=g.index.count/3;
  }
  assert.ok(vertices<=3500 && triangles<=4400,`${vertices} vertices, ${triangles} triangles`);
  return {vertices,triangles};
}

function markings(mesh){
  const {color,position}=mesh.geometry.attributes;
  const tint=new Color(),point=new Vector3(),result=[];
  mesh.updateWorldMatrix(true,false);
  for(let i=0;i<color.count;i++){
    const hex=tint.fromBufferAttribute(color,i).getHex();
    if(![0xedf2f7,0x152c4e,0xe8a838,0xff4231,0x46f299].includes(hex))continue;
    point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
    result.push([hex,...point.toArray().map(v=>Math.round(v*1000))].join(','));
  }
  return result.sort();
}

test('Remote Catalina fleet shares one stock skin and prop geometry within the three-draw budget',()=>{
  const stock=new FormationPlane();
  inspect(stock);
  const [body,left,right]=stock.root.children;
  assert.equal(left.geometry,right.geometry);
  for(let i=1;i<15;i++){
    const peer=new FormationPlane();
    peer.update(.05,1);
    assert.notEqual(peer.root.children[1].rotation.z,left.rotation.z);
    for(const [k,m] of peer.root.children.entries()){
      assert.equal(m.geometry,stock.root.children[k].geometry);
      assert.equal(m.material,body.material);
    }
  }
  const bounds=new Box3().setFromObject(body,true);
  assert.ok(bounds.min.distanceTo(new Vector3(-13.7,-1.33,-9.6))<.1);
  assert.ok(bounds.max.distanceTo(new Vector3(13.7,5.79,9.3))<.1);
  const marks=markings(body);
  for(const sign of [-1,1]){
    const wing=marks.map(m=>m.split(',').map(Number)).filter(([,x])=>sign*x>6750);
    for(const color of [0xedf2f7,0x152c4e,0xe8a838,sign<0?0xff4231:0x46f299])
      assert.ok(wing.some(([hex])=>hex===color),'missing wing marking '+color.toString(16));
  }
});

for(const [name,section] of [['port wing',-1],['starboard wing',1],['tail',2]]){
  test('Catalina '+name+' carries its paint through separation without disposing shared resources',t=>{
    const scene=new Scene(),stock=new FormationPlane();
    const [body,prop]=stock.root.children;
    const fall=new FallingAircraft([1,section,0,0,0,0,0,0,1,0,0,-70],scene);
    const {root,debris}=fall.plane,remaining=root.children[0];
    assert.deepEqual(inspect(fall.plane),inspect(stock));
    assert.equal(remaining.material,body.material);
    assert.equal(root.children[1].geometry,prop.geometry);
    assert.equal(root.children[2].geometry,prop.geometry);
    assert.notEqual(remaining.geometry,body.geometry);
    const panel=new Box3().setFromObject(debris,true);
    if(section===2)assert.ok(panel.min.z>6 && panel.max.y>5.7);
    else assert.ok(section<0?panel.max.x<=-6.74:panel.min.x>=6.74);
    const reassembled=panel.union(new Box3().setFromObject(remaining,true));
    const bounds=new Box3().setFromObject(body,true);
    assert.ok(bounds.min.distanceTo(reassembled.min)<1e-5 && bounds.max.distanceTo(reassembled.max)<1e-5);
    const marks=markings(debris);
    assert.ok(marks.length>0);
    assert.deepEqual([...marks,...markings(remaining)].sort(),markings(body));

    const disposed=[];
    for(const resource of [body.material,body.geometry,prop.geometry,remaining.geometry,debris.geometry]){
      const record=()=>disposed.push(resource);
      resource.addEventListener('dispose',record);
      t.after(()=>resource.removeEventListener('dispose',record));
    }
    fall.dispose();
    assert.equal(scene.children.length,0);
    assert.equal(disposed.length,2);
    assert.ok(disposed.includes(remaining.geometry) && disposed.includes(debris.geometry));
    assert.equal(new FormationPlane().root.children[0].geometry,body.geometry);
  });
}
