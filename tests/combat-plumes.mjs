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

test('Overlapping pools release the scene hook across repeated restarts at a held camera angle', () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  let calls = 0;
  const original = scene.onBeforeRender = function() { assert.equal(this,scene); calls++; };
  for (let restart=0;restart<60;restart++) {
    const smoke = new T.Texture(), glow = new T.Texture(), water = new T.Texture();
    const a = new CombatPlumes(scene,smoke,glow,water);
    const b = new CombatPlumes(scene,smoke,glow,water);
    for (const pool of [a,b]) {
      for (const z of [-5,-40]) pool.emit({
        pos:new T.Vector3(0,0,z),tex:smoke,colorHex:0x111111,
        startScale:1,endScale:10,life:1,opacity:.7,
      });
    }
    const meshes = scene.children.filter(m=>m.name==='combat-smoke');
    scene.onBeforeRender(null,scene,camera);
    for (const mesh of meshes) assert.equal(mesh.geometry.attributes.puff.getZ(0),-40);
    const buffer = meshes[1].geometry.attributes.puff.data;
    const version = buffer.version;
    scene.onBeforeRender(null,scene,camera);
    assert.equal(buffer.version,version);
    scene.clear();
    assert.equal(scene.onBeforeRender,original);
    assert.equal(a.effects.length+b.effects.length,0);
    assert.ok(meshes.every(m=>!m.visible && !m.geometry.instanceCount));
  }
  assert.equal(calls,120);
});

test('A later render wrapper remains callable after clearing an active mission', () => {
  const {scene,fx,emit} = fixture();
  emit();
  const prior = scene.onBeforeRender;
  const wrapper = scene.onBeforeRender = (...args)=>prior(...args);
  scene.clear();
  assert.equal(scene.onBeforeRender,wrapper);
  assert.equal(fx.effects.length,0);
  // A detached batch must never try to access a camera or a stale buffer.
  scene.onBeforeRender(null,scene,new T.PerspectiveCamera());
});

test('MissionEntities uses the live scene batches and releases them on retry', async t => {
  // Match the browser module transform used by the other MissionEntities tests.
  const {registerHooks} = await import('node:module');
  const {readFileSync} = await import('node:fs');
  const {default:ts} = await import('typescript');
  const hooks = registerHooks({
    resolve(name,ctx,next) {
      return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
    },
    load(url,ctx,next) {
      if (!url.endsWith('/MissionEntities.ts')) return next(url,ctx);
      const source = ts.transpileModule(readFileSync(new URL(url),'utf8'),{
        compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
      }).outputText;
      return {format:'module',shortCircuit:true,source};
    }
  });
  const {MissionEntities} = await import('../src/entities/MissionEntities.ts').finally(()=>hooks.deregister());
  // Stub canvas drawing only, leaving constructor, textures and emission intact.
  const original = globalThis.document;
  const ctx = new Proxy({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createRadialGradient:()=>({addColorStop(){}}),
  }, {get:(target,key)=>target[key] ?? (()=>{})});
  globalThis.document = {createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{if(original===undefined) delete globalThis.document; else globalThis.document=original;});
  const scene = new T.Scene(), before = scene.onBeforeRender;
  for (let i=0;i<2;i++) {
    const mission = new MissionEntities(scene,{},{}), origin = new T.Vector3();
    mission.spawnFireFlash(origin,0xff9922,3,.1);
    mission.spawnSoftSmoke(origin,0x222222,2,5,2);
    mission.spawnWaterSplash(origin);
    mission.updateEffects(.02);
    const meshes = scene.children.filter(m=>m.name.startsWith('combat-'));
    assert.equal(meshes.length,3);
    assert.ok(meshes.every(m=>m.visible && m.material.map.isCanvasTexture));
    const live = mission.effects;
    assert.equal(live.length,9);
    scene.clear();
    assert.equal(live.length,0);
    assert.equal(scene.onBeforeRender,before);
  }
});
