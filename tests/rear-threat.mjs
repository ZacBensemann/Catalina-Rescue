import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion,Vector3} from 'three';
import {RearThreat} from '../src/game/RearThreat.ts';

const origin=new Vector3(323,450,-739);
const up=new Vector3(0,1,0);
function contact(slot,x,y,z,heading=0){
  const delta=new Vector3(x,y,z).applyAxisAngle(up,heading);
  const nose=delta.clone().normalize().negate();
  const quaternion=new Quaternion().setFromUnitVectors(new Vector3(0,0,-1),nose);
  const motion={position:origin.clone().add(delta),velocity:nose.multiplyScalar(80),quaternion};
  return {id:'pilot'+slot,slot,hp:100,life:1,pose:[1],motion};
}
function fixture(...contacts){
  const own=contact(0,0,0,40);
  const state={id:'arena',rows:[own,...contacts]};
  const arena={state,own,motionFor:id=>state.rows.find(row=>row.id===id)?.motion};
  const tracker=new RearThreat();
  return {own,state,read:(heading=0)=>tracker.update(arena,origin,heading)};
}

test('pilot clock follows yaw, reports signed relative altitude and slant distance',()=>{
  for(const heading of [0,-Math.PI/2,Math.PI,Math.PI/2]){
    for(const [x,clock] of [[-200,8],[-110,7],[0,6],[110,5],[200,4]]){
      const other=contact(1,x,-60,190,heading);
      const {read}=fixture(other);
      const result=read(heading);
      assert.equal(result.clock,clock);
      assert.equal(result.altitude,-60);
      assert.ok(Math.abs(result.distance-Math.hypot(x,60,190))<1e-6);
      assert.equal(other.motion.position.y,390);
    }
  }
});

test('requires a visible live pursuing hostile, supports FFA and excludes teammates',()=>{
  const other=contact(1,0,70,150);
  const {read,state,own}=fixture(other);
  assert.equal(read().altitude,70);
  own.team=other.team='blue';
  assert.equal(read(),undefined);
  other.team='red';
  assert.equal(read().id,other.id);
  for(const row of [own,other]){
    row.bailed=true;
    assert.equal(read(),undefined);
    row.bailed=false;
    row.hp=0;
    assert.equal(read(),undefined);
    row.hp=100;
  }
  state.winner='red';
  assert.equal(read(),undefined);
  delete state.winner;
  other.pose=null;
  assert.equal(read(),undefined);
  other.pose=[1];
  other.motion=undefined;
  assert.equal(read(),undefined);
});

test('front, beam, overhead, stationary, crossing and receding contacts are silent',()=>{
  for(const xyz of [[0,0,-50],[100,0,0],[1,150,1],[0,0,0],[0,0,601]]){
    assert.equal(fixture(contact(1,...xyz)).read(),undefined);
  }
  const other=contact(1,0,0,120);
  const {read}=fixture(other);
  for(const speed of [0,6,-60]){
    other.motion.velocity.set(0,0,-speed);
    assert.equal(read(),undefined);
  }
  other.motion.velocity.set(0,0,-80);
  other.motion.quaternion.setFromAxisAngle(up,Math.PI/2);
  assert.equal(read(),undefined);
});

test('prioritizes aligned fire and changes only for a materially better pursuer',()=>{
  const a=contact(1,0,0,200),b=contact(2,0,0,155);
  b.motion.quaternion.setFromAxisAngle(up,.68);
  const {read,state}=fixture(a,b);
  assert.equal(read().id,a.id);
  state.rows.reverse();
  b.motion.quaternion.identity();
  b.motion.position.z=origin.z+190;
  assert.equal(read().id,a.id);
  b.motion.position.z=origin.z+120;
  assert.equal(read().id,b.id);
  b.hp=0;
  assert.equal(read().id,a.id);
});

test('retains clock and range across small movements but never across lives or rooms',()=>{
  for(const reset of ['own','enemy','room','distance']){
    const other=contact(1,46,0,200);
    const {read,state,own}=fixture(other);
    assert.equal(read().clock,6);
    other.motion.position.x=origin.x+58;
    assert.equal(read().clock,6);
    other.motion.position.x=origin.x+80;
    assert.equal(read().clock,5);
    other.motion.position.copy(origin).z+=620;
    assert.equal(read().clock,6);
    if(reset==='own')own.life++;
    if(reset==='enemy')other.life++;
    if(reset==='room')state.id='next';
    if(reset==='distance')other.motion.position.z+=31;
    assert.equal(read(),undefined);
  }
});
