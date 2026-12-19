import test from 'node:test';
import assert from 'node:assert/strict';
import {wreckMotion} from '../src/game/WreckMotion.ts';

test('Wreck floods over ten seconds and smoke fades once',()=>{
  const start=wreckMotion(0,0);
  assert.deepEqual(start,{depth:0,roll:0,pitch:0,smoke:1});
  assert.deepEqual(wreckMotion(-1,0),start);
  let prior=start;
  for(let i=1;i<=360;i++){
    const next=wreckMotion(i/10,0);
    assert.ok(next.depth>=prior.depth && next.depth<=1.8);
    assert.ok(next.smoke<=prior.smoke && next.smoke>=0);
    assert.equal(next.smoke===0,i>=350);
    if(i>=100)assert.equal(next.depth,1.8);
    prior=next;
  }
});

test('Settled wreck keeps a stable list and rocks independently of frame history',()=>{
  const pose=wreckMotion(60,0);
  assert.ok(pose.roll>.35 && pose.roll<.43);
  assert.ok(wreckMotion(60,Math.PI).roll<-.35);
  assert.notEqual(wreckMotion(61,0).roll,pose.roll);
  assert.notEqual(wreckMotion(61,0).pitch,pose.pitch);
  assert.deepEqual(wreckMotion(60,0),pose);
});
