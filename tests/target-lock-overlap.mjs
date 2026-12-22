import assert from 'node:assert/strict';
import test from 'node:test';
import {TargetLock} from '../src/ui/TargetLock.ts';

test('Overlapping fighters without a lead lock nearest first regardless of spawn order',()=>{
  const lock=new TargetLock();
  for(const distances of [[1800,1000],[1000,1800]]){
    lock.begin();
    for(const distance of distances){
      lock.consider({id:String(distance),kind:'fighter',inFront:true,hpRatio:1,distance},0,0);
    }
    lock.finish();
    lock.toggle();
    assert.equal(lock.id,'1000');
    lock.toggle();
  }
});
