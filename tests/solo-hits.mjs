import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {Group,Scene,Vector3} from 'three';

// Elide the browser-only type imports and transform the constructor parameter property.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !name.endsWith('.ts') ? name+'.ts' : name,ctx);
  },
  load(url,ctx,next){
    if(!url.endsWith('/MissionEntities.ts'))return next(url,ctx);
    const source=ts.transpileModule(readFileSync(new URL(url),'utf8'),{
      compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
    }).outputText;
    return {format:'module',shortCircuit:true,source};
  }
});
const {MissionEntities}=await import('../src/entities/MissionEntities.ts');
hooks.deregister();

function battle(kind='fighter'){
  // Omit browser texture generation and particle effects. Use real shot and collision logic.
  const sim=Object.assign(Object.create(MissionEntities.prototype),{
    scene:new Scene(),objectives:[],projectiles:[],effects:[],wrecks:[],
    world:{tenderPosition:new Vector3(),islands:[],getWaveHeight:()=>0,getIslandCollisionHeight:()=>0},
    tactics:{stepFighter:enemy=>({...enemy,roll:0})},
    buildTracerMesh:()=>new Group(),spawnEffect(){},spawnFireFlash(){},spawnExplosion(){}
  });
  const reset=()=>sim.spawnMission(0,0,0,0,'veteran');
  reset();
  const target={id:kind+'-1',kind,position:new Vector3(0,kind==='fighter'?100:0,0),velocity:new Vector3(),
    mesh:new Group(),yaw:0,pitch:0,orbitOffset:0,fireCooldown:10,maxHp:20,hp:20};
  sim.enemies=[target];
  function fire({x=0,damage=10,shooter,rival=false,shared=false}={}){
    const origin=new Vector3(x,target.position.y+2,12);
    sim.spawnPlayerProjectile(origin,new Vector3(0,0,-1),250,damage,0,false,rival,shooter);
    const snapshot={id:target.id,pos:target.position.clone(),yaw:0,hpRatio:1};
    sim.update(.02,1,new Vector3(),new Vector3(),'veteran',()=>{},()=>{},undefined,
      shared?{enemies:[snapshot]}:undefined);
  }
  return {sim,target,fire,reset};
}

test('Solo guns count each damaging fighter hit once through the kill, then reset',()=>{
  const {sim,target,fire,reset}=battle();
  fire({x:40});
  assert.equal(sim.gunHits,0);
  fire();
  assert.equal(target.hp,10);
  assert.equal(sim.gunHits,1);
  fire();
  assert.equal(sim.enemies.length,0);
  assert.equal(sim.gunHits,2);
  reset();
  assert.equal(sim.gunHits,0);
});

test('Other shooters, harmless tracers, shared snapshots and gunboats give no solo fighter credit',()=>{
  for(const shot of [{shooter:'escort-1'},{rival:true},{damage:0},{shared:true}]){
    const {sim,target,fire}=battle();
    fire(shot);
    assert.equal(sim.projectiles.length,0);
    assert.equal(target.hp,shot.shared || shot.damage===0 ? 20 : 10);
    assert.equal(sim.gunHits,0);
  }
  const {sim,target,fire}=battle('gunboat');
  fire();
  assert.equal(target.hp,10);
  assert.equal(sim.gunHits,0);
});
