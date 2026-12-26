import assert from 'node:assert/strict';
import test from 'node:test';
import {Scene,SRGBColorSpace} from 'three';
import {CockpitKneeboard} from '../src/graphics/CockpitKneeboard.ts';

function fixture(t){
  let now=0;
  t.mock.method(performance,'now',()=>now);
  const text=[];
  const ctx={
    arc(){},beginPath(){},fill(){},fillRect(){},
    fillText(value){text.push(value);}
  };
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>delete globalThis.document);
  const card=new CockpitKneeboard();
  const snap={missionState:'playing',sortie:'free',pacificMap:'spires',speedKnots:107.4,
    altitudeMeters:1247.7,headingDeg:359.8,throttlePct:73.1,verticalSpeedMs:-5.4,
    hullRatio:1,aoaDeg:4,objectives:[]};
  function tick(ms=200,changes={},key='F8'){
    text.length=0;
    now+=ms;
    Object.assign(snap,changes);
    card.update(snap,key);
    return text;
  }
  return {card,tick};
}

test('VR kneeboard face is centred on its attachment and releases all resources',t=>{
  const {card,tick}=fixture(t),{mesh}=card;
  const scene=new Scene();
  scene.add(mesh);
  assert.equal(mesh.visible,false);
  tick();
  assert.ok(mesh.visible);
  const {geometry,material}=mesh;
  geometry.computeBoundingBox();
  const {min,max}=geometry.boundingBox;
  assert.ok(Math.abs(max.z)<1e-6 && Math.abs(min.z+.01)<1e-6);
  assert.ok(Math.abs(max.x-.16)<1e-6 && Math.abs(max.y-.1)<1e-6);
  assert.equal(material.map.colorSpace,SRGBColorSpace);
  assert.equal(material.depthTest,true);
  let released=0;
  for(const item of [geometry,material,material.map])item.addEventListener('dispose',()=>released++);
  card.dispose();
  assert.equal(released,3);
  assert.equal(scene.children.length,0);
});

test('rounded readings, heading wrap, rate-limited uploads and rebound key hints',t=>{
  const {card,tick}=fixture(t);
  const text=tick(0);
  for(const label of ['TWIN SPIRES','107','1248','000°','73%','-5','F8  RECENTER','ESC  EXIT VR']){
    assert.ok(text.includes(label),label);
  }
  const version=card.mesh.material.map.version;
  assert.deepEqual(tick(200,{altitudeMeters:1247.9}),[]);
  assert.deepEqual(tick(80,{speedKnots:165}),[]);
  assert.equal(card.mesh.material.map.version,version);
  const change=tick(100,{headingDeg:-1,verticalSpeedMs:4},'F7');
  for(const label of ['165','359°','+4','F7  RECENTER'])assert.ok(change.includes(label),label);
  assert.equal(card.mesh.material.map.version,version+1);
  card.dispose();
});

test('stall direction overrides the instrument timer and clears on touchdown',t=>{
  const {card,tick}=fixture(t);
  tick();
  assert.ok(tick(10,{isStalling:true}).includes('STALL  /  EASE PULL'));
  assert.ok(tick(10,{aoaDeg:-20}).includes('STALL  /  EASE PUSH'));
  assert.ok(tick(10,{isOnWater:true}).includes('TWIN SPIRES'));
  assert.ok(tick(10,{isOnWater:false,isStalling:false,stallRatio:.83}).includes('NEAR STALL  /  EASE PUSH'));
  assert.deepEqual(tick(200,{stallRatio:.8}),[]);
  assert.ok(tick(10,{stallRatio:.72}).includes('TWIN SPIRES'));
  card.dispose();
});

test('flight guidance follows the active task and points to extraction when ready',t=>{
  const {card,tick}=fixture(t);
  const objectives=[
    {type:'extract',label:'Tender',bearingDeg:84.2,distance:2456},
    {type:'rescue',label:'Raft',bearingDeg:-8,distance:344}
  ];
  assert.ok(tick(0,{objectives,extractionReady:false}).includes('Raft  /  352°  /  344 m'));
  assert.ok(tick(200,{extractionReady:true}).includes('Tender  /  084°  /  2.5 km'));
  assert.ok(tick(200,{airfield:{hint:'Lower landing gear'}}).includes('Lower landing gear'));
  assert.ok(tick(200,{airfield:undefined,gate:{number:4,bearing:5,distance:42}}).includes('Gate 4  /  005°  /  42 m'));
  card.dispose();
});
