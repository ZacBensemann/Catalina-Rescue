import assert from 'node:assert/strict';
import test from 'node:test';
import {TasmanRescue} from '../src/game/TasmanRescue.ts';

test('An inherited press cannot send SOS, and expiry is final',()=>{
  const rescue=new TasmanRescue();
  assert.deepEqual(rescue.status,{phase:'signal',seconds:30,distance:180,progress:0});
  rescue.step(29.99,true);
  assert.equal(rescue.status.seconds,1);
  rescue.step(.01,true);
  rescue.step(1,false);
  rescue.step(1,true);
  assert.deepEqual(rescue.status,{phase:'lost',seconds:0,distance:180,progress:0});
});

test('A late SOS starts a fresh approach, then a new press guides the pickup',()=>{
  const rescue=new TasmanRescue();
  rescue.step(29.95,false);
  rescue.step(6,true);
  assert.deepEqual(rescue.status,{phase:'approach',seconds:6,distance:110,progress:70/180});
  rescue.step(6,false);
  assert.deepEqual(rescue.status,{phase:'flare',seconds:18,distance:40,progress:140/180});
  rescue.step(17.9,false);
  rescue.step(3,true);
  assert.deepEqual(rescue.status,{phase:'pickup',seconds:3,distance:20,progress:160/180});
  rescue.step(1,false);
  rescue.step(2,true);
  rescue.step(100,false);
  assert.deepEqual(rescue.status,{phase:'saved',seconds:0,distance:0,progress:1});
});

test('Neither holding SOS nor pressing before the flare prompt can complete the pickup',()=>{
  for(const held of [true,false]){
    const rescue=new TasmanRescue();
    rescue.step(.1,false);
    rescue.step(1,true);
    rescue.step(10,held);
    rescue.step(3,true);
    assert.equal(rescue.status.phase,'flare');
    assert.equal(rescue.status.seconds,16);
    rescue.step(16,true);
    assert.deepEqual(rescue.status,{phase:'lost',seconds:0,distance:40,progress:140/180});
  }
});

test('A long frame crosses both the approach and second deadline without a phantom flare',()=>{
  const rescue=new TasmanRescue();
  rescue.step(.1,false);
  rescue.step(35,true);
  assert.equal(rescue.status.phase,'lost');
  assert.equal(rescue.status.distance,40);
});

test('Phase changes and continuous travel agree at different frame rates',()=>{
  for(const hz of [20,30,60,90,120,144]){
    const rescue=new TasmanRescue();
    rescue.step(1/hz,false);
    for(let i=0;i<18*hz;i++){
      const {progress}=rescue.status;
      rescue.step(1/hz,i===0 || i===12*hz);
      assert.ok(rescue.status.progress>=progress && rescue.status.progress<=1);
      if(i+1===12*hz)assert.deepEqual(rescue.status,{phase:'flare',seconds:18,distance:40,progress:140/180});
    }
    assert.equal(rescue.status.phase,'saved');
  }
});
