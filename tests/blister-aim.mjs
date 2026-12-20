import assert from 'node:assert/strict';
import test from 'node:test';
import {Euler,PerspectiveCamera,Quaternion,Vector3} from 'three';
import {BlisterAim,blisterBlocked,blisterLength,blisterMuzzle,blisterOrigin} from '../src/game/BlisterAim.ts';
import {interceptCue,sightDirection} from '../src/game/GunSight.ts';
import {CameraRig} from '../src/graphics/CameraRig.ts';

const position=new Vector3(83,421,-320);
const attitude=new Quaternion().setFromEuler(new Euler(.31,-1.27,.81,'YXZ'));

function gunner(aspect,side,aimX=0,aimY=0){
  const camera=new PerspectiveCamera(60,aspect,.22,30000);
  const rig=new CameraRig();
  rig.setMode('blister_gunner');
  rig.update(camera,1/60,{position,quaternion:attitude,speed:63,gForce:1,blisterSide:side,aimX,aimY});
  camera.updateMatrixWorld();
  return camera;
}

test('waist muzzle follows aircraft bank and stays ahead of the corresponding blister eye',()=>{
  const out=new Vector3();
  for(const side of [-1,1]){
    const tip=new Vector3(3.41*side,.45,2.75);
    assert.equal(blisterMuzzle(side,out),out);
    assert.ok(out.distanceTo(tip)<1e-9);
    assert.equal(blisterOrigin(position,attitude,out,side),out);
    assert.ok(out.distanceTo(tip.applyQuaternion(attitude).add(position))<1e-9);
    const camera=gunner(16/9,side);
    assert.ok(out.distanceTo(camera.position)<1);
    assert.ok(out.clone().applyMatrix4(camera.matrixWorldInverse).z< -camera.near);
  }
  assert.deepEqual(blisterOrigin(position,attitude,out),blisterOrigin(position,attitude,new Vector3(),1));
});

test('cursor convergence and the reciprocal lead cue use the same launch point',()=>{
  for(const side of [-1,1])for(const aspect of [16/9,915/360,412/915]){
    const camera=gunner(aspect,side,.17,-.11);
    const aim=new BlisterAim();
    aim.update(camera,position,attitude,.585,.555,side);
    const {muzzle,direction}=aim;
    assert.equal(aim.blocked,false);
    assert.ok(direction.distanceTo(sightDirection(camera,muzzle,.585,.555))<1e-9);
    assert.equal(blisterBlocked(direction,attitude,side),false);
    const goal=new Vector3(.17,-.11,.5).unproject(camera).sub(camera.position).setLength(250).add(camera.position);
    assert.ok(goal.clone().sub(muzzle).normalize().distanceTo(direction)<1e-9);
    for(const range of [20,250,890]){
      const hit=muzzle.clone().addScaledVector(direction,range);
      assert.ok(aim.allows(hit,attitude));
      const cue=interceptCue(camera.position,aim.pivot,hit).project(camera);
      assert.ok(Math.abs(cue.x-.17)<1e-8 && Math.abs(cue.y+.11)<1e-8);
    }
  }
});

test('rapid reversals keep both tips clear of the blister and every permitted shot on the moving reticle',()=>{
  for(const side of [-1,1])for(const aspect of [16/9,915/360,412/915]){
    const camera=new PerspectiveCamera(60,aspect,.22,30000);
    const rig=new CameraRig(),aim=new BlisterAim();
    rig.setMode('blister_gunner');
    let open=0,blocked=0;
    for(const input of [-1,1,-1,1,0]){
      const aimX=side*input,aimY=-.96*input;
      const x=Math.max(.05,Math.min(.95,.5+.5*aimX)),y=Math.max(.05,Math.min(.95,.5-.5*aimY));
      for(let frame=0;frame<36;frame++){
        rig.update(camera,1/60,{position,quaternion:attitude,speed:75,gForce:1,blisterSide:side,aimX,aimY});
        camera.updateMatrixWorld();
        aim.update(camera,position,attitude,x,y,side);
        const {muzzle,pivot,direction,local}=aim;
        const desired=sightDirection(camera,pivot,x,y);
        assert.ok(Math.abs(pivot.distanceTo(muzzle)-blisterLength)<1e-9);
        assert.ok(Math.abs(local.length()-1)<1e-9 && side*local.x>=.15-1e-9);
        assert.ok(local.clone().applyQuaternion(attitude).distanceTo(direction)<1e-9);
        // Even the more inboard barrel (14 cm offset, 44 mm muzzle collar)
        // clears the outermost canopy rib by a positive margin.
        assert.ok(2.55+side*local.x*blisterLength-.14-.044>1.44+.92+.032);
        assert.equal(aim.blocked,blisterBlocked(desired,attitude,side));
        assert.equal(aim.allows(pivot.clone().addScaledVector(desired,200),attitude),!aim.blocked);
        if(aim.blocked)blocked++;
        else {
          open++;
          assert.ok(direction.distanceTo(sightDirection(camera,muzzle,x,y))<1e-8);
        }
      }
    }
    assert.ok(open>0);
    if(aspect>2)assert.ok(blocked>0);
  }
});

test('a clean S24 reticle cannot acquire a predicted lead in the blocked arc',()=>{
  const camera=gunner(915/360,1,-.56);
  const aim=new BlisterAim();
  aim.update(camera,position,attitude,.22,.5);
  assert.equal(aim.blocked,false);
  const offArc=sightDirection(camera,aim.pivot,.1,.5).multiplyScalar(250).add(aim.pivot);
  assert.equal(aim.allows(offArc,attitude),false);
});

test('limit rejects inward, grazing and invalid rays including wide-screen corner aim',()=>{
  for(const side of [-1,1]){
    const blocked=v=>blisterBlocked(v.applyQuaternion(attitude),attitude,side);
    assert.ok(blocked(new Vector3(-side,0,0)));
    assert.ok(blocked(new Vector3(.14*side,0,-1)));
    assert.ok(!blocked(new Vector3(16*side,0,-100)));
    assert.ok(blocked(new Vector3()));
    assert.ok(blocked(new Vector3(NaN,0,0)));
    const camera=gunner(915/360,side,-side,1);
    const muzzle=blisterOrigin(position,attitude,new Vector3(),side);
    const corner=sightDirection(camera,muzzle,side===1 ? .05 : .95,.05);
    assert.ok(blisterBlocked(corner,attitude,side));
  }
});
