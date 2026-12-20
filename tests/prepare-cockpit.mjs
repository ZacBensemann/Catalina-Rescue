import assert from 'node:assert/strict';
import test from 'node:test';
import {Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, SpotLight, Texture, Vector4, WebGLRenderTarget} from 'three';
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
  mount.frustumCulled=false;
  cockpit.add(mount,new Mesh(undefined,gauges));
  mount.add(new Mesh(undefined,[gauges,metal]));
  scene.add(new Mesh(undefined,new MeshStandardMaterial({map:new Texture()})));
  const hidden=new SpotLight();
  hidden.visible=false;
  scene.add(hidden);
  scene.environment=new Texture();
  const calls=[],uploads=[],changes=[],draws=[];
  const renderer={
    target:null, face:0, level:0,
    shadowMap:{enabled:true,autoUpdate:true,needsUpdate:true},
    autoClear:true, scissor:new Vector4(5,6,100,80), test:false,
    getScissor(out){return out.copy(this.scissor);},
    getScissorTest(){return this.test;},
    setScissor(x,y,w,h){if(x.isVector4)this.scissor.copy(x);else this.scissor.set(x,y,w,h);},
    setScissorTest(enabled){this.test=enabled;},
    render(stage,view){
      assert.equal(view,camera);
      assert.notEqual(stage,scene);
      assert.equal(stage.environment,scene.environment);
      assert.equal(stage.matrixWorldAutoUpdate,false);
      assert.equal(stage.children.length,2);
      assert.ok(stage.children.includes(beam) && stage.children.includes(cockpit));
      assert.equal(cockpit.parent,fighter);
      assert.equal(beam.parent,fighter);
      assert.equal(cockpit.visible,true);
      cockpit.traverse(child=>assert.equal(child.frustumCulled,false));
      assert.equal(this.autoClear,false);
      assert.deepEqual(this.shadowMap,{enabled:true,autoUpdate:false,needsUpdate:false});
      assert.ok(this.test);
      assert.deepEqual(this.scissor.toArray(),[0,0,1,1]);
      draws.push(this.target);
    },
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
  function restored(){
    assert.equal(cockpit.visible,false);
    assert.equal(cockpit.parent,fighter);
    cockpit.traverse(child=>assert.equal(child.frustumCulled,child!==mount));
    assert.equal(renderer.autoClear,true);
    assert.deepEqual(renderer.shadowMap,{enabled:true,autoUpdate:true,needsUpdate:true});
    assert.deepEqual(renderer.scissor.toArray(),[5,6,100,80]);
    assert.equal(renderer.test,false);
  }
  return {renderer,scene,camera,cockpit,target,panel,trim,calls,uploads,changes,draws,restored};
}

for(const [mode,warm] of [['launch',prepareCockpit],['arena',prepareArenaCockpit]]){
  test(mode+' compiles the expected scope and uploads each hidden cockpit map once',()=>{
    const {renderer,scene,camera,cockpit,target,panel,trim,calls,uploads,changes,draws,restored}=setup();
    warm(renderer,scene,camera,cockpit,target);
    assert.equal(calls.length,1);
    assert.equal(calls[0].scope,mode==='launch'?scene:cockpit);
    assert.equal(calls[0].target,target);
    assert.deepEqual(changes,[target,null]);
    assert.equal(uploads.length,2);
    assert.ok(uploads.includes(panel) && uploads.includes(trim));
    assert.deepEqual(draws,[target]);
    restored();
  });
}

test('direct canvas warm-up skips redundant framebuffer binds',()=>{
  const {renderer,scene,camera,cockpit,calls,changes,draws,restored}=setup();
  prepareArenaCockpit(renderer,scene,camera,cockpit);
  assert.equal(calls[0].target,null);
  assert.equal(changes.length,0);
  assert.deepEqual(draws,[null]);
  restored();
});

test('optional draw failures leave cockpit, lights, framebuffer and scissor intact',t=>{
  const {renderer,scene,camera,cockpit,target,uploads,draws,restored}=setup();
  const warn=t.mock.method(console,'warn',()=>{});
  const draw=renderer.render.bind(renderer);
  renderer.render=(stage,view)=>{draw(stage,view);throw new Error('driver failed');};
  renderer.setRenderTarget(target,0,1);
  prepareArenaCockpit(renderer,scene,camera,cockpit,target);
  assert.deepEqual(draws,[target]);
  assert.equal(warn.mock.callCount(),1);
  assert.equal(renderer.target,target);
  assert.equal(renderer.level,1);
  assert.equal(uploads.length,2);
  restored();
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
