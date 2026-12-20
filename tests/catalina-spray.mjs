import assert from 'node:assert/strict';
import test from 'node:test';
import {Quaternion, Scene, Vector3} from 'three';
import {CatalinaAircraft} from '../src/entities/Catalina.ts';
import {wingKit} from '../src/game/WingKits.ts';
import {computeAircraftStats} from '../src/types.ts';

function fixture(t){
  const gradient=()=>({addColorStop(){}});
  const ctx=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient},
    {get:(target,key)=>target[key]??(()=>{})});
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const kit=wingKit();
  const plane=new CatalinaAircraft(new Scene(),kit,computeAircraftStats(kit));
  const origin=new Vector3(0,2.15,0),rotation=new Quaternion(),velocity=new Vector3();
  const state={airspeedMs:44,isOnWater:true,isPlaning:false,gForce:1,verticalSpeedMs:0,
    aileronDeflection:0,elevatorDeflection:0,rudderDeflection:0,flaps:0};
  function step(dt){
    plane.syncFromFlight(origin,rotation,velocity,.8,0,state,dt,0);
  }
  const [spray,vortex]=plane.root.children.filter(o=>o.geometry?.attributes.puff);
  return {spray,vortex,state,velocity,step};
}

test('wind, wave heave and idle drift produce no spray, and stopping drains the batch',t=>{
  const {state,velocity,spray,step}=fixture(t);
  velocity.set(0,-8,0);
  for(let i=0;i<60;i++)step(1/60);
  assert.equal(spray.visible,false);
  state.airspeedMs=0;
  velocity.set(25,0,0);
  for(let i=0;i<20;i++)step(1/60);
  assert.ok(spray.visible);
  velocity.set(.6,5,.4);
  for(let i=0;i<40;i++)step(1/60);
  assert.ok(!spray.visible && !spray.geometry.instanceCount);
});

test('the horizontal speed ramp increases spray count, diameter and opacity until planing',t=>{
  const {velocity,spray,step}=fixture(t);
  const {puff,color}=spray.geometry.attributes;
  function measure(speed){
    velocity.set(0,0,0);
    for(let i=0;i<40;i++)step(1/60);
    velocity.set(0,0,-speed);
    for(let i=0;i<60;i++)step(1/60);
    const n=spray.geometry.instanceCount;
    assert.ok(n>0 && n%2===0);
    assert.ok(puff.getX(0)<0 && puff.getX(1)>0);
    return [n,puff.getW(0),color.getW(n-1)];
  }
  const slow=measure(6),medium=measure(14),fast=measure(22);
  for(let i=0;i<3;i++)assert.ok(slow[i]<medium[i] && medium[i]<fast[i]);
  assert.deepEqual(fast,measure(68));
  assert.ok(puff.count<=30 && fast[1]<=5.3 && fast[2]<=.42);
});

test('liftoff fades the water fans while high-G wingtip trails remain active',t=>{
  const {state,velocity,spray,vortex,step}=fixture(t);
  velocity.z=-30;
  state.gForce=2.3;
  for(let i=0;i<30;i++)step(1/30);
  assert.ok(spray.visible && !vortex.visible);
  state.isOnWater=false;
  for(let i=0;i<30;i++)step(1/30);
  assert.ok(!spray.visible && vortex.visible);
});
