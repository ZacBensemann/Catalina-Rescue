import test from 'node:test';
import assert from 'node:assert/strict';
import {pickSpot,projectSpot} from '../src/coop/Spotter.ts';

const origin={x:100,y:120,z:50};
const ahead={x:0,y:0,z:-4};
const spot=(label,x,y,z)=>({label,position:{x:origin.x+x,y:origin.y+y,z:origin.z+z}});
const close=(actual,expected)=>assert(Math.abs(actual-expected)<1e-9,`${actual} != ${expected}`);

test('Picks in 3D by angle, then distance, with no tracking or mutation',()=>{
  const target=spot('Leader',0,0,-500);
  const contacts=[spot('Wing',0,0,-950),spot('High',0,6,-100),spot('Near',4,0,-90),target];
  const result=pickSpot(contacts,origin,ahead);
  assert.deepEqual(result,target);
  target.position.x++;
  assert.equal(result.position.x,100);
  assert.equal(pickSpot(contacts,origin,ahead).label,'Wing');
  assert.deepEqual(ahead,{x:0,y:0,z:-4});
  assert.equal(pickSpot(contacts,origin,{x:0,y:6,z:-100}).label,'High');
});

test('Rejects rear, steep, out-of-range, overlapping and malformed contacts',()=>{
  const wrong=[spot('Rear',0,0,90),spot('Off',11,0,-100),spot('Above',0,12,-100),
    spot('Far',0,0,-3001),spot('Self',0,0,0),spot('Bad',NaN,0,-100)];
  assert.equal(pickSpot(wrong,origin,ahead).label,'Sector');
  assert.equal(pickSpot([...wrong,spot('Edge',10,0,-100)],origin,ahead).label,'Edge');
  assert.equal(pickSpot([spot('Max',0,0,-3000)],origin,ahead).label,'Max');
});

test('Sector uses the sea crossing only when in reach, otherwise the 1 km sightline',()=>{
  const sea=pickSpot([],origin,{x:3,y:-4,z:0});
  assert.equal(sea.label,'Sector');
  close(sea.position.x,190);
  assert.equal(sea.position.y,0);
  assert.equal(sea.position.z,50);
  for(const ray of [ahead,{x:3,y:4,z:0},{x:0,y:-.001,z:-1}]){
    const p=pickSpot([],origin,ray).position;
    close(Math.hypot(p.x-100,p.y-120,p.z-50),1000);
  }
  for(const ray of [{x:0,y:0,z:0},{x:NaN,y:0,z:0}]){
    const result=pickSpot([spot('Wrong',0,0,-500)],origin,ray);
    assert.equal(result.label,'Sector');
    assert(Object.values(result.position).every(Number.isFinite));
  }
});

test('HUD preserves visible coordinates, clamps along the ray and mirrors rear projections',()=>{
  assert.deepEqual(projectSpot(.29,.74,true),{x:.29,y:.74});
  const front=projectSpot(1.5,1,true);
  close(front.x,.92);
  close(front.y,.71);
  const rear=projectSpot(.6,.55,false);
  close(rear.x,.08);
  close(rear.y,.29);
  close(projectSpot(.5,-1,false).y,.86);
  close(projectSpot(.5,2,false).y,.14);
  assert.deepEqual(projectSpot(.5,.5,false),{x:.5,y:.86});
  assert.deepEqual(projectSpot(Infinity,NaN,true),{x:.5,y:.5});
});
