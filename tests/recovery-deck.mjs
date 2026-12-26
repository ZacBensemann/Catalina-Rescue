import assert from 'node:assert/strict';
import test from 'node:test';
import {Matrix4,Scene,Vector3} from 'three';
import {RecoveryDeck} from '../src/graphics/RecoveryDeck.ts';

const approach={shipX:42,shipZ:-100,wire:0,phase:'approach',glide:0,distance:250};
const eye=new Vector3(38,34,220);
function endpoints(rig,index){
  const matrix=new Matrix4();
  rig.getMatrixAt(index,matrix);
  return [-.5,.5].map(z=>new Vector3(0,0,z).applyMatrix4(matrix));
}

test('Deck lights, sleeve and wake follow the moving ship with one draw per effect',()=>{
  const scene=new Scene(),deck=new RecoveryDeck(scene);
  deck.update({...approach,glide:-15},eye,1,{x:2,y:0,z:1},.45);
  assert.deepEqual(deck.root.position.toArray(),[42,0,-100]);
  assert.equal(deck.root.children.length,5);
  assert.ok(deck.rig.count<=deck.rig.instanceMatrix.count);
  assert.equal(deck.foam.material.uniforms.clock.value,1);
  assert.equal(deck.foam.material.uniforms.sea.value,.45);
  assert.equal(deck.lights.material.uniforms.offset.value,-2);
  const sleeve=endpoints(deck.rig,deck.rig.count-1)[1];
  deck.update({...approach,shipZ:-107,phase:'bolter'},eye,2,{x:-10,y:0,z:1});
  assert.equal(deck.lights.material.uniforms.waveOff.value,1);
  assert.equal(deck.root.position.z,-107);
  assert.ok(endpoints(deck.rig,deck.rig.count-1)[1].x<sleeve.x);
  deck.update(approach,new Vector3(0,55,1550),3);
  assert.equal(deck.rig.visible,false);
  assert.equal(deck.lights.visible,true);
  let freed=0;
  for(const mesh of deck.root.children){
    for(const resource of [mesh.geometry,mesh.material])resource.addEventListener('dispose',()=>freed++);
  }
  deck.rig.addEventListener('dispose',()=>freed++);
  deck.dispose();
  assert.equal(freed,11);
  assert.equal(scene.children.length,0);
});

test('Each selected cable follows the hook and reels home while other cables stay put',()=>{
  const deck=new RecoveryDeck(new Scene());
  const aircraft=new Vector3(37,20,-58);
  for(const wire of [1,2,3]){
    deck.update({...approach,phase:'arrest',wire},aircraft,wire*4);
    assert.equal(deck.lights.visible,false);
    for(const [i,z] of [90,78,66].entries()){
      const [hook,left]=endpoints(deck.rig,deck.fixed+i*4);
      const [second,right]=endpoints(deck.rig,deck.fixed+i*4+2);
      assert.ok(hook.distanceTo(second)<.001);
      assert.ok(Math.abs(hook.z-(i+1===wire?46:z))<.001);
      assert.ok(Math.abs(hook.x-(i+1===wire?-5:-4))<.001);
      for(const anchor of [left,right])assert.ok(Math.abs(anchor.z-z)<.001);
    }
    const index=deck.fixed+(wire-1)*4;
    for(let i=1;i<=120;i++)deck.update({...approach,phase:'service',wire},aircraft,wire*4+i/60);
    assert.equal(endpoints(deck.rig,index)[0].z,[90,78,66][wire-1]);
  }
  deck.dispose();
});
