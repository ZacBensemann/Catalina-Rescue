import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks, stripTypeScriptTypes} from 'node:module';
import test from 'node:test';
import {BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene} from 'three';
import {CrashReplay} from '../src/game/CrashReplay.ts';

// Resolve the arena's Vite imports and transform constructor parameter properties.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('.ts'))return next(url,ctx);
    return {format:'module',shortCircuit:true,
      source:stripTypeScriptTypes(readFileSync(new URL(url),'utf8'),{mode:'transform'})};
  },
});
const {Arena}=await import('../src/game/Arena.ts');
hooks.deregister();

function fixture(t){
  const scene=new Scene();
  const row={id:'peer',slot:1,life:3,hp:20,model:'corsair',pose:[45,260,-700,0,0,0,1,0,0,-90]};
  const state={id:'round',map:'lagoon',rows:[row]};
  const arena=new Arena(scene,state,{playerId:'self',dispose(){}});
  const root=new Group(),other=new Group();
  const skin=new Mesh(new BoxGeometry(12,1,6),new MeshStandardMaterial());
  root.add(skin);
  scene.add(root,other);
  arena.models.set(row.id,{kind:row.model,root});
  arena.models.set('observer',{kind:'zero',root:other});
  const next={...state,winner:'blue',rows:[{...row,hp:0,shotDown:true}]};
  const world={getIslandCollisionHeight:()=>-10,getWaveHeight:()=>0};
  t.after(()=>{arena.dispose();skin.geometry.dispose();skin.material.dispose();});
  return {arena,next,world,scene,root,other};
}

test('a winning remote fighter kill plays once and releases its temporary fragments',t=>{
  const {arena,next,world,scene,root,other}=fixture(t);
  const replay=arena.finalFighter(next,world);
  assert.ok(replay instanceof CrashReplay);
  assert.equal(replay.label,'AIRFRAME DESTROYED');
  assert.ok(!root.visible && !other.visible);
  assert.ok(scene.children.length>2);
  arena.state=next;
  assert.equal(arena.finalFighter(next,world),undefined);
  const camera=new PerspectiveCamera();
  for(let i=0;i<35;i++)replay.update(.1,camera);
  assert.ok(replay.done && camera.position.y>200);
  replay.dispose();
  assert.deepEqual(scene.children,[root,other]);
});

test('a missing remote instance uses its cached fighter exterior',t=>{
  const {arena,next,world,root}=fixture(t);
  arena.models.delete('peer');
  arena.templates.set('corsair',root);
  root.visible=false;
  const replay=arena.finalFighter(next,world);
  assert.ok(replay instanceof CrashReplay);
  replay.dispose();
});

test('nonfinal, bailed, local, Catalina and stale casualties leave the scene unchanged',t=>{
  const {arena,next,world,scene,root,other}=fixture(t);
  const reject=state=>{
    assert.equal(arena.finalFighter(state,world),undefined);
    assert.ok(root.visible && other.visible);
    assert.equal(scene.children.length,2);
  };
  reject({...next,winner:undefined});
  reject({...next,id:'previous-round'});
  for(const patch of [{bailed:true},{shotDown:false},{hp:1},{life:4},{pose:null},{model:'catalina'},{model:undefined}]){
    reject({...next,rows:[{...next.rows[0],...patch}]});
  }
  arena.local.playerId='peer';
  reject(next);
  arena.local.playerId='self';
  arena.state.rows[0].hp=0;
  reject(next);
});
