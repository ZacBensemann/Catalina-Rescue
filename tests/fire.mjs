import test from 'node:test';
import assert from 'node:assert/strict';
import {ignite,advanceFire} from '../server/fire.mjs';

function burning(side=0){
  const row={at:0,hp:72,throttle:1,engines:side?[0,100]:[100,0]};
  ignite(row,side);
  let now=0;
  function run(ms,delay=0){
    // The relay runs at 20 Hz. Keep pose age independent of simulation time.
    for(let i=0;i<ms;i+=50){
      now+=50;
      row.at=now-delay;
      if(advanceFire(row,.05,now))return true;
    }
    return false;
  }
  return {row,run};
}

test('Fire allows four seconds to react before damaging the hull and then the burning wing',()=>{
  for(const side of [0,1]){
    const {row,run}=burning(side);
    assert.equal(row.fire.mask,1<<side);
    run(4000);
    assert.equal(row.hp,72);
    run(8000);
    assert.equal(row.hp,56);
    run(2000);
    assert.equal(row.hp,46);
    assert.equal(row.surfaces[side],10);
    assert.equal(row.surfaces[1-side],0);
    assert.equal(row.surfaces[2],0);
    assert.equal(run(10000),true);
    assert.equal(row.hp,0);
    assert.equal(row.fire,undefined);
  }
});

test('A second burning engine cannot reset the grace period',()=>{
  const {row,run}=burning();
  run(5000);
  const age=row.fire.age;
  row.engines[1]=100;
  ignite(row,1);
  assert.equal(row.fire.mask,3);
  assert.equal(row.fire.age,age);
  row.throttle=.1;
  run(3000);
  assert.equal(row.fire,undefined);
  assert.deepEqual(row.engines,[100,100]);
});

test('Power above idle or a stale pose interrupts suppression',()=>{
  for(const stale of [true,false]){
    const {row,run}=burning();
    row.throttle=.1;
    run(2950);
    if(!stale)row.throttle=.11;
    run(50,stale?501:0);
    assert.equal(row.fire.idle,0);
    row.throttle=0;
    run(2950);
    assert.ok(row.fire);
    run(50);
    assert.equal(row.fire,undefined);
  }
});

test('Moored repair suppresses fire before engine repair finishes',()=>{
  const {row,run}=burning();
  row.repairStart=0;
  run(3000);
  assert.equal(row.fire,undefined);
  assert.equal(row.hp,72);
  assert.deepEqual(row.engines,[100,0]);
});
