import test from 'node:test';
import assert from 'node:assert/strict';
import {roundClock} from '../server/round-clock.mjs';

const started=123456;
const end=started+60000;
const battle=()=>({started,settings:{minutes:1},teams:{red:3,blue:2}});

test('Unlimited rounds never award a time victory',()=>{
  const a=battle();
  a.settings.minutes=0;
  assert.equal(roundClock(a,end+900000),undefined);
  assert.equal(a.winner,undefined);
});

test('Time counts down in whole seconds and only awards the lead at expiry',()=>{
  const a=battle();
  for(const [elapsed,seconds] of [[0,60],[999,60],[1000,59],[59999,1]]){
    assert.deepEqual(roundClock(a,started+elapsed),{seconds,overtime:false});
    assert.equal(a.winner,undefined);
  }
  assert.deepEqual(roundClock(a,end),{seconds:0,overtime:false});
  assert.equal(a.winner,'red');
});

test('A tied score stays in overtime until the first lead',()=>{
  const a=battle();
  a.teams.blue=3;
  for(const now of [end,end+23000]){
    a.clock=roundClock(a,now);
    assert.deepEqual(a.clock,{seconds:0,overtime:true});
    assert.equal(a.winner,undefined);
  }
  a.teams.blue++;
  a.clock=roundClock(a,end+23050);
  assert.deepEqual(a.clock,{seconds:0,overtime:true});
  a.teams.red=5;
  assert.deepEqual(roundClock(a,end+25000),{seconds:0,overtime:true});
  assert.equal(a.winner,'blue');
});

test('Control time takes precedence over kills, including fractional seconds',()=>{
  const a=battle();
  a.zone={red:16.5,blue:16.5};
  assert.deepEqual(roundClock(a,end),{seconds:0,overtime:true});
  assert.equal(a.winner,undefined);
  a.zone.blue=16.55;
  roundClock(a,end+50);
  assert.equal(a.winner,'blue');
});

test('An early victory records the remaining time and takes precedence at expiry',()=>{
  const a=battle();
  a.winner='blue';
  assert.deepEqual(roundClock(a,started+14500),{seconds:46,overtime:false});
  assert.deepEqual(roundClock(a,end),{seconds:46,overtime:false});
  assert.equal(a.winner,'blue');
});
