import test from 'node:test';
import assert from 'node:assert/strict';
import {Skydive} from '../src/game/Skydive.ts';

const ground=()=>0;
const advance=(s,seconds,turn=0,drive=0)=>s.step(seconds,turn,drive,false,ground);
function canopy(){
  const s=new Skydive(0,2000,0,0);
  s.step(9,0,0,true,ground);
  assert.equal(s.phase,'canopy');
  return s;
}

test('Partial turn holds a shallow bank while sustained hard turns accelerate into mirror-image spirals',()=>{
  const gentle=canopy(),left=canopy(),right=canopy();
  advance(gentle,4,.45);
  assert.ok(gentle.bank>0 && gentle.bank<.5 && gentle.vy> -7);
  advance(right,.25,1);
  assert.ok(right.bank>.35 && right.bank<1);
  const speed=right.airspeed;
  advance(right,3.75,1);
  advance(left,4,-1);
  assert.equal(right.manoeuvre,'spiral');
  assert.ok(right.airspeed>speed*2 && right.vy< -18 && right.pitch<-.25);
  assert.ok(right.bank>1.2 && right.yaw>Math.PI);
  assert.ok(Math.abs(left.x+right.x)<1e-6 && Math.abs(left.z-right.z)<1e-6);
  assert.ok(Math.abs(left.bank+right.bank)<1e-6);
  advance(right,6);
  assert.equal(right.manoeuvre,'glide');
  assert.ok(Math.abs(right.bank)<.01 && Math.abs(right.vy+5.5)<.1);
});

test('Rapid opposite steering taps cannot build a spiral without sustained bank',()=>{
  const s=canopy();
  for(let i=0;i<50;i++){
    advance(s,.1,i%2?-1:1);
    assert.ok(Math.abs(s.bank)<.32);
    assert.notEqual(s.manoeuvre,'spiral');
  }
  assert.ok(s.speed<8 && s.vy> -6);
  assert.ok(Math.abs(s.yaw)<.25,'alternating taps must not accumulate a one-sided turn');
});

test('A light brake during a steep spiral keeps the spiral cue until the wing levels',()=>{
  const s=canopy();
  advance(s,5,1,-.25);
  assert.ok(s.bank>.85 && s.vy< -15);
  assert.equal(s.manoeuvre,'spiral');
  advance(s,.75,0,-1);
  assert.ok(s.bank<.1);
  assert.equal(s.manoeuvre,'flare');
});

test('Speed bought in a dive powers a short climbing flare before the held brake stalls the wing',()=>{
  const fast=canopy(),slow=canopy();
  advance(fast,2,0,1);
  assert.equal(fast.manoeuvre,'dive');
  assert.ok(fast.speed>15 && fast.vy< -12 && fast.pitch<-.3);
  advance(fast,4,0,1);
  const entry=fast.speed;
  advance(fast,1,0,-1);
  advance(slow,1,0,-1);
  assert.ok(fast.speed<entry*.55 && fast.vy>3 && fast.pitch>.3);
  assert.equal(fast.manoeuvre,'flare');
  assert.ok(slow.vy<0);
  advance(fast,3,0,-1);
  assert.ok(fast.vy< -9 && fast.speed<.5);
  assert.equal(fast.manoeuvre,'stall');
  advance(fast,.5);
  assert.equal(fast.manoeuvre,'recovery');
  advance(fast,6);
  assert.equal(fast.manoeuvre,'glide');
  assert.ok(Math.abs(fast.speed-7)<.02 && Math.abs(fast.pitch)<.01);
});

test('Both roll directions pass continuously through inverted flight and recover without a camera wrap',()=>{
  for(const side of [-1,1]){
    const s=canopy();
    advance(s,.5,side,1);
    assert.notEqual(s.manoeuvre,'roll');
    let inverted=false;
    for(let i=0;i<5*60;i++){
      const bank=s.bank;
      advance(s,1/60,side,1);
      assert.ok(Math.abs(s.bank-bank)<.1);
      if(Math.cos(s.bank)<-.95){
        inverted=true;
        assert.equal(s.manoeuvre,'roll');
      }
    }
    assert.ok(inverted);
    assert.ok(s.bank*side>2*Math.PI && s.bank*side<2.5*Math.PI);
    advance(s,6);
    assert.ok(Math.abs(s.bank-side*2*Math.PI)<.01);
    assert.equal(s.manoeuvre,'glide');
    advance(s,4,-side,1);
    advance(s,5);
    assert.ok(Math.abs(s.bank)<.01);
  }
});

test('A direct steering reversal rearms one opposite roll without requiring a neutral frame',()=>{
  for(const side of [-1,1]){
    const s=canopy();
    advance(s,6,side,1);
    assert.ok(s.bank*side>2*Math.PI && s.bank*side<2.5*Math.PI);
    let rolls=0;
    for(let i=0;i<360;i++){
      const wasRolling=s.manoeuvre==='roll';
      advance(s,1/60,-side,1);
      if(!wasRolling && s.manoeuvre==='roll')rolls++;
    }
    assert.equal(rolls,1);
    advance(s,5);
    assert.ok(Math.abs(s.bank)<.01);
  }
});

test('Ground clearance blocks low rolls and a last-second brake cannot cancel a steep impact',()=>{
  const s=canopy();
  advance(s,5,0,1);
  const shelf=s.y-73;
  const ridge=()=>shelf;
  for(let i=0;i<500 && s.agl>10;i++){
    s.step(1/60,1,1,false,ridge);
    assert.notEqual(s.manoeuvre,'roll');
  }
  s.step(2,0,-1,false,ridge);
  assert.equal(s.phase,'landed');
  assert.equal(s.safe,false);
  assert.equal(s.score,0);
});

test('Canopy energy dissipates through repeated control reversals and matches 20 to 120 Hz',()=>{
  function run(hz){
    const s=canopy();
    const energy=()=>9.81*s.y+.5*s.airspeed**2;
    for(const [turn,drive,seconds] of [[0,1,5],[0,-1,1],[1,1,4],[-1,-1,2],[0,1,4],[0,-1,5],[0,0,6]]){
      for(let i=0;i<hz*seconds;i++){
        const before=energy(),bank=s.bank;
        advance(s,1/hz,turn,drive);
        assert.ok(energy()<=before+1e-7);
        assert.ok(Math.abs(s.bank-bank)<4.5/hz);
        assert.ok(s.airspeed<50 && s.speed>=0 && Math.abs(s.pitch)<=1);
      }
    }
    return [s.x,s.y,s.z,s.bank,s.pitch,s.vy,s.yaw];
  }
  const reference=run(120);
  for(const hz of [20,30,60]){
    run(hz).forEach((v,i)=>assert.ok(Math.abs(v-reference[i])<1e-6));
  }
});
