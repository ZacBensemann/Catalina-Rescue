import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {interceptSeconds,sightDirection} from '../src/game/GunSight.ts';

const origin=new Vector3(13,5,-90);
const target=origin.clone().add(new Vector3(300,0,0));

test('Lead time accounts for approaching, receding and crossing targets',()=>{
  for(const v of [0,-50,50]){
    assert.equal(interceptSeconds(origin,target,new Vector3(v,0,0),250,2.3),300/(250-v));
  }
  const crossing=new Vector3(0,90,120);
  const t=interceptSeconds(origin,target,crossing,250,2.3);
  assert.equal(t,1.5);
  assert.equal(origin.distanceTo(target.clone().addScaledVector(crossing,t)),250*t);
});

test('Lead uses the earliest intercept including at equal projectile and target speeds',()=>{
  for(const v of [-250,-250.000001,-350]){
    const t=interceptSeconds(origin,target,new Vector3(v,0,0),250,2.3);
    assert.ok(Math.abs(t-300/(250-v))<1e-10);
  }
  for(const v of [new Vector3(250,0,0),new Vector3(310,0,0),new Vector3(0,300,0)]){
    assert.equal(interceptSeconds(origin,target,v,250,2.3),undefined);
  }
});

test('No lead marker when the projectile would expire before collision',()=>{
  const still=new Vector3();
  assert.equal(interceptSeconds(origin,target,still,250,1.2),undefined);
  assert.equal(interceptSeconds(origin,target,still,250,1),undefined);
  assert.equal(interceptSeconds(origin,target,still,0,3),undefined);
});

test('Offset gun barrels converge at the displayed sight in landscape and portrait',()=>{
  for(const aspect of [16/9,9/16]){
    const camera=new PerspectiveCamera(62,aspect,.2,5000);
    camera.position.set(127,72,-330);
    camera.rotation.set(.25,-1.4,.52);
    camera.updateMatrixWorld();
    for(const [x,y] of [[.5,.5],[.05,.95],[.82,.15]]){
      const point=new Vector3(2*x-1,1-2*y,0).unproject(camera)
        .sub(camera.position).normalize().multiplyScalar(250).add(camera.position);
      for(const barrel of [-2.34,2.34]){
        const muzzle=new Vector3(barrel,1,-7).applyMatrix4(camera.matrixWorld);
        const dir=sightDirection(camera,muzzle,x,y);
        assert.ok(Math.abs(dir.length()-1)<1e-10);
        const hit=muzzle.clone().addScaledVector(dir,muzzle.distanceTo(point));
        assert.ok(hit.distanceTo(point)<1e-8);
        const ndc=hit.project(camera);
        assert.ok(Math.abs((ndc.x+1)*.5-x)<1e-9);
        assert.ok(Math.abs((1-ndc.y)*.5-y)<1e-9);
      }
    }
  }
});
