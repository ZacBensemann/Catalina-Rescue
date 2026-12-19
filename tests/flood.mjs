import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceFlood} from '../server/flood.mjs';

function hull(y=2){
  return {hp:65,at:1000,leak:true,flood:0,pose:[0,y,0,0,0,0,1,0,0,0]};
}

test('Only fresh, valid water poses can advance a hull leak',()=>{
  for(const change of [{leak:false},{at:499},{pose:null},{pose:[0,NaN,0]}]){
    const r={...hull(),...change};
    assert.equal(advanceFlood(r,.1,1000),false);
    assert.equal(r.flood,0);
  }
  const r=hull();
  r.at=500;
  advanceFlood(r,.1,1000);
  assert.equal(r.flood,.5);
  r.repairStart=500;
  advanceFlood(r,.1,1001);
  assert.equal(r.flood,.5,'stale repair does not pump water');
});

test('Twenty seconds afloat with an untreated leak reaches the sinking threshold',()=>{
  const r=hull();
  for(let n=1;n<=400;n++){
    r.at=1000+n*50;
    assert.equal(advanceFlood(r,.05,r.at),n===400);
  }
  assert.equal(r.flood,100);
});

test('Water repair reverses flooding and stopping the pump resumes the leak',()=>{
  const r=hull();
  r.flood=10;
  r.repairStart=0;
  advanceFlood(r,.1,1000);
  assert.equal(r.flood,9);
  r.repairStart=undefined;
  advanceFlood(r,.1,1000);
  assert.equal(r.flood,9.5);
  r.repairStart=1000;
  for(let i=0;i<12;i++)advanceFlood(r,.1,1000);
  assert.equal(r.flood,0);
});

test('Flight drains slowly but the leak is still present on landing',()=>{
  const r=hull(300);
  r.flood=20;
  for(let i=0;i<10;i++)advanceFlood(r,.1,1000);
  assert.ok(Math.abs(r.flood-19)<1e-6);
  r.pose[1]=2;
  advanceFlood(r,.1,1000);
  assert.ok(Math.abs(r.flood-19.5)<1e-6);
});

test('Water contact follows waves within the altitude guard and falls back to the keel height',()=>{
  for(const [height,onWater,expected] of [
    [2.14,undefined,10.5],[2.16,undefined,9.9],
    [2,false,9.9],[6,true,10.5],[7,true,10.5],[7.01,true,9.9],
  ]){
    const r=hull(height);
    r.flood=10;
    if(onWater!==undefined)r.onWater=onWater;
    advanceFlood(r,.1,1000);
    assert.equal(r.flood,expected,`height ${height}, onWater ${onWater}`);
  }
});

test('Planing slows ingress above 15 m/s of horizontal speed only',()=>{
  const r=hull();
  r.onWater=true;
  r.pose.splice(7,3,9,3,-12);
  advanceFlood(r,.1,1000);
  assert.equal(r.flood,.5,'exactly 15 m/s remains at normal ingress');
  r.pose.splice(7,3,10,0,-12);
  advanceFlood(r,.1,1000);
  assert.equal(r.flood,.7,'planing adds 2% per second');
  r.pose.splice(7,3,0,0,-5);
  advanceFlood(r,.1,1000);
  assert.equal(r.flood,1.2,'slowing restores normal ingress');
});

test('An accepted mooring pumps on a wave crest even without a separate water flag',()=>{
  const r={...hull(4),repairStart:1000,flood:30};
  advanceFlood(r,.1,1000);
  assert.equal(r.flood,29);
  r.onWater=false;
  advanceFlood(r,.1,1000);
  assert.equal(r.flood,28.9,'explicit lift-off overrides the fallback');
});

test('Inactive hulls, broken velocity samples and invalid steps cannot change a life',()=>{
  for(const change of [{hp:0},{at:1001},{pose:[0,2,0]},{pose:[...hull().pose.slice(0,9),Infinity]}]){
    const r={...hull(),flood:99.9,...change};
    assert.equal(advanceFlood(r,.1,1000),false);
    assert.equal(r.flood,99.9);
  }
  const r={...hull(),flood:99.9};
  for(const dt of [0,-1,NaN,Infinity]){
    assert.equal(advanceFlood(r,dt,1000),false);
    assert.equal(r.flood,99.9);
  }
});

test('Alternating 33 and 34 ms steps reach the same sinking instant as 50 ms ticks',()=>{
  const r=hull();
  let elapsed=0;
  for(let i=0;i<600;i++){
    const ms=i%3===2?34:33;
    elapsed+=ms;
    r.at=1000+elapsed;
    assert.equal(advanceFlood(r,ms/1000,r.at),elapsed===20000);
    assert.equal(r.flood,elapsed/200);
  }
});
