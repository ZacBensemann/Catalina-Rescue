import test from 'node:test';
import assert from 'node:assert/strict';
import {DZ_X,DZ_Z,DZ_RADIUS,MIN_JUMP,MAX_RANGE,MOTUEKA,Skydive,distanceToDZ} from '../src/game/Skydive.ts';

import {jumpStart,jumpHint} from '../src/game/JumpRun.ts';
import {SceneryContacts} from '../src/world/SceneryContacts.ts';
import {Vector3} from 'three';

test('The jump run lines up with the grass target and prompts the pilot before passing it',()=>{
  const {x,y,z,yaw}=jumpStart();
  assert.ok(Math.abs(distanceToDZ(x,z)-3200)<.01);
  assert.match(jumpHint(x,y-11,z,yaw),/Climb/);
  const at=(d)=>jumpHint(x+Math.sin(yaw)*d,680,z-Math.cos(yaw)*d,yaw);
  assert.match(at(2885),/Jump now/);
  assert.match(at(3500),/Circle back/);
});

test('A jumper can clear a hangar roof, but cannot land inside the hangar',()=>{
  const contacts=new SceneryContacts();
  contacts.add('Hangar collision',new Vector3(-15,14,7),14,6,12,Math.PI/4);
  assert.equal(contacts.jumper(new Vector3(-15,19,7)),'');
  assert.equal(contacts.jumper(new Vector3(-15,16.8,7)),'Hangar collision');
  assert.equal(contacts.jumper(new Vector3(DZ_X,11,DZ_Z)),'');
});

const field=()=>11;
const jump=(range=0,altitude=800,yaw=0)=>
  new Skydive(DZ_X-Math.sin(yaw)*range,11+altitude,DZ_Z+Math.cos(yaw)*range,yaw);

test('Motueka coordinates, heading convention and steering agree with the jump gates',()=>{
  assert.equal(MIN_JUMP,600);
  assert.equal(MAX_RANGE,1600);
  assert.equal(distanceToDZ(DZ_X+30,DZ_Z+40),DZ_RADIUS);
  const north=jump(),east=jump(0,800,Math.PI/2),right=jump(),left=jump();
  north.step(1,0,0,false,field);
  east.step(1,0,0,false,field);
  right.step(1,1,0,false,field);
  left.step(1,-1,0,false,field);
  assert.ok(north.z<DZ_Z && north.x===DZ_X);
  assert.ok(east.x>DZ_X && Math.abs(east.z-DZ_Z)<1e-8);
  assert.ok(right.x>DZ_X && left.x<DZ_X);
  assert.ok(north.vy<0 && north.agl<800);
});

test('The reserve responds to actual terrain clearance, opens over two seconds and settles to canopy speed',()=>{
  const s=jump(0,800);
  const ridge=()=>250;
  while(s.phase==='freefall')s.step(.05,0,0,false,ridge);
  assert.equal(s.phase,'opening');
  assert.ok(s.agl<=240 && s.agl>237 && s.y>480);
  assert.ok(s.vy< -40 && s.vy>=-50);
  s.step(1,0,0,false,ridge);
  assert.equal(s.phase,'opening');
  assert.ok(s.vy> -32 && s.vy< -20);
  s.step(1,0,0,false,ridge);
  assert.equal(s.phase,'canopy');
  assert.equal(s.vy,-5.5);
});

test('A hands-off reserve landing can reach the field from a well-timed jump on course 222',()=>{
  const s=jump(315,700,222*Math.PI/180);
  s.step(55,0,0,false,field);
  assert.equal(s.phase,'landed');
  assert.equal(s.safe,true);
  assert.ok(s.distance<3 && s.score>850 && s.score<=900);
  const final={...s};
  s.step(20,1,1,true,()=>-1);
  assert.deepEqual({...s},final);
});

// Sample stick commands at 5 Hz, with no pose changes, even for the
// turnaround needed after leaving the aircraft directly over the field.
function steer(s,hz,manual){
  let turn=0,drive=0;
  for(let i=0;i<200*hz && s.phase!=='landed';i++){
    if(i%(hz/5)===0 && s.phase==='canopy'){
      const angle=Math.atan2(DZ_X-s.x,s.z-DZ_Z)-s.yaw;
      turn=Math.min(1,Math.max(-1,Math.atan2(Math.sin(angle),Math.cos(angle))*1.6));
      drive=s.distance<6?-1:s.distance>60?.8:s.distance<20?-.5:0;
    }
    s.step(1/hz,turn,drive,manual && i===0,field);
  }
  assert.equal(s.phase,'landed');
  assert.equal(s.safe,true);
  assert.ok(s.distance<5 && s.score>=930 && s.score<=1000);
  assert.ok(s.flare===1 && s.impactSpeed<=2.1 && s.y===11);
  return s.score;
}

test('An 800 m overhead jump can turn back and flare into the bullseye across frame rates',()=>{
  const scores=[20,30,60,120].map(hz=>steer(jump(),hz,false));
  assert.equal(new Set(scores).size,1);
});

test('Early deployment and forward glide reach the field from the far edge at minimum altitude',()=>{
  steer(jump(MAX_RANGE,MIN_JUMP),60,true);
});

test('Water, a fast unbraked arrival and a collision during inflation cannot earn points',()=>{
  const sea=jump(),fast=jump(),ridge=jump();
  sea.step(60,0,-1,false,()=>-1);
  fast.step(60,0,1,false,field);
  ridge.step(10,0,0,false,field);
  const height=ridge.y-2;
  ridge.step(.5,0,0,true,()=>height);
  for(const s of [sea,fast,ridge]){
    assert.equal(s.phase,'landed');
    assert.equal(s.safe,false);
    assert.equal(s.score,0);
  }
});

test('Independent drop zones use local AGL, distance and touchdown scoring',()=>{
  const reference=jump(321.5,780);
  assert.equal(reference.zone,MOTUEKA);
  reference.step(60,0,0,false,field);
  for(const zone of [{x:-1400,y:47,z:1900},{x:2000,y:71,z:-20000}]){
    const s=new Skydive(zone.x,zone.y+780,zone.z+321.5,0,zone);
    assert.equal(s.agl,780);
    assert.equal(s.distance,321.5);
    assert.equal(distanceToDZ(zone.x+30,zone.z+40,zone),50);
    const terrain=()=>zone.y;
    s.step(1,0,0,false,terrain);
    assert.equal(s.distance,distanceToDZ(s.x,s.z,zone));
    assert.ok(s.distance<321.5);
    s.step(60,0,0,false,terrain,()=>assert.fail('dry ground must not query lake height'));
    assert.equal(s.y,zone.y);
    assert.equal(s.safe,true);
    assert.ok(s.distance<1);
    assert.equal(s.score,reference.score);
  }
});

test('Hāwea reserve and splashdown follow the raised waterline without treating water as land',()=>{
  const lake=()=>-10;
  const surface=(x,z)=>z<300?65:0;
  const zone={x:0,y:65,z:0};
  const s=new Skydive(0,305,310,0,zone);
  s.step(.1,0,0,false,lake,surface);
  assert.equal(s.phase,'freefall');
  assert.ok(s.agl>300);
  s.step(1,0,0,false,lake,surface);
  assert.equal(s.phase,'opening');
  assert.equal(s.agl,s.y-65);
  s.step(60,0,0,false,lake,surface);
  assert.equal(s.phase,'landed');
  assert.equal(s.y,65);
  assert.equal(s.safe,false);
  assert.equal(s.score,0);
  const low=jump();
  low.step(60,0,0,false,lake);
  assert.equal(low.y,0);
  assert.equal(low.safe,false);
});
