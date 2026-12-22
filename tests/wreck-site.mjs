import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from 'three';
import {highlandHeight,highlands} from '../server/highlands.mjs';
import {FallingAircraft} from '../src/game/Breakup.ts';
import {locateWreck} from '../src/game/WreckSite.ts';

const sea=()=>-100;
const record=[8,0,-1,1,30,525,80,0,0,0,1,0,10,-70];
const summit=highlands.fjord.at(-1);

test('Direct impacts stay at the crash coordinates on water and land',()=>{
  const crash=record.with(3,0);
  for(const height of [-100,40]){
    const site=locateWreck(crash,()=>height);
    assert.deepEqual([site.x,site.y,site.z,site.water,site.delay],
      [30,Math.max(height,0),80,height<=0,0]);
    assert.ok(Number.isFinite(site.yaw));
  }
});

// Check the actual replay against the late-join calculation at mean sea level.
for(const [label,flight,terrain] of [
  ['sea',record,sea],
  ['ridge',record.with(2,1),(x,z)=>z<0?175:-100],
  ['Fjord summit',[8,0,1,1,summit.x,1700,summit.z,0,0,0,1,0,0,-75],
    (x,z)=>highlandHeight('fjord',summit,x-summit.x,z-summit.z)],
  ['high altitude',record.with(2,2).with(5,9000),sea],
]){
  test('Wreck matches the falling aircraft on '+label+' approach',()=>{
    const site=locateWreck(flight,terrain);
    assert.deepEqual(locateWreck(flight.with(1,75),terrain),site);
    const fall=new FallingAircraft([0,flight[2],...flight.slice(4)],new Scene());
    const world={getIslandCollisionHeight:terrain,getWaveHeight:()=>0};
    const noop=()=>{};
    const fx={spawnSoftSmoke:noop,spawnFireFlash:noop,spawnWaterSplash:noop,spawnExplosion:noop};
    const rate=fall.fallRate;
    let steps=0;
    try{
      while(!fall.impacted && steps<12000){
        fall.step(1/90,world,fx,0,0);
        steps++;
      }
      assert.ok(fall.impacted);
      assert.equal(site.water,fall.water);
      const p=fall.plane.root.position;
      assert.ok(Math.hypot(site.x-p.x,site.y-p.y,site.z-p.z)<.01);
      assert.ok(Math.abs(site.delay-steps/90/rate)<.001);
    }finally{
      fall.dispose();
    }
  });
}

test('Malformed wreck records are rejected before sampling terrain',()=>{
  for(const input of [[],record.slice(1),record.with(1,-1),record.with(2,0),
    record.with(3,3),record.with(5,22000),record.with(12,NaN),record.with(7,Infinity)]){
    assert.equal(locateWreck(input,()=>assert.fail('invalid record sampled terrain')),undefined);
  }
});
