import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera, Scene} from 'three';
import {PostFX} from '../src/graphics/PostFX.ts';

// These are real Three.js render targets and shader materials. Only the
// renderer's size queries are stubbed, so the tests need no graphics context.
function setup(){
  const renderer={
    ratio:1,
    getPixelRatio(){return this.ratio;},
    getDrawingBufferSize(size){return size.set(1280,720);},
  };
  const fx=new PostFX(renderer,new Scene(),new PerspectiveCamera());
  const targets=()=>[fx.composer.renderTarget1,fx.composer.renderTarget2,
    fx.bloomPass.renderTargetBright,...fx.bloomPass.renderTargetsHorizontal,
    ...fx.bloomPass.renderTargetsVertical];
  return {fx,renderer,targets};
}

test('Switching cameras and effects reuses the full image and bloom targets',()=>{
  const {fx,targets}=setup();
  const initial=targets();
  let releases=0;
  for(const target of initial)target.addEventListener('dispose',()=>releases++);
  const cameras=[new PerspectiveCamera(),new PerspectiveCamera()];
  for(let i=0;i<20;i++){
    fx.setCamera(cameras[i%2]);
    fx.setEnabled(i%3!==0);
    fx.bloomPass.enabled=i%2===0;
    fx.setSize(1280,720);
    assert.equal(fx.renderPass.camera,cameras[i%2]);
    targets().forEach((target,j)=>assert.equal(target,initial[j]));
  }
  assert.equal(releases,0);
  fx.dispose();
  assert.equal(releases,initial.length);
});

test('Resizing keeps full-resolution instruments and releases the bloom chain and shaders on teardown',()=>{
  const {fx,renderer,targets}=setup();
  for(const [width,height,ratio] of [[915,360,2],[320,568,1],[1920,1080,1.25]]){
    renderer.ratio=ratio;
    fx.setSize(width,height);
    const pixels=[width*ratio,height*ratio];
    assert.deepEqual(fx.gradePass.uniforms.uResolution.value.toArray(),pixels);
    assert.deepEqual([fx.composer.readBuffer.width,fx.composer.readBuffer.height],pixels);
    const bright=fx.bloomPass.renderTargetBright;
    assert.ok(bright.width<=pixels[0]/2 && bright.height<=pixels[1]/2);
    for(const target of targets())assert.ok(target.width>=1 && target.height>=1);
  }
  const b=fx.bloomPass;
  const resources=[...targets(),fx.composer.copyPass.material,fx.outputPass.material,
    fx.gradePass.material,b.materialHighPassFilter,b.basic,b.blendMaterial,
    b.compositeMaterial,...b.separableBlurMaterials];
  const released=new Map(resources.map(r=>[r,0]));
  for(const r of resources)r.addEventListener('dispose',()=>released.set(r,released.get(r)+1));
  fx.dispose();
  for(const [r,count] of released)assert.equal(count,1,
    r===b.materialHighPassFilter?'bloom high-pass material':r.name||r.type||r.constructor.name);
});
