import assert from 'node:assert/strict';
import test from 'node:test';
import {Quaternion,Scene,Vector3} from 'three';
import {aviator} from '../src/entities/Aviator.ts';
import {LandPlane} from '../src/entities/LandPlane.ts';

for(const kit of ['period','civilian'])test(kit+' pilot fits the seat and batches into painted crew geometry',()=>{
  const full=aviator(kit),compact=aviator(kit,true);
  for(const g of [full,compact]){
    assert.deepEqual(Object.keys(g.attributes).sort(),['color','normal','position']);
    assert.equal(g.groups.length,0);
    assert.ok(g.index.count/3<=(g===full?1150:660));
    const {position,normal,color}=g.attributes;
    assert.ok(g.index.array.every(i=>i<position.count));
    assert.equal(position.count,color.count);
    assert.equal(position.count,normal.count);
    const v=new Vector3();
    let gloveL=false,gloveR=false;
    for(let i=0;i<position.count;i++){
      assert.ok(Math.abs(v.fromBufferAttribute(normal,i).length()-1)<1e-5);
      v.fromBufferAttribute(position,i);
      if(v.z<-.36 && v.y>-.44){
        if(v.x<0)gloveL=true;
        if(v.x>0)gloveR=true;
      }
    }
    assert.ok(gloveL && gloveR);
    assert.ok(color.array.every(c=>c>=0 && c<=1));
    g.computeBoundingBox();
    const {min,max}=g.boundingBox;
    assert.ok(min.y>-.7 && min.y<-.62 && max.y>.14 && max.y<.17);
    assert.ok(min.x>-.32 && max.x<.32 && min.z>-.59 && max.z<.24);
    g.dispose();
  }
});

test('land aircraft seat a single exterior pilot at the eye point and hide the entire pilot in first person',t=>{
  const gradient=()=>({addColorStop(){}});
  const context=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient},
    {get:(target,key)=>target[key]??(()=>{})});
  const old=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>context})};
  t.after(()=>{if(old)globalThis.document=old;else delete globalThis.document;});
  for(const model of ['cessna','spitfire','mustang','corsair','zero']){
    const plane=new LandPlane(new Scene(),model);
    const crew=plane.root.getObjectByName('Seated aviator');
    assert.ok(crew?.material.vertexColors && crew.position.equals(plane.eye),model);
    for(const cockpit of [false,true,false]){
      plane.sync(new Vector3(),new Quaternion(),1/60,.5,true,cockpit,false,135,310,1);
      const visible=[];
      plane.root.traverseVisible(o=>{if(o.name==='Seated aviator')visible.push(o);});
      assert.equal(visible.length,cockpit?0:1,model);
    }
  }
});
