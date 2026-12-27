import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera, Scene} from 'three';
import {PostFX} from '../src/graphics/PostFX.ts';
import {Skydive} from '../src/game/Skydive.ts';

// These are real Three.js render targets and shader materials. Only the
// renderer's size queries are stubbed, so the tests need no graphics context.
function setup(ratio=1){
  const renderer={
    ratio,
    getPixelRatio(){return this.ratio;},
    getDrawingBufferSize(size){return size.set(1280,720).multiplyScalar(this.ratio).floor();},
  };
  const fx=new PostFX(renderer,new Scene(),new PerspectiveCamera());
  const targets=()=>[fx.composer.renderTarget1,fx.composer.renderTarget2,
    fx.bloomPass.renderTargetBright,...fx.bloomPass.renderTargetsHorizontal,
    ...fx.bloomPass.renderTargetsVertical];
  return {fx,renderer,targets};
}

test('A budget or orientation change resizes each target once, in whole drawing-buffer pixels',()=>{
  const {fx,renderer,targets}=setup(1.5);
  try{
    const dimensions=()=>[fx.composer.readBuffer.width,fx.composer.readBuffer.height];
    assert.deepEqual(dimensions(),[1920,1080]);
    assert.deepEqual(fx.gradePass.uniforms.uResolution.value.toArray(),dimensions());
    const calls=targets().map(target=>{
      const resize=target.setSize.bind(target), log=[];
      target.setSize=(w,h,...rest)=>{log.push([w,h]);resize(w,h,...rest);};
      return log;
    });
    fx.setSize(1280,720);
    assert.ok(calls.every(log=>!log.length));
    for(const [width,height,ratio] of [[1280,720,.8],[915,361,1.25],[361,915,2]]){
      renderer.ratio=ratio;
      fx.setSize(width,height);
      fx.setSize(width,height);
      assert.deepEqual(dimensions(),[Math.floor(width*ratio),Math.floor(height*ratio)]);
      assert.deepEqual(fx.gradePass.uniforms.uResolution.value.toArray(),dimensions());
      assert.deepEqual(fx.bloomPass.resolution.toArray(),dimensions());
      targets().forEach((target,i)=>{
        assert.deepEqual(calls[i],[[target.width,target.height]]);
        calls[i].length=0;
      });
    }
  }finally{fx.dispose();}
});

test('Spray and negative G recover in the existing grade pass without extra render targets',()=>{
  const {fx,targets}=setup();
  try{
    const initial=targets(),passes=fx.composer.passes.slice();
    const {uWetness,uGForce}=fx.gradePass.uniforms;
    for(let frame=0;frame<120;frame++)fx.updateEffects(1/60,-5,1,frame/60);
    assert.ok(uWetness.value>.95 && uGForce.value<-4.2);
    for(let frame=120;frame<720;frame++)fx.updateEffects(1/60,1,0,frame/60);
    assert.ok(uWetness.value<.01 && uGForce.value>.99);
    assert.deepEqual(fx.composer.passes,passes);
    assert.deepEqual(targets(),initial);
  }finally{fx.dispose();}
});

test('Freefall surges at exit, builds with speed and fades as the canopy fills',()=>{
  const {fx,targets}=setup(),initial=targets();
  const jumper=new Skydive(0,1600,0,0);
  const fly=(time,deploy=false)=>{
    jumper.step(time,0,0,deploy,()=>0);
    fx.updateEffects(time,1,0,0,jumper.rush);
    return fx.gradePass.uniforms.uFreefall.value;
  };
  try{
    const exit=fly(.22),settled=fly(1),terminal=fly(10);
    assert.ok(exit>.65 && settled<exit && terminal>.97);
    assert.ok(fly(.45,true)<.5);
    assert.equal(fly(1.55),0);
    assert.equal(jumper.phase,'canopy');
    jumper.step(6,1,1,false,()=>0);
    assert.equal(jumper.rush,0);
    fx.updateEffects(.03,1,0,0,1);
    fx.updateEffects(.03,1,0,0);
    assert.equal(fx.gradePass.uniforms.uFreefall.value,0);
    assert.deepEqual(targets(),initial);
  }finally{fx.dispose();}
});

test('Cockpit and panel glance protect the dials without resetting exterior wetness',()=>{
  const {fx,targets}=setup();
  try{
    const original=targets(), passes=fx.composer.passes.slice();
    const {uWetness,uGlassLine}=fx.gradePass.uniforms;
    for(let i=0;i<120;i++)fx.updateEffects(1/60,1,1,i/60);
    const wet=uWetness.value;
    assert.ok(wet>.95);
    assert.ok(uGlassLine.value<0);
    fx.setCockpit(true);
    assert.ok(uGlassLine.value>=.44 && uGlassLine.value<=.5);
    fx.setCockpit(true,true);
    assert.ok(uGlassLine.value>=.73 && uGlassLine.value<=.8);
    fx.setCockpit(false,true);
    assert.ok(uGlassLine.value<0);
    assert.equal(uWetness.value,wet);
    assert.deepEqual(fx.composer.passes,passes);
    targets().forEach((target,i)=>assert.equal(target,original[i]));
  }finally{fx.dispose();}
});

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
