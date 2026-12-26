import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {Scene,Texture,Vector3} from 'three';
import {EnemyTacticsAI} from '../src/ai/EnemyTacticsAI.ts';

// Transform the entity constructor's parameter property for Node strip-only mode.
const hooks=registerHooks({
  resolve(name,ctx,next){
    return next(name.startsWith('.') && !name.endsWith('.ts') && !name.endsWith('.mjs')?name+'.ts':name,ctx);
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

function rescue(difficulty='ace'){
  const sim=Object.assign(Object.create(MissionEntities.prototype),{
    scene:new Scene(),objectives:[],enemies:[],propBlurTex:new Texture(),
    world:{tenderPosition:new Vector3(0,0,260),islands:[],getIslandCollisionHeight:()=>-10},
    tactics:new EnemyTacticsAI()
  });
  sim.spawnMission(0,0,0,0,difficulty);
  return sim;
}

const pilot=new Vector3(1050,90,-2030);

test('Rescue pairs fly in from the perimeter with unique AI slots even after a loss',()=>{
  const sim=rescue();
  assert.equal(sim.reinforce(1,2,1,pilot),3);
  const [leader,wing,boat]=sim.enemies;
  assert.equal(sim.tactics.getBrain(wing.id).leaderId,leader.id);
  assert.equal(leader.hp,70);
  assert.equal(boat.hp,128);
  assert.equal(boat.kind,'gunboat');
  assert.equal(boat.position.y,0);
  const ids=sim.enemies.map(e=>e.id);
  sim.tactics.unregisterEnemy(leader.id);
  sim.enemies.shift();
  assert.equal(sim.reinforce(1,2,1,pilot),0);
  assert.equal(sim.reinforce(2,3,0,pilot),3);
  assert.equal(sim.reinforce(3,1,0,pilot),1);
  assert.equal(sim.reinforce(2,3,0,pilot),0);
  assert.equal(new Set([...ids,...sim.enemies.map(e=>e.id)]).size,7);
  const slots=new Set();
  for(const unit of sim.enemies){
    const delta=pilot.clone().sub(unit.position).setY(0);
    assert(delta.length()>800 && delta.length()<1050);
    assert(delta.normalize().dot(unit.velocity.clone().normalize())>.999);
    assert.deepEqual(unit.position,unit.mesh.position);
    slots.add(sim.tactics.getBrain(unit.id).index);
  }
  assert.equal(slots.size,sim.enemies.length);
});

test('High terrain raises incoming aircraft and a landlocked pilot receives no phantom gunboat',()=>{
  const sim=rescue('cadet');
  sim.world.getIslandCollisionHeight=()=>860;
  assert.equal(sim.reinforce(1,1,1,pilot),1);
  assert.equal(sim.enemies[0].hp,37);
  assert(sim.enemies[0].position.y>=960);
  assert.equal(sim.scene.children.length,1);
  sim.world.getIslandCollisionHeight=()=>-10;
  assert.equal(sim.reinforce(1,1,1,pilot),0);
});

test('Gunboats leave room for the complete patrol circle and mission objectives',()=>{
  const sim=rescue();
  const reference=rescue();
  reference.reinforce(1,0,1,pilot);
  const first=reference.enemies[0].position;
  sim.world.islands.push({x:first.x,z:first.z+130,radius:60});
  assert.equal(sim.reinforce(1,0,1,pilot),1);
  const second=sim.enemies[0].position;
  assert(Math.hypot(second.x-first.x,second.z-first.z-130)>=250);
  const protectedSite=rescue();
  protectedSite.objectives.push({position:first});
  assert.equal(protectedSite.reinforce(1,0,1,pilot),1);
  assert(protectedSite.enemies[0].position.distanceTo(first)>=200);
});

test('Invalid wave numbers and nonfinite inputs cannot grow the encounter',()=>{
  const sim=rescue();
  for(const wave of [-1,0,1.2,4,Infinity,NaN])assert.equal(sim.reinforce(wave,1,1,pilot),0);
  assert.equal(sim.reinforce(1,Infinity,NaN,pilot),0);
  assert.equal(sim.reinforce(1,1,0,new Vector3(NaN,0,0)),0);
  for(const wave of [1,2,3])assert.equal(sim.reinforce(wave,1e6,1e6,pilot),4);
  assert.equal(sim.enemies.length,12);
});
