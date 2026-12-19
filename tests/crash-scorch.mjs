import assert from 'node:assert/strict';
import test from 'node:test';
import {Group,Quaternion,Scene,Vector3} from 'three';
import {CrashBlast} from '../src/game/CrashBlast.ts';
import {CrashReplay} from '../src/game/CrashReplay.ts';

test('scorch conforms to a gentle grade, shares the haze draw and leaves particles intact',()=>{
  const scene=new Scene(), origin=new Vector3(900,14,-320);
  const ground=(x,z)=>14+.12*(x-900)-.08*(z+320);
  const bare=new CrashBlast(scene,origin,false);
  let queries=0;
  const marked=new CrashBlast(scene,origin,false,(x,z)=>{queries++;return ground(x,z);});
  const [before,after]=scene.children;
  assert.equal(after.children.length,2);
  const haze=after.children[0];
  const {shape,launch,flight}=haze.geometry.attributes;
  assert.equal(shape.getZ(0),5);
  for(const x of [-1,1])for(const z of [-1,1]){
    const u=x*shape.getX(0), v=z*shape.getX(0);
    const y=origin.y+launch.getY(0)+u*flight.getX(0)+v*flight.getZ(0);
    assert.ok(Math.abs(y-ground(origin.x+u,origin.z+v)-.085)<1e-5);
  }
  for(const i of [0,1]){
    for(const name of ['shape','launch','flight','tint']){
      const attr=after.children[i].geometry.attributes[name];
      assert.deepEqual(attr.array.subarray(i===0?attr.itemSize:0),before.children[i].geometry.attributes[name].array);
    }
  }
  const count=queries;
  for(let i=0;i<200;i++)marked.update(1/60);
  assert.ok(count<=27 && count===queries);
  assert.ok(haze.material.uniforms.clock.value>flight.getW(0));
  bare.dispose();
  marked.dispose();
  assert.equal(scene.children.length,0);
});

test('reject missing support, ledges, hollows, steep grades, water and uncertain impacts',()=>{
  const scene=new Scene();
  for(const ground of [undefined,()=>null,()=>NaN,()=>7,x=>10+x*.4,
    (x,z)=>x<0&&z<0?0:10, (x,z)=>x>0&&x<6&&z===0?9:10]){
    const blast=new CrashBlast(scene,new Vector3(0,10,0),false,ground);
    assert.notEqual(scene.children[0].children[0].geometry.attributes.shape.getZ(0),5);
    blast.dispose();
  }
  for(const [altitude,floor,water,mark] of [[11,11,false,true],[40,11,false,false],
    [2,2,false,false],[10,10,true,false]]){
    const replay=new CrashReplay(scene,new Group(),new Vector3(0,altitude,0),new Quaternion(),
      new Vector3(0,-25,0),()=>floor,water);
    assert.equal(scene.children[0].children[0].geometry.attributes.shape.getZ(0)===5,mark);
    replay.dispose();
    assert.equal(scene.children.length,0);
  }
});
