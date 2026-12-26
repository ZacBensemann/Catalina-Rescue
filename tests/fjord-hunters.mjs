import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FjordHunters} from '../src/game/FjordHunters.ts';
import {fjordRoutes} from '../src/game/FjordRoutes.ts';
import {milfordGrid,milfordHeight} from '../src/world/MilfordGrid.ts';

const raw=readFileSync(new URL('../public/milford.bin',import.meta.url));
const grid=milfordGrid(new Int16Array(raw.buffer,raw.byteOffset,raw.byteLength/2));
const terrain=(x,z)=>milfordHeight(grid,x,z);
const pilot=(speed=110)=>({id:'Lead',speed,x:-18000,y:160,z:-17000,onWater:false});
const dt=.05;
function startLock(f,p){
  for(let i=0;i<800 && f.lock<.15;i++){
    p.z-=p.speed*dt;
    assert.equal(f.step(dt,[p],0),undefined);
  }
  assert.equal(f.lockTarget,p.id);
  assert.ok(f.lock>=.15 && f.lock<.2);
}

for(const speed of [75,90,110,176])test('Straight escape at '+speed+' m/s invites a sustained visual tag',()=>{
  const f=new FjordHunters(terrain),p=pilot(speed);
  f.step(0,[p],0,0);
  assert.equal(f.hunters.length,2);
  assert.ok(f.hunters[0].x<p.x && f.hunters[1].x>p.x);
  let tag,seconds=0,contact=0;
  for(;seconds<45&&!tag;seconds+=dt){
    p.z-=speed*dt;
    tag=f.step(dt,[p],0);
    contact=f.lock?contact+dt:0;
  }
  assert.equal(tag,p.id);
  assert.ok(seconds>=14 && seconds<35);
  assert.ok(Math.abs(contact-2.5)<.001);
  assert.equal(f.lock,1);
  assert.equal(f.step(dt,[],1),p.id);
  f.reset();
  assert.equal(f.lock,0);
  assert.equal(f.lockTarget,undefined);
  assert.deepEqual(f.hunters,[]);
});

test('A nine degree per second break defeats a partial lock without an instant hunter reversal',()=>{
  const f=new FjordHunters(terrain),p=pilot();
  startLock(f,p);
  let yaw=0;
  for(let i=0;i<180;i++){
    yaw=Math.min(Math.PI,yaw+9*Math.PI/180*dt);
    p.x-=Math.sin(yaw)*p.speed*dt;
    p.z-=Math.cos(yaw)*p.speed*dt;
    assert.equal(f.step(dt,[p],0),undefined);
  }
  assert.equal(f.lock,0);
  assert.ok(f.hunters.every(h=>Math.abs(h.heading)<2.2));
});

test('A ridge blocks line of sight, mist shrinks the tag cone and a new pilot cannot inherit lock',()=>{
  for(const cause of ['ridge','mist','disconnect','replacement']){
    const p=pilot();
    let ridge=Infinity;
    const f=new FjordHunters((x,z)=>Math.abs(z-ridge)<22?400:terrain(x,z));
    startLock(f,p);
    if(cause==='ridge')ridge=p.z+80;
    if(cause==='replacement')p.id='New';
    f.step(dt,cause==='disconnect'?[]:[p],cause==='mist'?1:0);
    assert.equal(f.lock,0,cause);
    assert.equal(f.lockTarget,undefined);
    assert.equal(f.hunters.length,2);
  }
});

test('Two separated pilots draw distinct flanks without combining their locks',()=>{
  const f=new FjordHunters(terrain),left=pilot(),right={...pilot(),id:'Wing'};
  f.step(0,[left],0);
  left.x-=260;
  right.x+=260;
  let tagged;
  for(let i=0;i<720 && !tagged;i++){
    left.z-=left.speed*dt;
    right.z-=right.speed*dt;
    tagged=f.step(dt,[left,right],0);
    if(i===200){
      assert.ok(f.hunters[0].x<left.x && f.hunters[1].x>right.x);
    }
    if(tagged)assert.ok(i*dt>19);
  }
  assert.ok(tagged==='Lead' || tagged==='Wing');
});

for(const route of fjordRoutes)test(route.name+' · hunters bank clear of real terrain along the entire route',()=>{
  const f=new FjordHunters(terrain),p=pilot(176);
  const previous=[];
  let maxBank=0;
  for(let i=1;i<route.points.length;i++){
    const a=route.points[i-1],b=route.points[i];
    const steps=Math.round(Math.hypot(b.x-a.x,b.z-a.z)/(p.speed*dt));
    for(let j=0;j<steps;j++){
      for(const k of ['x','y','z'])p[k]=a[k]+(b[k]-a[k])*j/steps;
      f.step(dt,[p],i%3===0?.75:0,route.start.heading);
      for(const [index,h] of f.hunters.entries()){
        assert.ok(Object.values(h).every(Number.isFinite));
        assert.ok(h.y>(terrain(h.x,h.z)??0)+16);
        assert.ok(Math.abs(h.bank)<1.15 && Math.abs(h.pitch)<.6);
        const last=previous[index];
        if(last){
          const travel=Math.hypot(h.x-last.x,h.y-last.y,h.z-last.z);
          assert.ok(travel<201*dt && travel>84*dt,'no jump or frozen aircraft at '+i+': '+travel);
          assert.ok(Math.abs(h.bank-last.bank)<=1.101*dt);
        }
        maxBank=Math.max(maxBank,Math.abs(h.bank));
        previous[index]={...h};
      }
    }
  }
  assert.ok(maxBank>.45);
});
