import test from 'node:test';
import assert from 'node:assert/strict';
import {DoubleSide,Quaternion,Scene,Vector3} from 'three';
import {LandPlane} from '../src/entities/LandPlane.ts';

// Before the Tasman detail pass, with the engine running and gear extended.
// Each tuple is triangles, colour-pass submissions, distinct materials.
const baseline={
  cessna:{
    exterior:[13644,33,15],cabin:[8516,14,8],cockpit:[21108,40,18],
    remote:[12004,27,14],remoteAll:[12556,29,15]
  },
  spitfire:{
    exterior:[16620,47,24],cabin:[11610,19,11],cockpit:[26542,59,30],
    remote:[14740,43,22],remoteAll:[15568,45,23]
  }
};

function mockCanvas(t){
  const gradient=()=>({addColorStop(){}});
  const context=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient},
    {get:(object,key)=>object[key]??(()=>{})});
  globalThis.document={createElement(tag){
    assert.equal(tag,'canvas');
    return {getContext:()=>context};
  }};
  t.after(()=>{delete globalThis.document;});
}

function sync(plane,cockpit){
  plane.sync(new Vector3(),new Quaternion(),1/60,.5,true,cockpit,false,135,310,1);
  plane.root.updateMatrixWorld(true);
}

function checkGeometry(root){
  root.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const geometry=mesh.geometry;
    assert.ok(mesh.matrixWorld.elements.every(Number.isFinite),'invalid world transform');
    const size=geometry.attributes.position.count;
    assert.ok(size>0);
    for(const [name,attribute] of Object.entries(geometry.attributes)){
      assert.ok(attribute.array.every(Number.isFinite),'invalid '+name);
    }
    if(geometry.index)assert.ok(geometry.index.array.every(i=>i<size),'out of range vertex');
    assert.equal((geometry.index?.count??size)%3,0);
  });
}

// Match Three's transparent double-sided rendering. These are submissions
// before camera frustum culling, without shadows or scene post-processing.
function budget(root,includeHidden=false){
  let triangles=0,draws=0;
  const materials=new Set();
  function count(material,vertices){
    if(!includeHidden && !material.visible)return;
    triangles+=vertices/3;
    draws+=material.transparent && material.side===DoubleSide && !material.forceSinglePass?2:1;
    materials.add(material);
  }
  root[includeHidden?'traverse':'traverseVisible'](mesh=>{
    if(!mesh.isMesh)return;
    const geometry=mesh.geometry;
    if(Array.isArray(mesh.material)){
      for(const group of geometry.groups)count(mesh.material[group.materialIndex],group.count);
    }else count(mesh.material,geometry.index?.count??geometry.attributes.position.count);
  });
  return [triangles,draws,materials.size];
}

function within(label,actual,prior,allowance){
  assert.ok(actual[0]<=prior[0]+allowance,label+' triangles '+actual[0]);
  assert.ok(actual[1]<=prior[1],label+' draws '+actual[1]);
  assert.ok(actual[2]<=prior[2],label+' materials '+actual[2]);
}

for(const [model,prior] of Object.entries(baseline)){
  test(model+' detail stays within the original draw and material budgets',t=>{
    mockCanvas(t);
    const plane=new LandPlane(new Scene(),model,true);
    sync(plane,false);
    checkGeometry(plane.root);
    const exterior=budget(plane.root);
    within('exterior',exterior,prior.exterior,2000);
    sync(plane,true);
    assert.equal(plane.cockpitGroup.visible,true);
    within('cabin',budget(plane.cockpitGroup),prior.cabin,1400);
    within('cockpit view',budget(plane.root),prior.cockpit,3400);
    sync(plane,false);
    assert.equal(plane.cockpitGroup.visible,false);
    assert.deepEqual(budget(plane.root),exterior);
  });

  test(model+' remote template retains its original geometry count and no detailed cabin',t=>{
    mockCanvas(t);
    const plane=new LandPlane(new Scene(),model,false);
    sync(plane,false);
    checkGeometry(plane.root);
    assert.deepEqual(budget(plane.cockpitGroup,true),[0,0,0]);
    assert.deepEqual(budget(plane.root,true),prior.remoteAll);
    assert.deepEqual(budget(plane.root),prior.remote);
  });
}
