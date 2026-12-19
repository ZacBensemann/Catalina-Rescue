import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {Group,Scene,Vector3} from 'three';
import {escortsId} from '../src/game/FlightScores.ts';
import {arenaWeapons} from '../server/weapons.mjs';

// Elide the browser-only type imports and transform the constructor parameter property.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !name.endsWith('.ts') && !name.endsWith('.mjs') ? name+'.ts' : name,ctx);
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
  let destroyed=0;
  function fire({x=0,damage=10,shooter,rival=false,shared=false}={}){
    const origin=new Vector3(x,target.position.y+2,12);
    sim.spawnPlayerProjectile(origin,new Vector3(0,0,-1),250,damage,0,false,rival,shooter);
    const snapshot={id:target.id,pos:target.position.clone(),yaw:0,hpRatio:1};
    sim.update(.02,1,new Vector3(),new Vector3(),'veteran',()=>{},()=>{destroyed++;},undefined,
      shared?{enemies:[snapshot]}:undefined);
  }
  return {sim,target,fire,reset,get destroyed(){return destroyed;}};
}

test('Local and replicated arena tracers remain visible through the shared gun range',()=>{
  const {sim}=battle();
  sim.arenaRounds=true;
  sim.enemies=[];
  let sent=0;
  sim.onShot=()=>sent++;
  for(const {speed,damage,lifeSeconds} of Object.values(arenaWeapons)){
    for(const replay of [false,true]){
      sim.spawnPlayerProjectile(new Vector3(0,100,0),new Vector3(0,0,-1),speed,replay?0:damage,0,replay);
      assert.equal(sim.projectiles.at(-1).life,lifeSeconds);
    }
  }
  assert.equal(sent,3);
  const step=()=>sim.update(.02,1,new Vector3(),new Vector3(),'veteran',()=>{},()=>{});
  for(let i=0;i<179;i++)step();
  assert.equal(sim.projectiles.length,6);
  assert.equal(sim.projectiles[0].position.z,-895);
  step();
  step();
  assert.equal(sim.projectiles.length,0);
});

test('Solo and co-op retain their own direct fire and flak lifetimes',()=>{
  const {sim}=battle();
  for(const replay of [false,true]){
    for(const radius of [0,20]){
      sim.spawnPlayerProjectile(new Vector3(0,100,0),new Vector3(0,0,-1),250,14,radius,replay);
      assert.equal(sim.projectiles.at(-1).life,radius ? 1.75 : 2.3);
    }
  }
});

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
  assert.equal(sim.personalKills,1);
  assert.equal(sim.personalAssists,0);
  reset();
  assert.equal(sim.gunHits,0);
  assert.equal(sim.personalKills,0);
});

test('A wingman finishing a damaged fighter gives one assist, preserving the team kill',()=>{
  const fight=battle();
  const {sim,fire,reset}=fight;
  fire({damage:4});
  fire({damage:6});
  fire({shooter:escortsId});
  assert.equal(fight.destroyed,1);
  assert.equal(sim.personalKills,0);
  assert.equal(sim.personalAssists,1);
  reset();
  assert.equal(sim.personalAssists,0);
});

test('Only the finishing aircraft gets the kill when both fired',()=>{
  const {sim,fire}=battle();
  fire({shooter:escortsId});
  fire();
  assert.equal(sim.personalKills,1);
  assert.equal(sim.personalAssists,0);
});

test('Escort-only kills and tender losses count for the team without personal credit',()=>{
  for(const tender of [false,true]){
    const fight=battle();
    const {sim,target,fire}=fight;
    if(tender){
      fire();
      target.hp=0;
      sim.update(.02,2,new Vector3(),new Vector3(),'veteran',()=>{},()=>{});
      assert.equal(sim.enemies.length,0);
    }else{
      fire({shooter:escortsId,damage:20});
      assert.equal(fight.destroyed,1);
    }
    assert.equal(sim.personalKills,0);
    assert.equal(sim.personalAssists,0);
  }
});

test('An assist requires damage to this fighter in this sortie',()=>{
  for(const resetMission of [false,true]){
    const {sim,fire,reset,target}=battle();
    fire();
    if(resetMission)reset();
    else sim.enemies=[{...target,id:'fighter-2'}];
    fire({shooter:escortsId});
    assert.equal(sim.personalAssists,0);
    assert.equal(sim.personalKills,0);
  }
});

test('Online referee still reports the remote finisher, replicas award no credit',()=>{
  const {sim,fire}=battle();
  const events=[];
  sim.onFighterHit=(...args)=>events.push(args);
  fire({shared:true,damage:20});
  fire({shooter:'wingman',rival:true,damage:20});
  assert.deepEqual(events,[['fighter-1','wingman',true]]);
  assert.equal(sim.personalKills,0);
  assert.equal(sim.personalAssists,0);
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
