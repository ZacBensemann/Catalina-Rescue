import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,PerspectiveCamera,Quaternion,Raycaster,Vector2,Vector3} from 'three';
import {BlisterAim,blisterLength} from '../src/game/BlisterAim.ts';
import {sightDirection} from '../src/game/GunSight.ts';
import {createBlisterGuns} from '../src/graphics/BlisterGuns.ts';
import {CameraRig} from '../src/graphics/CameraRig.ts';

for(const side of [-1,1])test((side>0?'Starboard':'Port')+' waist assembly seats both bores below the sight',()=>{
  const mesh=createBlisterGuns(side);
  assert.ok(mesh.isMesh && mesh.children.length===(side>0?1:0) && !Array.isArray(mesh.material));
  assert.ok([mesh,...mesh.children].reduce((n,m)=>n+m.geometry.index.count/3,0)<2300);
  assert.equal(mesh.geometry.attributes.position.count,mesh.geometry.attributes.color.count);
  const position=new Vector3(16,345,-19);
  const quaternion=new Quaternion().setFromAxisAngle(new Vector3(1,2,3).normalize(),.44);
  mesh.position.add(new Vector3(side*1.44,.46,2.75)).applyQuaternion(quaternion).add(position);
  mesh.quaternion.premultiply(quaternion);
  mesh.updateMatrixWorld();
  const origin=new Vector3(side*3.41,.49,2.75).applyQuaternion(quaternion).add(position);
  const forward=new Vector3(1,0,0).applyQuaternion(mesh.quaternion);
  const midpoint=new Vector3();
  for(const z of [-.14,.14]){
    const tip=new Vector3(0,0,z).applyMatrix4(mesh.matrixWorld);
    midpoint.addScaledVector(tip,.5);
    const ray=new Raycaster(tip.clone().addScaledVector(forward,.1),forward.clone().negate());
    // Sight down the bore from outside. The cap must be recessed past the lip.
    assert.ok(Math.abs(ray.intersectObject(mesh)[0].distance-.125)<.001);
  }
  assert.ok(midpoint.distanceTo(origin)<1e-6);

  for(const aspect of [16/9,915/360,360/915]){
    const camera=new PerspectiveCamera(64,aspect,.22,4600);
    const rig=new CameraRig();
    rig.setMode('blister_gunner');
    rig.update(camera,1/60,{position,quaternion,speed:55,blisterSide:side});
    const ray=new Raycaster();
    ray.near=camera.near;
    for(const x of [-.05,0,.05])for(const y of [-.05,0,.05]){
      ray.setFromCamera(new Vector2(x,y),camera);
      assert.equal(ray.intersectObject(mesh).length,0);
    }
    const target=camera.getWorldDirection(new Vector3()).multiplyScalar(250).add(camera.position);
    const aim=sightDirection(camera,origin,.5,.5);
    assert.ok(origin.clone().addScaledVector(aim,origin.distanceTo(target)).distanceTo(target)<1e-6);
  }
});

test('Starboard gun tips track actual launch pose, even during reversals, then park',()=>{
  const mesh=createBlisterGuns(1),barrels=mesh.children[0];
  const root=new Group();
  const position=new Vector3(3,401,-5);
  const quaternion=new Quaternion().setFromAxisAngle(new Vector3(-2,1,1).normalize(),.67);
  root.position.set(1.44,.46,2.75).applyQuaternion(quaternion).add(position);
  root.quaternion.copy(quaternion);
  root.add(mesh);
  root.updateMatrixWorld();
  const home=barrels.matrixWorld.clone();
  const ctx={position,quaternion,speed:65,blisterSide:1};
  const aim=new BlisterAim(),ray=new Raycaster();
  let blocked=0,live=0;
  for(const aspect of [16/9,915/360,360/915]){
    const camera=new PerspectiveCamera(64,aspect,.22,4600);
    ray.near=camera.near;
    const rig=new CameraRig();
    rig.setMode('blister_gunner');
    function check(x,y){
      rig.update(camera,1/60,{...ctx,aimX:x,aimY:y});
      const u=Math.min(.95,Math.max(.05,(1+x)/2)),v=Math.min(.95,Math.max(.05,(1-y)/2));
      aim.update(camera,position,quaternion,u,v);
      mesh.setAim(aim.local);
      root.updateMatrixWorld();
      const tip=new Vector3(blisterLength,0,0).applyMatrix4(barrels.matrixWorld);
      assert.ok(tip.distanceTo(aim.muzzle)<1e-6);
      assert.ok(new Vector3().setFromMatrixPosition(barrels.matrixWorld).distanceTo(aim.pivot)<1e-6);
      if(aim.blocked){blocked++;return;}
      live++;
      ray.setFromCamera(new Vector2(2*u-1,1-2*v),camera);
      assert.equal(ray.intersectObject(mesh).length,0,`obstruction at ${x},${y}, aspect ${aspect}`);
    }
    for(let i=-10;i<=10;i++)for(let j=-10;j<=10;j++){
      rig.reset();
      check(i/10,j/10);
    }
    for(const [x,y] of [[-1,-1],[1,1],[-1,1],[1,-1],[0,0]]){
      for(let i=0;i<30;i++)check(x,y);
    }
    mesh.setAim(null);
    root.updateMatrixWorld();
    assert.ok(barrels.matrixWorld.equals(home));
  }
  assert.ok(blocked>0 && live>1000);
});
