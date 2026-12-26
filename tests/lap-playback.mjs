import test from 'node:test';
import assert from 'node:assert/strict';
import {lapPoint,lapBounds} from '../src/game/LapPlayback.ts';

const pose=(ms,x,y,z)=>[ms,x,y,z,0,0,0,1000];
const lap={times:[125,470,950,1200],poses:[
  pose(0,-70,200,130),pose(250,-70,275,30),pose(750,130,275,30),
  pose(1000,130,275,130),pose(1200,30,275,130)
]};

test('Decodes nonuniform samples, vertical speed and split times during backward scrubbing',()=>{
  assert.deepEqual(lapPoint(lap,1100),{x:8,y:27.5,z:13,heading:Math.PI*1.5,speed:50,gate:4});
  assert.deepEqual(lapPoint(lap,125),{x:-7,y:23.75,z:8,heading:0,speed:50,gate:2});
  assert.equal(lapPoint(lap,124.99).gate,1);
  assert.equal(lapPoint(lap,469.99).gate,2);
  assert.equal(lapPoint(lap,470).gate,3);
  assert.equal(lapPoint(lap,950).gate,4);
});

test('At a turn the heading follows the upcoming segment, clockwise from north',()=>{
  assert.equal(lapPoint(lap,0).heading,0);
  assert.equal(lapPoint(lap,250).heading,Math.PI/2);
  assert.equal(lapPoint(lap,750).heading,Math.PI);
  assert.equal(lapPoint(lap,1000).heading,Math.PI*1.5);
});

test('Clamps elapsed time and preserves final heading, speed and gate',()=>{
  assert.deepEqual(lapPoint(lap,-300),lapPoint(lap,0));
  assert.deepEqual(lapPoint(lap,NaN),lapPoint(lap,0));
  assert.deepEqual(lapPoint(lap,Infinity),{x:3,y:27.5,z:13,heading:Math.PI*1.5,speed:50,gate:4});
});

test('Comparison bounds include intermediate turns and exclude altitude',()=>{
  const other={times:[100],poses:[pose(0,-81,25000,-57),pose(100,0,23000,11)]};
  assert.deepEqual(lapBounds([lap,other]),{minX:-8.1,maxX:13,minZ:-5.7,maxZ:13});
});

test('Time-only records, single samples and parked aircraft remain finite',()=>{
  const empty={times:[25],poses:[]};
  assert.deepEqual(lapBounds([empty]),{minX:0,maxX:0,minZ:0,maxZ:0});
  assert.deepEqual(lapPoint(empty,0),{x:0,y:0,z:0,heading:0,speed:0,gate:1});
  const parked={times:[250],poses:[pose(0,123,17,-23)]};
  const point={x:12.3,y:1.7,z:-2.3,heading:0,speed:0,gate:1};
  assert.deepEqual(lapPoint(parked,100),point);
  parked.poses.push(pose(250,123,17,-23));
  assert.deepEqual(lapPoint(parked,100),point);
});
