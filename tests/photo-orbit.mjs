import assert from 'node:assert/strict';
import test from 'node:test';
import {Euler, PerspectiveCamera, Quaternion, Vector3} from 'three';
import {PhotoOrbit} from '../src/graphics/PhotoOrbit.ts';

// Outermost representative points measured on the actual airframes:
// half-span, wing height, wing Z, nose Z, fin height, tail Z.
const fleet={
  catalina:[13.7,3.2,-1.1,-10.7,5.9,10.1],
  cessna:[5.5,1.4,.35,-2.9,1.9,5.3],
  corsair:[6.3,.15,0,-4.2,2.1,5.9],
  spitfire:[5.6,.2,-.2,-3.9,1.9,5.3],
  zero:[6,.2,-.2,-3.9,1.9,5.3],
  mustang:[5.7,.2,-.55,-4.3,2,5.4],
  mitchell:[10.4,.5,.35,-8.4,2.7,8.1],
};
const center=new Vector3(120,320,-401);
const camera=()=>new PerspectiveCamera(64,16/9,.22,50000);
const ocean=()=>0;
const snapshot=c=>[...c.matrixWorld.elements,...c.projectionMatrix.elements];

test('All seven airframes fit after aspect changes, even with bank, pitch and camera roll',()=>{
  for(const [model,[half,y,z,nose,h,tail]] of Object.entries(fleet)){
    for(const attitude of [new Quaternion(),new Quaternion().setFromEuler(new Euler(.75,1.4,1.18,'YXZ')),
      new Quaternion().setFromEuler(new Euler(Math.PI/2,1,Math.PI))]){
      const c=camera(),orbit=new PhotoOrbit(c,center,attitude,model,ocean);
      for(const aspect of [16/9,915/360,360/915,1]){
        c.aspect=aspect;
        orbit.reset();
        for(let i=0;i<12;i++){
          orbit.update();
          const fin=model==='mitchell'?3.4:0;
          const outline=[[half,y,z],[-half,y,z],[0,0,nose],[fin,h,tail],[-fin,h,tail]];
          const points=outline.map(p=>new Vector3(...p).applyQuaternion(attitude).add(center).project(c));
          const extent=Math.max(...points.flatMap(p=>[Math.abs(p.x),Math.abs(p.y)]));
          assert.ok(extent<1 && points.every(p=>p.z>0 && p.z<1),model+' '+aspect+' '+i);
          if(i===0 && attitude.w===1)assert.ok(extent>.57,model+' too small');
          orbit.rotate(.59,Math.cos(i)*.75);
          orbit.roll(.21);
        }
      }
    }
  }
});

test('Independent orbit, elevation, tilt and zoom are reversible; reset preserves the paused pose',()=>{
  const c=camera(),position=center.clone(),attitude=new Quaternion();
  const orbit=new PhotoOrbit(c,position,attitude,'corsair',ocean);
  orbit.update();
  const start=snapshot(c),eye=c.position.clone();
  assert.ok(eye.x<center.x && eye.y>center.y && eye.z<center.z);
  const right=new Vector3(1,0,0).applyQuaternion(c.quaternion);
  orbit.rotate(.2,.1);
  orbit.update();
  assert.ok(c.position.y>eye.y && c.position.clone().sub(eye).dot(right)>0);
  const rotated=c.position.clone(),q=c.quaternion.clone();
  orbit.roll(.4);
  orbit.update();
  assert.ok(rotated.equals(c.position) && q.angleTo(c.quaternion)>.3);
  orbit.zoom(2);
  orbit.update();
  assert.ok(c.position.distanceTo(center)<eye.distanceTo(center));
  orbit.zoom(1e10);
  orbit.update();
  assert.ok(c.position.distanceTo(center)>6.5);
  assert.ok(snapshot(c).every(Number.isFinite));
  assert.ok(position.equals(center) && attitude.equals(new Quaternion()));
  position.set(0,0,0);
  attitude.setFromEuler(new Euler(1,2,3));
  orbit.reset();
  orbit.rotate(NaN,Infinity);
  orbit.zoom(-1);
  orbit.roll(Infinity);
  orbit.update();
  assert.deepEqual(snapshot(c),start);
});

test('Low orbits stay clear of hills, parked wings and water without changing clip planes',()=>{
  const c=camera(),at=new Vector3(0,1.5,0);
  for(const surface of [(x,z)=>Math.max(-2,x*.6-z*.27),()=>-20,()=>NaN]){
    const orbit=new PhotoOrbit(c,at,new Quaternion(),'cessna',surface);
    orbit.rotate(0,-Math.PI);
    orbit.zoom(4);
    for(let i=0;i<64;i++){
      orbit.rotate(.1,0);
      orbit.update();
      const {x,y,z}=c.position;
      assert.ok(y>=Math.max(0,surface(x,z)||0)+1.39);
      assert.ok(c.position.distanceTo(at)>5.7);
      assert.ok(snapshot(c).every(Number.isFinite));
      assert.equal(c.near,.22);
      assert.equal(c.far,50000);
    }
  }
});
