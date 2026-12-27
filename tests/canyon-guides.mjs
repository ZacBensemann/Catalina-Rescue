import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {NatureScene,arch} from '../src/graphics/NatureScene.ts';
import {gateHalfHeight} from '../src/game/CanyonGate.ts';

const course=['left','right','climb','dive',undefined].map((maneuver,i)=>({
  x:640*i,y:i%2?40:90,z:0,nx:1,nz:0,radius:96,name:maneuver??'Vault',maneuver
}));

test('bank and altitude guides face the arriving pilot and match the next preview',()=>{
  const scene=new NatureScene('canyon',course,0,0);
  const {marker,preview}=scene;
  assert.ok(marker.visible && preview.visible);
  const guide=root=>root.getObjectByName('Canyon wing guide');
  assert.notEqual(guide(marker).material.color.getHex(),guide(preview).material.color.getHex());
  for(const [i,g] of course.entries()){
    const prior=guide(preview).geometry.attributes.position.array.slice();
    scene.pass(i,0);
    scene.group.updateMatrixWorld(true);
    assert.equal(guide(marker).visible,!!g.maneuver);
    assert.equal(marker.children[1].visible,!g.maneuver);
    const line=marker.children[0].geometry.attributes.position;
    if(!g.maneuver){
      assert.equal(preview.visible,false);
      assert.ok(Math.abs(line.getX(0)-.66)<1e-6);
      break;
    }
    const p=guide(marker).geometry.attributes.position;
    if(i)assert.deepEqual(p.array,prior);
    assert.equal(marker.scale.y,gateHalfHeight(g));
    assert.equal(line.getX(0),1);
    assert.equal(line.getY(24),1);
    assert.equal(scene.inOpening(g,g.radius-.1,g.y),true);
    assert.equal(scene.inOpening(g,g.radius,g.y),false);
    assert.equal(scene.inOpening(g,0,g.y+gateHalfHeight(g)),false);
    assert.equal(scene.inOpening(g,0,g.y-gateHalfHeight(g)),false);
    // A pilot looking along world +X sees +Z to the right.
    if(i<2){
      const a=new Vector3().fromBufferAttribute(p,0).applyMatrix4(guide(marker).matrixWorld);
      const b=new Vector3().fromBufferAttribute(p,1).applyMatrix4(guide(marker).matrixWorld);
      const centre=a.lerp(b,.5);
      assert.ok(centre.z>0);
      const slope=(centre.y-g.y)/centre.z;
      assert.ok(Math.abs(slope-(i===0?.7:-.7))<1e-5);
    }else assert.equal(p.getY(0)>p.getY(3),i===2);
  }
  scene.pass(0,0);
  assert.ok(guide(marker).visible && guide(preview).visible);
  scene.dispose();
});

test('only solid gates own collision, tidal wash and spray, retaining the course index',()=>{
  const scene=new NatureScene('canyon',course,0,0);
  const rock=scene.group.getObjectByName('Basalt arch 5');
  const expected=arch(course[4],4);
  assert.deepEqual(rock.geometry.attributes.position.array,expected.attributes.position.array);
  expected.dispose();
  assert.equal(scene.obstacles.length,1);
  const spray=scene.group.getObjectByName('Canyon breaking spray');
  const wash=scene.group.getObjectByName('Canyon tidal wash');
  for(const mesh of [spray,wash]){
    mesh.geometry.computeBoundingBox();
    assert.ok(mesh.geometry.boundingBox.min.x>course[3].x);
  }
  scene.waves(16,.8);
  assert.equal(spray.material.uniforms.time.value,16);
  assert.equal(wash.state.y,.8);
  let disposed=0;
  for(const asset of [spray.geometry,spray.material])asset.addEventListener('dispose',()=>disposed++);
  scene.dispose();
  assert.equal(disposed,2);
  const open=new NatureScene('canyon',course.slice(0,-1),0,0);
  assert.equal(open.obstacles.length,0);
  assert.equal(open.group.getObjectByName(spray.name),undefined);
  assert.equal(open.group.getObjectByName(wash.name),undefined);
  open.waves(1,1);
  open.dispose();
});
