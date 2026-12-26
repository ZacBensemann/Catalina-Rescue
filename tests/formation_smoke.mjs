import assert from 'node:assert/strict';
import test from 'node:test';
import {Quaternion,Vector3} from 'three';
import {FormationSmoke} from '../src/game/FormationSmoke.ts';

function fixture(){
  const smoke=new FormationSmoke(),puffs=[];
  const f={position:new Vector3(43,87,-90),quaternion:new Quaternion(),leftEngineDamage:0,rightEngineDamage:0};
  const entities={spawnSoftSmoke(pos,color,start,end,life,opacity,drift){
    // CombatPlumes copies each emission before returning to the caller.
    puffs.push({pos:pos.clone(),color,start,end,life,opacity,drift:drift.clone()});
  }};
  return {smoke,f,puffs,step:dt=>smoke.update(dt,f,entities)};
}

test('each damaged radial emits from its collector through pitch, bank and yaw',()=>{
  const {f,puffs,step}=fixture();
  step(1);
  assert.equal(puffs.length,0);
  f.quaternion.setFromAxisAngle(new Vector3(1,2,3).normalize(),1.22);
  f.leftEngineDamage=30;
  step(1/60);
  f.rightEngineDamage=100;
  step(1/60);
  assert.equal(puffs.length,2);
  const inverse=f.quaternion.clone().invert();
  for(const [i,puff] of puffs.entries()){
    const local=puff.pos.clone().sub(f.position).applyQuaternion(inverse);
    assert.ok(local.distanceTo(new Vector3(i?4.66:-4.66,3.02,-2.095))<1e-8);
    assert.deepEqual(puff.drift.toArray(),[1,3,0]);
  }
  assert.equal(puffs[0].color,0x716b62);
  assert.equal(puffs[1].color,0x282422);
  assert.ok(puffs[1].opacity>puffs[0].opacity && puffs[1].life>puffs[0].life);
});

test('trail budget is six puffs per engine per second regardless of frame rate',()=>{
  for(const hz of [15,30,60,90,144]){
    const {f,puffs,step}=fixture();
    f.leftEngineDamage=f.rightEngineDamage=50;
    for(let i=0;i<hz*10;i++)step(1/hz);
    assert.equal(puffs.length,120,hz+' Hz');
    step(9);
    assert.equal(puffs.length,122);
    step(.01);
    assert.equal(puffs.length,122);
  }
});

test('repair stops smoke, paused updates are inert and reset clears both cooldowns',()=>{
  const {f,puffs,step,smoke}=fixture();
  f.rightEngineDamage=f.leftEngineDamage=70;
  for(const dt of [0,-1,NaN,Infinity])step(dt);
  assert.equal(puffs.length,0);
  step(.01);
  assert.equal(puffs.length,2);
  f.leftEngineDamage=0;
  step(.01);
  f.leftEngineDamage=10;
  step(.01);
  assert.equal(puffs.length,3);
  smoke.reset();
  step(.01);
  assert.equal(puffs.length,5);
  f.rightEngineDamage=f.leftEngineDamage=0;
  step(1);
  assert.equal(puffs.length,5);
});
