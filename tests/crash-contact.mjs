import assert from 'node:assert/strict';
import test from 'node:test';
import {BoxGeometry,Group,Mesh,MeshBasicMaterial,Quaternion,Scene,Vector3} from 'three';
import {CrashFragments} from '../src/game/CrashFragments.ts';

const ground=()=>0;
const dt=1/60;

function wreck(t,height=4){
  const scene=new Scene(),source=new Group();
  const geometry=new BoxGeometry(1,1,1),paint=new MeshBasicMaterial();
  for(const [x,z] of [[0,0],[0,-5],[0,5],[-3,0],[3,0],[-8,0],[8,0]]){
    const skin=new Mesh(geometry,paint);
    skin.position.set(x,0,z);
    source.add(skin);
  }
  const pieces=new CrashFragments(scene,source,new Vector3(0,height,0),new Quaternion(),new Vector3(110,-24,0));
  assert.equal(scene.children.length,7);
  assert.equal(pieces.centerPiece,scene.getObjectByName('Crash fragment 0').position);
  t.after(()=>{
    pieces.dispose();
    assert.equal(pieces.centerPiece,undefined);
    assert.equal(scene.children.length,0);
    geometry.dispose();
    paint.dispose();
  });
  return pieces;
}

test('Each tumbling section reports its first descending impact once, before the response',t=>{
  for(const water of [false,true]){
    const pieces=wreck(t);
    const hits=[];
    const contact=(p,v,wet)=>{
      assert.equal(wet,water);
      assert.equal(p.y,0);
      assert(v.y<0);
      hits.push({p,v,y:v.y});
    };
    for(let i=0;i<360;i++)pieces.update(dt,ground,water,contact);
    assert.equal(hits.length,7);
    assert.equal(new Set(hits.map(hit=>hit.p.x)).size,7);
    assert(hits[0].v.x>11 && hits[0].v.y < -6);
    assert(hits.every(hit=>hit.v.y===hit.y && hit.p.y===0));
  }
});

test('Centre section skids on the runway, sheds speed, and stops without creeping',t=>{
  const pieces=wreck(t);
  const center=pieces.centerPiece;
  let hit;
  for(let i=0;i<180 && !hit;i++)pieces.update(dt,ground,false,p=>{hit??=p;});
  assert(hit);
  pieces.update(.25,ground);
  const first=center.x;
  pieces.update(.25,ground);
  assert(first-hit.x>1);
  assert(center.x>first && center.x-first<first-hit.x);
  for(let i=0;i<24;i++)pieces.update(.25,ground);
  const settled=center.clone();
  assert(settled.y>0 && settled.y<1);
  pieces.update(.25,ground);
  assert.deepEqual(center,settled);
});

test('Water arrests lateral travel and debris sinks through waves without rebounding',t=>{
  const pieces=wreck(t);
  const center=pieces.centerPiece;
  let hit;
  for(let i=0;i<180 && !hit;i++)pieces.update(dt,ground,true,p=>{hit??=p;});
  assert(hit);
  for(let i=0;i<120;i++){
    const previous=center.y;
    pieces.update(dt,()=>Math.sin(i*.4),true);
    assert(center.y<previous);
  }
  assert(center.y < -2);
  assert(center.x>hit.x && center.x-hit.x<2);
});

test('Coarse and fine steps agree, and a below-surface start still throws sections clear',t=>{
  const slow=wreck(t,0),fast=wreck(t,0);
  let hits=0;
  slow.update(.1,ground,true,()=>hits++);
  assert.equal(hits,0);
  assert(slow.centerPiece.y>0);
  for(let i=1;i<30;i++)slow.update(.1,ground,true,()=>hits++);
  for(let i=0;i<360;i++)fast.update(1/120,ground,true);
  assert.equal(hits,7);
  assert(slow.centerPiece.distanceTo(fast.centerPiece)<.4);
});
