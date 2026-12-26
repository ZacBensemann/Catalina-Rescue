import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Scene,Vector3,Quaternion,ShaderLib,RepeatWrapping,LinearMipmapLinearFilter} from 'three';
import {SceneryContacts} from '../src/world/SceneryContacts.ts';
import {milfordRunway,milfordCourse,milfordGrid,milfordHeight} from '../src/world/MilfordGrid.ts';
import {createMilfordAirport,updateMilfordWindsocks} from '../src/graphics/MilfordAirport.ts';

const raw=readFileSync(new URL('../public/milford.bin',import.meta.url));
const grid=milfordGrid(new Int16Array(raw.buffer,raw.byteOffset,raw.length/2));
const rotation=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),milfordCourse);

for(const detailed of [false,true])test('NZMF strip, apron, cruise berth and fixture budget · detailed '+detailed,t=>{
  const labels=[];
  const ctx=new Proxy({fillText:text=>labels.push(text)},{get:(obj,key)=>obj[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const scene=new Scene(),contacts=new SceneryContacts();
  const lights=createMilfordAirport(scene,contacts,detailed);
  const hit=(x,d,model='cessna',y=4.5)=>{
    const p=milfordRunway(x,d,y);
    if(y===4.5)assert.ok(Math.abs(milfordHeight(grid,p.x,p.z)-3)<1e-5);
    contacts.begin(p,rotation);
    return contacts.check(p,rotation,model);
  };
  assert.deepEqual(labels.slice(0,2),['29','11']);
  assert.ok(labels.some(label=>label.includes('PIOPIOTAHI')));
  for(let d=-383;d<=383;d+=3){
    for(const x of [-8,0,8])assert.equal(hit(x,d,'catalina'),'');
    if(Math.abs(d)<=230)assert.equal(hit(60,d,'catalina'),'');
  }
  for(const d of [-99,-12,98])for(let x=0;x<78;x+=2)assert.equal(hit(x,d,'catalina'),'');
  assert.equal(hit(124,39),'Flight service tower');
  assert.equal(hit(137,0),'Milford terminal');
  assert.equal(hit(100,208),'Parked helicopter');
  assert.equal(hit(100,52),'Scenic flight aircraft');
  assert.equal(hit(36,298),'Windsock mast');
  for(const d of [680,725]){
    for(const x of [247,257])for(const z of [d-16,d+16]){
      const p=milfordRunway(x,z);
      assert.equal(milfordHeight(grid,p.x,p.z),null);
    }
    assert.equal(hit(252,d,'cessna',1.6),'Cruise ferry');
  }
  assert.equal(lights.visible,false);
  const {position,endSign}=lights.children[0].geometry.attributes;
  let bars=0,socks=0,draws=0;
  for(let i=0;i<position.count;i++){
    if(!endSign.getX(i))continue;
    bars++;
    assert.equal(position.getZ(i),383.5*endSign.getX(i));
    assert.ok(Math.abs(position.getX(i))<8);
  }
  assert.equal(bars,12);
  updateMilfordWindsocks(lights,7,-6,4);
  scene.updateMatrixWorld();
  scene.traverseVisible(node=>{
    if(!node.isMesh)return;
    draws++;
    if(node.isInstancedMesh){
      assert.ok(node.count<720);
      assert.ok(node.instanceMatrix.array.every(Number.isFinite));
    }
    if(node.name!=='NZMF · Windsock')return;
    socks++;
    const v=new Vector3(0,0,1).transformDirection(node.matrixWorld);
    assert.ok(v.y<0);
    assert.ok(v.setY(0).normalize().dot(new Vector3(7,0,-6).normalize())>.98);
  });
  assert.equal(socks,2);
  assert.ok(draws<=7);
  const tiles=new Set();
  for(const name of ['Runway 29/11','Infield','Scenic apron']){
    const {material}=scene.getObjectByName('NZMF · '+name);
    const shader={...ShaderLib.lambert,uniforms:{}};
    material.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.includes('texture2D(milfordTile,'));
    assert.ok(shader.vertexShader.includes('vPaving=position.xy'));
    tiles.add(shader.uniforms.milfordTile.value);
  }
  assert.equal(tiles.size,1);
  const [tile]=tiles;
  assert.equal(tile.wrapS,RepeatWrapping);
  assert.equal(tile.wrapT,RepeatWrapping);
  assert.equal(tile.minFilter,LinearMipmapLinearFilter);
  assert.equal(tile.generateMipmaps,true);
  assert.ok(tile.image.data.byteLength<=256*256*4);
  let released=0;
  tile.addEventListener('dispose',()=>released++);
  scene.getObjectByName('NZMF · Infield').material.dispose();
  assert.equal(released,1);
});
