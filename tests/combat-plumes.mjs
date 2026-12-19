import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {CombatPlumes} from '../src/graphics/CombatPlumes.ts';

const near = (x,y) => assert.ok(Math.abs(x-y)<1e-5, `${x} vs ${y}`);
function fixture(capacity) {
  const scene = new T.Scene(), before = scene.onBeforeRender;
  const smoke = new T.Texture(), glow = new T.Texture(), spray = new T.Texture();
  const fx = new CombatPlumes(scene,smoke,glow,spray,capacity);
  const emit = (opts={}) => fx.emit({
    tex:smoke, pos:new T.Vector3(1,2,-3), colorHex:0xff8844, startScale:3,
    endScale:12, life:2, opacity:.8, ...opts,
  });
  const mesh = name => scene.getObjectByName('combat-'+name);
  return {fx,emit,scene,before,smoke,glow,spray,mesh};
}

test('One fogged batch per combat texture with immediate colour, spin and opacity', () => {
  const {fx,emit,scene,smoke,glow,spray,mesh} = fixture();
  emit();
  emit({tex:glow,additive:true});
  emit({tex:spray});
  assert.equal(scene.children.length,3);
  for (const [name,map] of Object.entries({smoke,glow,spray})) {
    const {geometry,material,visible} = mesh(name);
    assert.ok(visible && geometry.isInstancedBufferGeometry);
    assert.equal(geometry.instanceCount,1);
    assert.equal(geometry.index.count,6);
    assert.equal(material.map,map);
    assert.ok(material.transparent && material.fog && material.depthTest && !material.depthWrite);
    assert.equal(material.blending,name==='glow'?T.AdditiveBlending:T.NormalBlending);
    const shader = {vertexShader:T.ShaderLib.basic.vertexShader};
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader,/mat2\(c,s,-s,c\)/);
    assert.match(shader.vertexShader,/#include <fog_vertex>/);
    const {color,puff,spin} = geometry.attributes;
    assert.ok(puff.data.isInstancedInterleavedBuffer);
    near(color.getY(0),new T.Color(0xff8844).g);
    near(color.getW(0),.8);
    near(puff.getW(0),3);
    near(spin.getX(0),fx.effects.find(e=>e.tex===map).rotation);
  }
});

test('Pre-aged smoke retains its origin and follows the original fade, drag and scale curves', () => {
  const {fx,emit,mesh} = fixture();
  const pos = new T.Vector3(1,2,3), vel = new T.Vector3(10,5,0);
  emit({pos,vel,initialAge:.1,fadeInFrac:.25,rotSpeed:2,gravity:10,drag:1});
  pos.setScalar(0); vel.setScalar(0);
  const e = fx.effects[0], rotation = e.rotation;
  assert.deepEqual(e.position.toArray(),[1,2,3]);
  fx.update(.1);
  near(e.position.x,1.9);
  near(e.position.y,2.36);
  const {puff,spin,color} = mesh('smoke').geometry.attributes;
  near(puff.getW(0),3+9*.1**.85);
  near(spin.getX(0),rotation+.2);
  near(color.getW(0),.32);
  fx.update(.8);
  near(color.getW(0),.8*.5/.75);
  fx.update(1.1);
  assert.equal(mesh('smoke').visible,false);
});

test('Back-to-front smoke follows camera changes without changing eviction order', () => {
  const {fx,emit,scene,before,mesh,glow} = fixture(3);
  for (const z of [-1,-50,-10]) emit({pos:new T.Vector3(0,0,z)});
  const camera = new T.PerspectiveCamera();
  const puff = mesh('smoke').geometry.attributes.puff;
  const sort = () => {
    camera.updateMatrixWorld();
    scene.onBeforeRender(null,scene,camera);
    return Array.from({length:mesh('smoke').geometry.instanceCount},(_,i)=>puff.getZ(i));
  };
  assert.deepEqual(sort(),[-50,-10,-1]);
  const version = puff.data.version;
  sort();
  assert.equal(puff.data.version,version);
  camera.rotation.y = Math.PI;
  assert.deepEqual(sort(),[-1,-10,-50]);
  emit({tex:glow,additive:true});
  assert.deepEqual(sort(),[-10,-50]);
  assert.equal(fx.effects.length,3);
  scene.clear();
  assert.equal(scene.onBeforeRender,before);
});

test('Mixed lifetimes recycle slots, preserve the cap and clear without detaching resources', () => {
  const {fx,emit,scene,glow,mesh} = fixture();
  const live = fx.effects;
  for (let i=0;i<400;i++) emit({tex:glow,additive:true,life:i%2 ? 1 : .1});
  const pool = new Set(live);
  assert.equal(pool.size,360);
  fx.update(.2);
  assert.equal(mesh('glow').geometry.instanceCount,180);
  emit({colorHex:0x555555});
  assert.ok(pool.has(live.at(-1)));
  assert.equal(live.at(-1).additive,false);
  assert.equal(live.at(-1).color.getHex(),0x555555);
  fx.clear();
  assert.equal(fx.effects,live);
  assert.equal(live.length,0);
  assert.equal(scene.children.length,3);
  assert.ok(scene.children.every(m=>!m.visible && m.geometry.instanceCount===0));
});
