import assert from 'node:assert/strict';
import test from 'node:test';
import {ACESFilmicToneMapping,BackSide,CubeUVReflectionMapping,HalfFloatType} from 'three';
import {buildMarineEnvironment} from '../src/graphics/MarineEnvironment.ts';

test('one HDR marine capture retains only its filtered target and restores renderer state',()=>{
  // Run Three's real PMREM passes, recording submissions without a GL context.
  const original={},disposed=new Map(),faces=new Set();
  const watch=resource=>{
    if(disposed.has(resource))return;
    disposed.set(resource,0);
    resource.addEventListener('dispose',()=>disposed.set(resource,disposed.get(resource)+1));
  };
  let captures=0,probe;
  const renderer={
    xr:{enabled:true},toneMapping:ACESFilmicToneMapping,autoClear:true,
    current:original,compile(){},getClearColor(c){return c.set(0);},
    getRenderTarget(){return this.current;},
    getActiveCubeFace(){return 0;},getActiveMipmapLevel(){return 0;},
    setRenderTarget(target){
      this.current=target;
      if(target!==original)watch(target);
    },
    render(object,camera){
      if(!object.isScene)return;
      captures++;
      assert.equal(object.children.length,1);
      probe??=object.children[0];
      assert.equal(object.children[0],probe);
      assert.equal(probe.material.side,BackSide);
      assert.equal(probe.geometry.index.count,36);
      watch(probe.geometry);
      watch(probe.material);
      faces.add(camera.quaternion.toArray().join(','));
    }
  };
  const target=buildMarineEnvironment(renderer);
  assert.equal(captures,6);
  assert.equal(faces.size,6);
  assert.equal(renderer.current,original);
  assert.equal(renderer.autoClear,true);
  assert.equal(renderer.xr.enabled,true);
  assert.equal(renderer.toneMapping,ACESFilmicToneMapping);
  assert.equal(target.texture.mapping,CubeUVReflectionMapping);
  assert.equal(target.texture.type,HalfFloatType);
  assert.equal(disposed.get(target),0);
  for(const [resource,count] of disposed)if(resource!==target)assert.equal(count,1);
  target.dispose();
  assert.equal(disposed.get(target),1);
});
