import assert from 'node:assert/strict';
import test from 'node:test';
import {Quaternion,Vector3} from 'three';
import {GearContact} from '../src/graphics/GearContact.ts';
import {course,runwayPosition} from '../src/world/Tasman.ts';

const vertical=new Vector3(0,1,0);
const aligned=new Quaternion().setFromAxisAngle(vertical,course);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);

test('one depth-tested batch follows all four Motueka surface heights and the runway rotation',()=>{
  const {mesh}=new GearContact();
  assert.ok(!mesh.visible && mesh.material.transparent && mesh.material.depthTest && !mesh.material.depthWrite);
  assert.equal(mesh.geometry.index.count,24);
  mesh.updateMatrixWorld();
  const pos=mesh.geometry.attributes.position;
  const surfaces=[[-5,0,145,881,.02],[-32,0,30,733,.042],[43,45,55,280,.048],[0,15,12,811,.069]];
  surfaces.forEach(([cross,z,w,l,top],i)=>{
    for(const end of [0,3]){
      const sign=end===0?-1:1;
      const expected=runwayPosition(cross+sign*w/2,-z-sign*l/2,11+top+.003);
      const point=new Vector3().fromBufferAttribute(pos,i*4+end).applyMatrix4(mesh.matrixWorld);
      close(expected.distanceTo(point),0);
    }
  });
});

test('each aircraft uses its own main and nose or tail tyre coordinates, with no gear on the Catalina',()=>{
  const field=new GearContact(),u=field.mesh.material.uniforms;
  for(const [model,x,z,end] of [
    ['cessna',1.22,.62,-1.89],['mitchell',3.45,.28,-5.55],
    ['spitfire',.95,-.92,4.28],['zero',1.73,-.92,4.41],
    ['corsair',2.04,-1.16,4.96],['mustang',1.73,-.92,4.41],
  ]){
    for(const cross of [0,-32,43]){
      field.update(model,runwayPosition(cross,-80,model==='mitchell'?13.35:12.5),aligned,1);
      assert.ok(field.mesh.visible);
      close(u.origin.value.x,cross);close(u.origin.value.y,80);
      close(u.across.value.x,1);close(u.across.value.y,0);
      const [left,right,third,belly]=u.patches.value;
      close(left.x,-x);close(right.x,x);close(right.y,z);close(left.y,z);
      close(third.x,0);close(third.y,end);
      assert.ok(left.w===right.w && left.w>belly.w && belly.w>0);
    }
  }
  field.update('catalina',runwayPosition(0,0,12.5),aligned,1);
  assert.ok(!field.mesh.visible);
});

test('bank and turn lift the higher wheel shadow and carry the tracks with the aircraft',()=>{
  const field=new GearContact();
  const turn=aligned.clone().multiply(new Quaternion().setFromAxisAngle(vertical,Math.PI/2));
  const bank=turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(0,0,1),.22));
  field.update('mitchell',runwayPosition(0,0,13.35),bank,1);
  const u=field.mesh.material.uniforms;
  close(u.across.value.x,0);close(u.across.value.y,-1);
  const [left,right]=u.patches.value;
  assert.ok(left.w>right.w && right.w>0);
});

test('gear retraction and liftoff fade independently, leaving no draws off the field',()=>{
  const field=new GearContact();
  const sample=(height,gear=1,cross=0,along=0)=>{
    field.update('cessna',runwayPosition(cross,along,12.5+height),aligned,gear);
    return field.mesh.material.uniforms.patches.value[0].w;
  };
  const parked=sample(0);
  assert.ok(sample(.7)<parked);
  assert.ok(sample(0,.9)<parked);
  assert.equal(sample(2),0);
  assert.ok(field.mesh.visible);
  for(const args of [[3.6],[0,0],[0,1,250],[0,1,0,500],[800]]){
    sample(...args);
    assert.ok(!field.mesh.visible);
  }
});
