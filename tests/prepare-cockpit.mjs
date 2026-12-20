import assert from 'node:assert/strict';
import test from 'node:test';
import {Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, SpotLight, Texture, WebGLRenderTarget} from 'three';
import {prepareArenaCockpit, prepareCockpit} from '../src/graphics/PrepareCockpit.ts';

function setup(){
  const scene=new Scene(),camera=new PerspectiveCamera();
  const fighter=new Group(),cockpit=new Group(),beam=new SpotLight();
  scene.add(fighter);
  fighter.add(beam,cockpit);
  cockpit.visible=false;
  const panel=new Texture(),trim=new Texture(),target=new WebGLRenderTarget(8,8);
  const gauges=new MeshStandardMaterial({map:panel});
  const metal=new MeshStandardMaterial({map:panel,roughnessMap:trim,envMap:target.texture});
  const mount=new Group();
  cockpit.add(mount,new Mesh(undefined,gauges));
  mount.add(new Mesh(undefined,[gauges,metal]));
  scene.add(new Mesh(undefined,new MeshStandardMaterial({map:new Texture()})));
  const calls=[],uploads=[],changes=[];
  const renderer={
    target:null, face:0, level:0,
    getRenderTarget(){return this.target;},
    getActiveCubeFace(){return this.face;},
    getActiveMipmapLevel(){return this.level;},
    setRenderTarget(value,face=0,level=0){
      this.target=value;
      this.face=face;
      this.level=level;
      changes.push(value);
    },
    compile(scope,view,world){
      assert.equal(world,scene);
      assert.equal(view,camera);
      assert.equal(cockpit.visible,false);
      assert.equal(beam.parent.parent,world);
      calls.push({scope,target:this.target});
    },
    initTexture(map){uploads.push(map);},
  };
  return {renderer,scene,camera,cockpit,target,panel,trim,calls,uploads,changes};
}

for(const [mode,warm] of [['launch',prepareCockpit],['arena',prepareArenaCockpit]]){
  test(mode+' compiles the expected scope and uploads each hidden cockpit map once',()=>{
    const {renderer,scene,camera,cockpit,target,panel,trim,calls,uploads,changes}=setup();
    warm(renderer,scene,camera,cockpit,target);
    assert.equal(calls.length,1);
    assert.equal(calls[0].scope,mode==='launch'?scene:cockpit);
    assert.equal(calls[0].target,target);
    assert.deepEqual(changes,[target,null]);
    assert.equal(uploads.length,2);
    assert.ok(uploads.includes(panel) && uploads.includes(trim));
    assert.equal(cockpit.visible,false);
  });
}

test('direct canvas warm-up skips redundant framebuffer binds',()=>{
  const {renderer,scene,camera,cockpit,calls,changes}=setup();
  prepareArenaCockpit(renderer,scene,camera,cockpit);
  assert.equal(calls[0].target,null);
  assert.equal(changes.length,0);
});

test('failed compilation restores the previous target, face and mip before propagating',()=>{
  const {renderer,scene,camera,cockpit,target,uploads}=setup();
  const previous=new WebGLRenderTarget(32,32);
  renderer.setRenderTarget(previous,3,2);
  renderer.compile=()=>{
    assert.equal(renderer.target,target);
    throw new Error('compile failed');
  };
  assert.throws(()=>prepareArenaCockpit(renderer,scene,camera,cockpit,target),/compile failed/);
  assert.equal(renderer.target,previous);
  assert.equal(renderer.face,3);
  assert.equal(renderer.level,2);
  assert.equal(uploads.length,0);
});
