import test from 'node:test';
import assert from 'node:assert/strict';
import {Euler,Matrix4,Quaternion,Vector3} from 'three';
import {SeatedRig} from '../src/graphics/SeatedRig.ts';

const rotation=(yaw,pitch=0,roll=0)=>new Quaternion().setFromEuler(new Euler(pitch,yaw,roll,'YXZ'));
const pose=(position,orientation)=>({position,orientation});
const anchor=new Vector3(1.25,1.72,-.71);
const eye=new Vector3(530,810,-1240);
const aircraft=rotation(.53,.25,-.79);
const vectorNear=(a,b)=>assert(a.distanceTo(b)<1e-8,`${a.toArray()} vs ${b.toArray()}`);
const orientationNear=(a,b)=>assert(a.angleTo(b)<1e-6);

test('Seat aligns a room-scale origin and yaw without zeroing head pitch and roll',()=>{
  const rig=new SeatedRig();
  assert(rig.camera.isPerspectiveCamera && rig.camera.parent.isGroup);
  const q=rotation(-1.48,.31,-.24);
  const before=[eye.clone(),aircraft.clone(),anchor.clone(),q.clone()];
  rig.place(eye,aircraft,pose(anchor,q));
  vectorNear(new Vector3().setFromMatrixPosition(rig.camera.matrixWorld),eye);
  orientationNear(rig.camera.getWorldQuaternion(new Quaternion()),aircraft.clone().multiply(rotation(0,.31,-.24)));
  assert.deepEqual([eye,aircraft,anchor,q],before);
});

test('Moving aircraft carries the original anchor and preserves metre-scale lean and head turns',()=>{
  const rig=new SeatedRig();
  rig.place(eye,aircraft,pose(anchor,rotation(1.1)));
  const delta=new Vector3(.2,-.13,-.09), now=anchor.clone().add(delta);
  const next=rotation(-2.2,.72,1.24), origin=new Vector3(-27,164,913);
  const head=rotation(1.46,-.42,.17);
  for(let i=0;i<100;i++)rig.place(origin,next,pose(now,head));
  const frame=next.clone().multiply(rotation(-1.1));
  vectorNear(rig.camera.getWorldPosition(new Vector3()),delta.clone().applyQuaternion(frame).add(origin));
  orientationNear(rig.camera.getWorldQuaternion(new Quaternion()),frame.multiply(head));
});

test('Two WebXR eye transforms use the parent once and preserve eye separation',()=>{
  const rig=new SeatedRig(), q=rotation(2.03);
  rig.place(eye,aircraft,pose(anchor,q));
  const eyes=[-.032,.032].map(offset=>{
    const local=new Vector3(offset,0,0).applyQuaternion(q).add(anchor);
    const matrix=new Matrix4().compose(local,q,new Vector3(1,1,1));
    const world=new Vector3().setFromMatrixPosition(matrix.premultiply(rig.camera.parent.matrixWorld));
    vectorNear(world,new Vector3(offset,0,0).applyQuaternion(aircraft).add(eye));
    return world;
  });
  assert(Math.abs(eyes[0].distanceTo(eyes[1])-.064)<1e-9);
});

test('Recenter uses the next pose and reset starts a fresh session, even when looking straight up',()=>{
  const rig=new SeatedRig();
  rig.place(eye,aircraft,pose(anchor,rotation(.3)));
  rig.recenter();
  rig.place(eye,aircraft,pose(new Vector3(-3,2,7),rotation(-1.7,.2)));
  vectorNear(rig.camera.getWorldPosition(new Vector3()),eye);
  orientationNear(rig.camera.getWorldQuaternion(new Quaternion()),aircraft.clone().multiply(rotation(0,.2)));
  rig.reset();
  assert(rig.camera.matrixWorld.equals(new Matrix4()));
  rig.place(eye,aircraft,pose(anchor,rotation(.92,Math.PI/2)));
  vectorNear(rig.camera.getWorldPosition(new Vector3()),eye);
  orientationNear(rig.camera.getWorldQuaternion(new Quaternion()),aircraft.clone().multiply(rotation(0,Math.PI/2)));
});
