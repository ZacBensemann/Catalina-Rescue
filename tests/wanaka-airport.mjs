import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Quaternion,Scene,Vector3} from 'three';
import {SceneryContacts} from '../src/world/SceneryContacts.ts';
import {wanakaCourse,wanakaGrid,wanakaHeight,wanakaRunway} from '../src/world/WanakaGrid.ts';
import {createWanakaAirport,updateWanakaWindsocks} from '../src/graphics/WanakaAirport.ts';

const data=readFileSync(new URL('../public/wanaka.bin',import.meta.url));
const grid=wanakaGrid(new Int16Array(data.buffer,data.byteOffset,data.byteLength/2));
const rotation=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),wanakaCourse);
function airport(t,detailed){
  const labels=[];
  const ctx=new Proxy({fillText:text=>labels.push(text)},{get:(obj,key)=>obj[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const scene=new Scene(),contacts=new SceneryContacts();
  const lights=createWanakaAirport(scene,contacts,detailed);
  const hit=(x,d,model='cessna')=>{
    const p=wanakaRunway(x,d,72.5);
    assert.ok(Math.abs(wanakaHeight(grid,p.x,p.z)-71)<1e-6);
    contacts.begin(p,rotation);
    return contacts.check(p,rotation,model);
  };
  return {scene,hit,lights,labels};
}

for(const detailed of [false,true]){
  test('NZWF clear runway, grass, taxiways and solid apron scenery · detailed '+detailed,t=>{
    const {hit,labels}=airport(t,detailed);
    assert.deepEqual(labels.slice(0,2),['11','29']);
    assert.ok(labels.some(label=>label.includes('MUSEUM')));
    for(let d=-600;d<=600;d+=5){
      for(const x of [-15,0,15])assert.equal(hit(x,d,'catalina'),'');
      if(Math.abs(d)<=460)for(const x of [-62,-47,-32])assert.equal(hit(x,d,'mitchell'),'');
      if(Math.abs(d)<=350)assert.equal(hit(65,d,'catalina'),'');
    }
    for(const d of [-324,0,324])for(let x=0;x<=96;x+=3)assert.equal(hit(x,d,'catalina'),'');
    assert.equal(hit(122,84),'Parked biplane');
    assert.equal(hit(172,0),'Aviation museum');
    assert.equal(hit(176,118),'Hangar collision');
    assert.equal(hit(42,421),'Windsock mast');
  });
}

test('NZWF day geometry is batched, windsocks face downwind and both light bars sit on thresholds',t=>{
  const {scene,lights}=airport(t,true);
  assert.equal(lights.visible,false);
  const lamps=lights.children[0].geometry.attributes;
  let ends=0,draws=0;
  for(let i=0;i<lamps.position.count;i++){
    const end=lamps.endSign.getX(i);
    if(!end)continue;
    assert.equal(lamps.position.getZ(i),end*600);
    assert.ok(Math.abs(lamps.position.getX(i))<=15);
    ends++;
  }
  assert.equal(ends,12);
  updateWanakaWindsocks(lights,8,-5,4);
  scene.updateMatrixWorld();
  let sleeves=0;
  scene.traverseVisible(node=>{
    if(node.isMesh){
      draws++;
      assert.ok(node.geometry.attributes.position.array.every(Number.isFinite));
    }
    if(node.name==='NZWF · Windsock'){
      const v=new Vector3(0,0,1).transformDirection(node.matrixWorld);
      assert.ok(v.y<0);
      assert.ok(v.setY(0).normalize().dot(new Vector3(8,0,-5).normalize())>.98);
      sleeves++;
    }
  });
  assert.equal(sleeves,2);
  assert.ok(draws<=9);
});
