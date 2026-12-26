import assert from 'node:assert/strict';
import test from 'node:test';
import {CrewFlood} from '../src/game/CrewFlood.ts';
import {advanceFlood} from '../server/flood.mjs';

function leaking(){
  const flood=new CrewFlood();
  flood.breach();
  return flood;
}

test('An intact hull is inert and repeated breaches cannot reset the sinking clock',()=>{
  const f=new CrewFlood();
  f.step(30,true,0,true,true,false);
  assert.equal(f.status,undefined);
  f.breach();
  f.step(19.9,true,0,true,true,false);
  f.breach();
  assert.deepEqual(f.status,{phase:'ready',water:99.5,seconds:1});
  f.step(.1,true,0,true,true,false);
  f.breach();
  f.step(8,true,0,true,true,true);
  f.step(200,false,0,true,true,false);
  assert.deepEqual(f.status,{phase:'sunk',water:100,seconds:0});
});

test('Planing, displacement, airborne draining and pumping match the arena rates',()=>{
  const f=leaking();
  const row={leak:true,hp:90,at:0,pose:[0,2,0,0,0,0,1,0,0,0]};
  for(const [seconds,wet,speed,pump] of [
    [10,true,16,false],[5,true,15,false],[7,false,48,false],[2,true,5,true]
  ]){
    row.pose[7]=speed;
    row.onWater=wet;
    row.repairStart=pump?0:undefined;
    advanceFlood(row,seconds,0);
    f.step(seconds,wet,speed*1.94384,true,true,pump);
    assert.equal(f.status.water,row.flood);
  }
  assert.deepEqual(f.status,{phase:'pumping',water:18,seconds:6});
});

test('The hull can drain completely in flight and leak again without another hit',()=>{
  const f=leaking();
  f.step(3,true,0,true,true,false);
  f.step(50,false,85,true,false,false);
  assert.deepEqual(f.status,{phase:'air',water:0,seconds:0});
  f.step(1,true,0,true,true,false);
  assert.deepEqual(f.status,{phase:'ready',water:5,seconds:19});
});

test('A single tap starts eight uninterrupted seconds even with more than 80% water aboard',()=>{
  const f=leaking();
  f.step(19,true,0,true,true,false);
  f.step(.1,true,14.99,true,true,true);
  f.breach();
  f.step(6.9,true,0,true,true,false);
  assert.deepEqual(f.status,{phase:'pumping',water:25,seconds:1});
  f.step(1,true,0,true,true,false);
  assert.deepEqual(f.status,{phase:'sealed',water:0,seconds:3});
  f.step(2.99,true,45,false,false,false);
  assert.equal(f.status.seconds,1);
  f.step(.01,true,0,true,true,false);
  assert.equal(f.status,undefined);
  f.breach();
  f.step(1,true,0,true,true,false);
  assert.equal(f.status.water,5);
});

test('Speed, attitude, power and takeoff each cancel pumping until a fresh tap',()=>{
  for(const [phase,wet,speed,upright,idle] of [
    ['slow',true,15,true,true],['slow',true,0,false,true],
    ['idle',true,0,true,false],['air',false,50,true,false]
  ]){
    const f=leaking();
    f.step(7,true,0,true,true,true);
    f.step(.1,wet,speed,upright,idle,true);
    assert.equal(f.status.phase,phase);
    f.step(.1,true,0,true,true,true);
    assert.equal(f.status.phase,'ready');
    f.step(.1,true,0,true,true,false);
    f.step(1,true,0,true,true,true);
    assert.equal(f.status.seconds,7);
  }
});

test('Frame rate does not change the sinking or repair deadlines',()=>{
  for(const hz of [20,30,60,90,120,144]){
    const a=leaking(),b=leaking();
    for(let i=0;i<20*hz;i++){
      assert.notEqual(a.status.phase,'sunk');
      a.step(1/hz,true,0,true,true,false);
      b.step(1/hz,true,0,true,true,i===0);
      if(i+1===8*hz)assert.deepEqual(b.status,{phase:'sealed',water:0,seconds:3});
      if(i+1===11*hz)assert.equal(b.status,undefined);
    }
    assert.deepEqual(a.status,{phase:'sunk',water:100,seconds:0});
  }
});

test('Invalid time cannot move the simulation, and a fresh breach interrupts sealed feedback',()=>{
  const f=leaking(),initial=f.status;
  for(const dt of [NaN,0,-1,Infinity])f.step(dt,true,0,true,true,true);
  assert.deepEqual(f.status,initial);
  f.step(9,true,0,true,true,true);
  assert.deepEqual(f.status,{phase:'sealed',water:0,seconds:2});
  f.breach();
  f.step(1,true,0,true,true,false);
  assert.deepEqual(f.status,{phase:'ready',water:5,seconds:19});
});
