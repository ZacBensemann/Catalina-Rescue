import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {Scene,Texture,Vector3} from 'three';
import {wreckMotion} from '../src/game/WreckMotion.ts';

// Use the browser transform for MissionEntities' constructor properties.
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

function setup(t){
  const scene=new Scene(),fx=[];
  const wave=(x,z,time,sea)=>sea*(.1*x*Math.cos(time)+.06*z*Math.sin(time)+.7);
  const sim=Object.assign(Object.create(MissionEntities.prototype),{
    scene,world:{getWaveHeight:wave},glowCoreTex:new Texture(),plumeReady:true,
    objectives:[],projectiles:[],wrecks:[],enemies:[],sunkBoats:[],spawnEffect:e=>fx.push(e)
  });
  const step=(time,seaState,shared)=>{
    sim.update(.15,time,new Vector3(),new Vector3(),'cadet',()=>{},()=>{},{seaState,windX:0,windZ:0},shared);
    scene.updateMatrixWorld(true);
  };
  t.after(()=>sim.glowCoreTex.dispose());
  return {sim,step,wave,fx};
}

const near=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,a+' vs '+b);

test('Raft, flare, smoke and mine follow a turning swell and settle on flat water',t=>{
  const {sim,step,wave,fx}=setup(t);
  sim.createRescueRaft('raft','Raft',new Vector3(2,0,3));
  sim.createSeaMine('mine','Mine',new Vector3(-3,0,2));
  const flare=sim.objectives[0].flareCanister;
  for(const [time,sea] of [[0,1],[Math.PI/2,1.5],[3,0]]){
    step(time,sea);
    for(const {mesh,position} of sim.objectives){
      near(position.y,wave(position.x,position.z,time,sea));
      near(Math.tan(mesh.rotation.x),-.06*sea*Math.sin(time));
      near(Math.tan(mesh.rotation.z),.1*sea*Math.cos(time));
    }
    const f=flare.getWorldPosition(new Vector3());
    near(f.y-wave(f.x,f.z,time,sea),.19,.01);
    const nozzle=flare.localToWorld(new Vector3(.15,.55,0));
    near(fx.at(-1).pos.distanceTo(nozzle),0);
  }
});

test('Patrol and network boats ride local waves while shared collision state stays authoritative',t=>{
  const {sim,step,wave}=setup(t);
  sim.createEnemyGunboat('boat',new Vector3(),95);
  const boat=sim.enemies[0];
  boat.yaw=Math.PI/2-.15*.14;
  step(0,1);
  near(Math.tan(boat.mesh.rotation.x),-.1);
  near(boat.mesh.rotation.z,0);
  const pos=new Vector3(4,8,2),vel=new Vector3(1,0,2);
  const shared={enemies:[{id:'boat',pos,vel,yaw:0,hpRatio:1}]};
  step(1,1.5,shared);
  near(boat.mesh.position.y,wave(4,2,1,1.5));
  near(Math.tan(boat.mesh.rotation.z),.15*Math.cos(1));
  assert.deepEqual(boat.position,pos);
  assert.deepEqual(boat.velocity,vel);
});

test('The oil slick follows the sea while the wreck retains its list and depth',t=>{
  const {sim,step}=setup(t);
  sim.sink('boat',0,0,0,0);
  const {hull,slick}=sim.wrecks[0],motion=wreckMotion(45,0);
  step(45,1);
  near(Math.tan(slick.rotation.z),.1*Math.cos(45));
  near(hull.rotation.z-slick.rotation.z,motion.roll);
  near(hull.rotation.x-slick.rotation.x,motion.pitch);
  near(slick.position.y-hull.position.y,motion.depth+.12);
});
