import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {Group,Vector3} from 'three';

// Same constructor transform as solo-hits. Skip only the browser art setup.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !/\.[cm]?[tj]s$/.test(name)?name+'.ts':name,ctx);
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

function battle(wave=()=>0){
  const flashes=[],particles=[],frames=[];
  const sim=Object.assign(Object.create(MissionEntities.prototype),{
    objectives:[],enemies:[],projectiles:[],effects:[],wrecks:[],gunHits:0,
    world:{getWaveHeight:wave},waterSprayTex:'water',billowSmokeTex:'smoke',
    tracers:{sync(shots){frames.push(shots.length);}},
    spawnEffect(o){particles.push({...o,pos:o.pos.clone(),vel:o.vel?.clone()});},
    spawnExplosion(p){flashes.push(p.clone());},
  });
  function fire(position,velocity,props={}){
    sim.projectiles.push({position,velocity,life:1,contrailTimer:0,damage:14,fromPlayer:true,splashRadius:0,...props});
  }
  const step=()=>sim.update(.05,.05,new Vector3(),new Vector3(),'veteran',assert.fail,assert.fail);
  return {sim,fire,step,frames,particles,flashes};
}

test('ordinary rounds throw a short spray at the swept moving wave, not the submerged endpoint',()=>{
  const wave=(x,z,t)=>x*.05+t*.5;
  const {sim,fire,step,particles}=battle(wave);
  fire(new Vector3(0,4,0),new Vector3(200,-150,0));
  step();
  const time=4/160.5,x=200*time;
  assert.equal(sim.projectiles.length,0);
  assert.equal(particles.length,2);
  for(const p of particles){
    assert.equal(p.tex,'water');
    assert.ok(Math.abs(p.pos.x-x)<1e-8);
    assert.ok(Math.abs(p.pos.y-wave(x,0,time)-.12)<1e-8);
    assert.ok(p.life<.5 && p.endScale<4);
  }
  assert.ok(particles[0].vel.x>0 && particles[0].vel.y>0);
  assert.equal(particles[1].vel,undefined);
});

test('flak and crash water effects retain the large plume and foam collar',()=>{
  const {sim,fire,step,particles}=battle();
  fire(new Vector3(0,4,0),new Vector3(200,-150,0),{splashRadius:20});
  step();
  assert.equal(particles.length,7);
  assert.ok(particles.at(-1).endScale>18);
  sim.spawnWaterSplash(new Vector3());
  assert.equal(particles.length,14);
  assert.ok(particles.at(-1).endScale>12);
});

test('moving hull flashes at the first contact while damage stays single and unchanged',()=>{
  const {sim,fire,flashes}=battle();
  let damage=0;
  fire(new Vector3(0,100,0),new Vector3(250,0,0),{fromPlayer:false});
  sim.update(.05,.05,new Vector3(14.5,100,0),new Vector3(30,0,0),'veteran',d=>damage+=d,assert.fail);
  assert.equal(damage,14);
  assert.equal(flashes.length,1);
  assert.ok(Math.abs(flashes[0].x-250*(13-10.5)/(250-30))<1e-8);
  assert.equal(sim.projectiles.length,0);
});

test('arena respawn advances existing tracers to splash or expiry without firing or taking hits',()=>{
  const {sim,fire,frames,particles}=battle();
  sim.onShot=sim.onDuelShot=sim.onFighterHit=assert.fail;
  sim.enemies.push({hp:25,mesh:new Group(),position:new Vector3(10,100,0)});
  fire(new Vector3(0,100,0),new Vector3(250,0,0),{life:.09});
  fire(new Vector3(0,4,0),new Vector3(200,-150,0));
  sim.updateArenaProjectiles(.05,.05);
  assert.equal(sim.projectiles.length,2);
  sim.arenaRounds=true;
  sim.updateArenaProjectiles(.05,.05);
  assert.equal(sim.projectiles[0].position.x,12.5);
  assert.equal(particles.filter(p=>p.tex==='water').length,2);
  sim.updateArenaProjectiles(.05,.1);
  assert.deepEqual(frames,[1,0]);
  assert.equal(sim.enemies[0].hp,25);
  assert.equal(sim.gunHits,0);
});

test('airborne fire skips wave math but a fast dive into a high sea still splashes',()=>{
  let samples=0;
  const {sim,fire,particles}=battle(()=>{samples++;return 5;});
  fire(new Vector3(0,81,0),new Vector3(0,-760,0));
  const round=sim.projectiles[0];
  assert.equal(sim.advanceRound(round,.05,.05,2),false);
  assert.equal(samples,0);
  assert.equal(sim.advanceRound(round,.05,.1,2),true);
  assert.ok(samples>0 && particles.some(p=>p.tex==='water'));
});
