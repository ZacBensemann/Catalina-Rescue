import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion,Vector3} from 'three';
import {arenaPosition,joinPosition} from '../src/game/JoinPosition.ts';

test('Sixteen arena pilots enter in opposing pairs on separated inward tracks',()=>{
  const starts=[];
  for(let slot=0;slot<16;slot++){
    const {pos,heading}=arenaPosition(slot);
    assert.equal(pos.y,550);
    const target=new Vector3(0,0,-460).applyAxisAngle(new Vector3(0,1,0),heading).add(pos);
    assert.ok(target.distanceTo(new Vector3(0,550,0))<1e-6);
    for(const p of starts)assert.ok(p.distanceTo(pos)>179);
    if(slot%2)assert.ok(starts.at(-1).distanceTo(pos)>919);
    starts.push(pos);
  }
});

test('A full formation clears the lead and all fourteen other wingmen on level ground',()=>{
  const lead={pos:new Vector3(0,350,0),vel:new Vector3(60,0,-10),quat:new Quaternion()};
  const starts=[lead.pos];
  for(let slot=0;slot<15;slot++){
    const {pos}=joinPosition(lead,slot,()=>0,[]);
    for(const p of starts)assert.ok(p.distanceTo(pos)>60);
    starts.push(pos);
  }
});
