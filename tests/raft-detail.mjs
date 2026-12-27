import test from 'node:test';
import assert from 'node:assert/strict';
import {Color,Scene,Vector3} from 'three';
import {Bailout} from '../src/game/Bailout.ts';

const world={getWaveHeight:()=>.75,getIslandCollisionHeight:()=>-4};
const sunk={x:4,y:0,z:0,signal:0,progress:0};
const pose=[4,0,0,0,0,0,1,0,0,0];

test('Aircrew grip both cord bundles, meet the landing datum and share one pilot batch',()=>{
  const scene=new Scene(),first=new Bailout(scene,pose),second=new Bailout(scene,pose);
  const pilot=first.root.getObjectByName('Parachute pilot');
  const other=second.root.getObjectByName('Parachute pilot');
  assert.equal(first.root.children.length,3);
  assert.equal(pilot.geometry,other.geometry);
  assert.equal(pilot.material,other.material);
  assert.equal(pilot.children.length,0);
  assert.ok(pilot.geometry.index.count/3<=1440);
  pilot.geometry.computeBoundingBox();
  assert.ok(Math.abs(pilot.geometry.boundingBox.min.y+1.1)<1e-6);
  const cords=first.root.children.find(child=>child.isLineSegments).geometry.attributes.position;
  const {position,color}=pilot.geometry.attributes;
  const hand=new Vector3(),vertex=new Vector3(),paint=new Color();
  for(let n=0;n<cords.count;n+=2){
    hand.fromBufferAttribute(cords,n);
    let glove=false;
    for(let i=0;i<position.count && !glove;i++){
      glove=vertex.fromBufferAttribute(position,i).distanceTo(hand)<.08 &&
        paint.fromBufferAttribute(color,i).getHex()===0x5b3926;
    }
    assert.ok(glove);
  }
  let disposed=0;
  for(const asset of [pilot.geometry,pilot.material])asset.addEventListener('dispose',()=>disposed++);
  first.dispose();
  assert.equal(disposed,0);
  second.dispose();
  assert.equal(disposed,2);
});

test('A water survivor appears immediately with a single detailed raft and a flare at the raised hand',()=>{
  const scene=new Scene(),rig=new Bailout(scene,pose);
  rig.update(0,world,0,1,undefined,sunk);
  const raft=rig.root.getObjectByName('Survivor raft');
  assert.deepEqual(rig.root.children.filter(part=>part.visible),[raft]);
  assert.equal(raft.children.length,0);
  const geometry=raft.geometry;
  assert.ok(geometry.index.count/3<=3200);
  geometry.computeBoundingBox();
  const {min,max}=geometry.boundingBox;
  assert.ok(min.y<-.46 && min.y>-.55 && max.y>.76);
  assert.ok(max.x-min.x<2.1 && max.z-min.z<2.7);
  const {position,color}=geometry.attributes;
  const signal=new Vector3(.42,.78,-.05),p=new Vector3(),c=new Color();
  let handle=false,vest=false;
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i);
    c.fromBufferAttribute(color,i);
    if(p.distanceTo(signal)<.04 && c.getHex()===0xcb2a16)handle=true;
    if(p.y>0 && Math.abs(p.x)<.24 && c.getHex()===0xff5910)vest=true;
  }
  assert.ok(handle && vest);
  rig.update(.02,world,1,1,undefined,{...sunk,signal:45});
  const flare=rig.root.getObjectByName('Distress flare');
  assert.ok(flare.visible);
  rig.update(.02,world,2,1,undefined,sunk);
  assert.ok(!flare.visible && raft.visible);
  rig.update(.02,world,3,1,undefined,{...sunk,savedBy:'wingman'});
  assert.ok(!rig.root.visible);
  rig.dispose();
});

test('The deck follows wave slope at any heading instead of passing through the surface',()=>{
  const sea={...world,getWaveHeight:(x,z)=>.13*x-.19*z};
  for(const [vx,vz] of [[0,-5],[5,0],[-6,3],[0,0]]){
    const rig=new Bailout(new Scene(),[4,0,0,0,0,0,1,vx,0,vz]);
    rig.update(.016,sea,1,1,undefined,sunk);
    const normal=new Vector3(0,1,0).applyQuaternion(rig.root.quaternion);
    assert.ok(normal.distanceTo(new Vector3(-.13,1,.19).normalize())<1e-6);
    rig.dispose();
  }
});

test('16 independent survivors share GPU assets until the last pickup',()=>{
  const scene=new Scene(),rigs=[];
  for(let i=0;i<16;i++){
    const rig=new Bailout(scene,pose);
    rig.update(0,world,1,1,undefined,{...sunk,x:i*5});
    rigs.push(rig);
  }
  const rafts=rigs.map(rig=>rig.root.getObjectByName('Survivor raft'));
  assert.equal(new Set(rafts).size,16);
  assert.equal(new Set(rafts.map(r=>r.geometry)).size,1);
  assert.equal(new Set(rafts.map(r=>r.material)).size,1);
  let disposed=0;
  for(const asset of [rafts[0].geometry,rafts[0].material])asset.addEventListener('dispose',()=>disposed++);
  for(let i=0;i<15;i++)rigs[i].dispose();
  assert.equal(disposed,0);
  assert.ok(rafts[15].visible);
  rigs[15].dispose();
  assert.equal(disposed,2);
  assert.equal(scene.children.length,0);
});
