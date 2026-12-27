import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {NatureMission} from '../src/game/NatureMission.ts';

const waveAt=(x,z)=>1.35*Math.sin(x*.037-z*.018)+.52*Math.cos(z*.049);
const launch=mode=>new NatureMission(mode,'lagoon',0,'veteran',()=>-10);
const sample=(position,onWater=false)=>({position,onWater,bankDeg:0,velocity:{x:0,y:0,z:0},waveAt});

function checkSurface(object,offset){
  const {x,y,z}=object.getWorldPosition(new Vector3());
  assert.ok(Math.abs(y-offset-waveAt(x,z))<1e-7);
}

test('A drifting search raft rides the swell at its own position without moving the search target',t=>{
  const m=launch('search');
  t.after(()=>m.dispose());
  const raft=m.group.children[0];
  for(const time of [1,5,11]){
    m.update(time,sample(m.spawn));
    checkSurface(raft,0);
    assert.equal(m.hud.progress,0);
  }
  m.update(3,sample(m.gates[0],true));
  assert.equal(m.hud.rescued,3);
});

test('Each emergency buoy samples the rotated water lane independently',t=>{
  const m=launch('emergency');
  t.after(()=>m.dispose());
  m.update(1,sample(m.spawn));
  const buoys=m.group.children[0].children.filter(item=>item.isGroup);
  assert.equal(buoys.length,10);
  for(const buoy of buoys)checkSurface(buoy,.4);
});

test('Freight pontoons follow the offset berth at both destinations and the optional relief stop',t=>{
  const m=launch('cargo');
  t.after(()=>m.dispose());
  const [primary,relief]=m.group.children;
  m.update(1,sample(m.spawn));
  checkSurface(primary.children[0],.5);
  assert.equal(relief.visible,false);
  m.update(4,sample(m.gates[0],true));
  assert.ok(relief.visible);
  for(const pier of [primary,relief]){
    checkSurface(pier.children[0],.5);
    assert.equal(pier.children[1].position.y,2.3);
  }
});
