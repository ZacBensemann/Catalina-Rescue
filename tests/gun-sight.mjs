import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {arenaIntercept,interceptCue,interceptSeconds,sightDirection} from '../src/game/GunSight.ts';

const origin=new Vector3(13,5,-90);
const target=origin.clone().add(new Vector3(300,0,0));

test('Arena sight includes bounded round-trip transit before the referee starts a bullet',()=>{
  const before=target.clone(),v=new Vector3(0,0,100),out=new Vector3();
  for(const ms of [0,50,100,150,300,-1,NaN]){
    const point=arenaIntercept(origin,target,v,ms,out);
    const flight=origin.distanceTo(point)/250;
    const lag=ms>0?Math.min(ms,150)/1000:0;
    assert.ok(point.distanceTo(before.clone().addScaledVector(v,lag+flight))<1e-6);
    assert.deepEqual(target,before);
    assert.equal(v.z,100);
  }
  const closingLimit=new Vector3(166,0,0);
  assert.ok(arenaIntercept(origin,target,closingLimit,0,out));
  assert.equal(arenaIntercept(origin,target,closingLimit,150,out),undefined);
});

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

test('Aiming at the projected lead cue intercepts a crossing aircraft beyond and inside convergence',()=>{
  const speed=250;
  for(const aspect of [16/9,9/16,915/360]){
    const camera=new PerspectiveCamera(62,aspect,.2,5000);
    camera.position.set(-386,540,791);
    camera.rotation.set(-.18,1.32,-.73);
    camera.updateMatrixWorld();
    const eye=camera.getWorldPosition(new Vector3());
    const velocity=new Vector3(45,12,-20).applyQuaternion(camera.quaternion);
    for(const depth of [45,250,680]){
      const aircraft=new Vector3(.05*depth,-.04*depth,-depth).applyMatrix4(camera.matrixWorld);
      for(const barrel of [-2.34,2.34]){
        const muzzle=new Vector3(barrel,-1.1,-7).applyMatrix4(camera.matrixWorld);
        const time=interceptSeconds(muzzle,aircraft,velocity,speed,3.6);
        assert.ok(time>0 && time<3.6);
        const hit=aircraft.clone().addScaledVector(velocity,time);
        const cue=interceptCue(eye,muzzle,hit);
        assert.ok(Math.abs(cue.distanceTo(eye)-250)<1e-8);

        // Use the HUD's top-left screen coordinates, then fire through that
        // pixel using the gameplay sight. A direct projection of the target
        // misses at these ranges because the barrel is offset from the eye.
        const ndc=cue.clone().project(camera);
        const x=(ndc.x+1)/2, y=(1-ndc.y)/2;
        assert.ok(x>0 && x<1 && y>0 && y<1);
        const shot=sightDirection(camera,muzzle,x,y);
        const impact=muzzle.clone().addScaledVector(shot,speed*time);
        const expected=aircraft.clone().addScaledVector(velocity,time);
        assert.ok(impact.distanceTo(expected)<1e-7,
          'Lead mismatch at depth '+depth+', barrel '+barrel+', aspect '+aspect);
      }
    }
  }
});
