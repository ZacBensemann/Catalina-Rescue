import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceGunCooldown,nextGunCooldown} from '../src/game/GunTiming.ts';
import {arenaWeapons} from '../server/weapons.mjs';

function trigger(intervalMs){
  let remaining=0;
  return (dt,held=true)=>{
    remaining=advanceGunCooldown(remaining,dt);
    if(!held || remaining>0)return false;
    remaining=nextGunCooldown(remaining,1000/intervalMs);
    return true;
  };
}

for(const gun of Object.values(arenaWeapons)){
  const minimum=gun.id==='fifty_cal'?65:gun.intervalMs-25;
  for(const hz of [30,60,120]){
    test(gun.label+' holds intended cadence at '+hz+' Hz',()=>{
      const press=trigger(gun.intervalMs);
      let shots=0,last=-Infinity;
      // End on a common firing deadline for all three weapons.
      for(let frame=0;frame<=63*hz;frame++){
        if(!press(1/hz))continue;
        const time=1000*frame/hz;
        assert.ok(time-last>=minimum-1e-6);
        assert.ok(Math.abs(time-shots*gun.intervalMs)<1000/hz+1e-6);
        last=time;
        shots++;
      }
      assert.equal(shots,1+63000/gun.intervalMs);
    });
  }

  test(gun.label+' drops idle credit, resists rapid taps and bounds late frames',()=>{
    const press=trigger(gun.intervalMs);
    const interval=gun.intervalMs/1000;
    assert.ok(press(.05));
    assert.ok(!press(.01,false));
    assert.ok(!press(.01));
    assert.ok(!press(interval,false));
    assert.ok(press(.01));
    assert.ok(!press(interval-.001));
    assert.ok(press(.001));
    assert.ok(press(3));
    assert.ok(!press(0));
    assert.ok(!press((minimum-1)/1000));
    assert.ok(press(interval));
  });
}

test('Irregular frames cannot spend old firing credit after releasing the trigger',()=>{
  assert.equal(advanceGunCooldown(.1,1/10),0);
  assert.equal(advanceGunCooldown(.1,NaN),.1);
  assert.equal(advanceGunCooldown(.1,-1),.1);
  const late=advanceGunCooldown(.01,.03);
  assert.ok(late<0);
  assert.equal(advanceGunCooldown(late,.01),0);
  assert.equal(nextGunCooldown(0,10),.1);
});
