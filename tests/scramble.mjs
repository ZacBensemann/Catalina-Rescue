import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {Scene,Vector3} from 'three';
import {EnemyTacticsAI} from '../src/ai/EnemyTacticsAI.ts';

// Match the browser transform, including removal of type-only imports.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[jt]s$/.test(name)?name+'.ts':name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('/MissionEntities.ts'))return next(url,ctx);
    const source=ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
    }).outputText;
    return {format:'module',shortCircuit:true,source};
  }
});
const {MissionEntities}=await import('../src/entities/MissionEntities.ts').finally(()=>hooks.deregister());

function patrol(t){
  const ctx=new Proxy({
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
    createRadialGradient:()=>({addColorStop(){}}),
  },{get:(obj,key)=>obj[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  const scene=new Scene(),kills=[];
  t.after(()=>{scene.clear();delete globalThis.document;});
  const world={islands:[],getWaveHeight:()=>0,getIslandCollisionHeight:()=>-10};
  const mission=new MissionEntities(scene,world,new EnemyTacticsAI());
  const tick=shared=>mission.update(1/60,1,new Vector3(0,100,0),new Vector3(),
    'veteran',()=>{},e=>kills.push(e.id),undefined,shared);
  function check(...slots){
    assert.deepEqual(mission.enemies.map(e=>e.id).sort(),slots.map(i=>'scramble-'+i));
    for(const e of mission.enemies){
      assert.equal(e.kind,'fighter');
      assert.ok(e.hp>0 && e.position.y>0 && e.position.toArray().every(Number.isFinite));
      assert.ok(scene.getObjectById(e.mesh.id));
    }
  }
  return {mission,check,tick,kills};
}

test('Breakwater dispatches pairs once and never replaces a fighter shot down between waves',t=>{
  const {mission,check,tick,kills}=patrol(t);
  mission.scramblePatrol(2);
  check(1,2);
  const lost=mission.enemies.find(e=>e.id==='scramble-1');
  const survivor=mission.enemies.find(e=>e.id==='scramble-2');
  mission.spawnPlayerProjectile(lost.position,new Vector3(0,0,-1),600,lost.maxHp,0);
  tick();
  assert.deepEqual(kills,['scramble-1']);
  assert.equal(lost.mesh.parent,null);
  mission.scramblePatrol(2);
  check(2);
  mission.scramblePatrol(4);
  check(2,3,4);
  mission.scramblePatrol(6);
  mission.scramblePatrol(6);
  mission.scramblePatrol(4);
  check(2,3,4,5,6);
  assert.ok(mission.enemies.includes(survivor));
  assert.equal(mission.personalKills,1);
});

test('late wingman hydrates only live patrol snapshots and tracks subsequent losses',t=>{
  const {mission,check,tick,kills}=patrol(t);
  const enemies=[2,4,6].map(i=>({id:'scramble-'+i,kind:'fighter',
    pos:{x:120*i,y:200+i,z:-500},vel:{x:0,y:1,z:64},yaw:.2,hpRatio:.75,pitch:.12,bank:.3}));
  tick({enemies});
  check(2,4,6);
  const plane=mission.enemies.find(e=>e.id==='scramble-6');
  assert.equal(plane.hp,.75*plane.maxHp);
  assert.deepEqual(plane.mesh.position.toArray(),[720,206,-500]);
  assert.deepEqual(plane.velocity.toArray(),[0,1,64]);
  assert.deepEqual(kills,[]);
  enemies[2].pos.z+=22;
  enemies.splice(1,1);
  tick({enemies});
  tick({enemies});
  check(2,6);
  assert.ok(mission.enemies.includes(plane));
  assert.equal(plane.mesh.position.z,-478);
  assert.deepEqual(kills,['scramble-4']);
  assert.equal(mission.personalKills,0);
});
