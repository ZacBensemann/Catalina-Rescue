import assert from 'node:assert/strict';
import test from 'node:test';
import {Twilight} from '../src/graphics/Twilight.ts';

test('Pacific sun rises east, transits north and sets west with the moon opposite',()=>{
  const sky=new Twilight();
  assert.ok(sky.sun.z<0 && sky.sun.y>.9);
  assert.equal(sky.daylight,1);
  assert.equal(sky.twilight,0);
  assert.ok(sky.key.dot(sky.sun)>.99999);
  for(const hour of [6,18]){
    sky.setHour(hour);
    assert.ok(Math.abs(sky.sun.y)<1e-12);
    assert.ok(hour===6 ? sky.sun.x>.99999 : sky.sun.x<-.99999);
    assert.equal(sky.intensity,0);
    assert.equal(sky.twilight,1);
    assert.ok(sky.daylight>0 && sky.daylight<1);
  }
  sky.setHour(24);
  assert.equal(sky.hour,0);
  assert.equal(sky.daylight,0);
  assert.equal(sky.intensity,1);
  assert.ok(sky.sun.y<-.9 && sky.key.dot(sky.moon)>.99999);
  assert.equal(sky.setHour(-.25).hour,23.75);
  assert.equal(sky.setHour(49.5).hour,1.5);
  assert.equal(sky.setHour(NaN).hour,12);
});

test('continuous solar, lunar and shadow directions through both handovers and midnight',()=>{
  const sky=new Twilight();
  const {sun,moon,key}=sky;
  const prevSun=sun.clone(),prevKey=key.clone();
  for(const hour of [0,6,18]){
    sky.setHour(hour-1);
    for(let second=-3599;second<=3600;second++){
      prevSun.copy(sun);
      prevKey.copy(key);
      const intensity=sky.intensity;
      sky.setHour(hour+second/3600);
      assert.equal(sky.sun,sun);
      assert.equal(sky.moon,moon);
      assert.equal(sky.key,key);
      assert.ok(Math.abs(sun.length()-1)<1e-12 && Math.abs(key.length()-1)<1e-12);
      assert.ok(Math.abs(moon.length()-1)<1e-12 && moon.dot(sun)<-.999999);
      assert.ok(key.y>.054);
      assert.ok(sun.distanceTo(prevSun)<.00008);
      assert.ok(key.distanceTo(prevKey)<.018);
      assert.ok(Math.abs(sky.intensity-intensity)<.0011);
      if(sky.intensity>0)assert.ok(key.dot(sun.y>0?sun:moon)>.999);
      for(const value of [sky.daylight,sky.twilight,sky.intensity])assert.ok(value>=0 && value<=1);
    }
  }
});
