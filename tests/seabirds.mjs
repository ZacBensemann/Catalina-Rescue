import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion,Vector3} from 'three';
import {Seabirds} from '../src/world/Seabirds.ts';
import {pacificMaps} from '../src/world/PacificMaps.ts';

function birds(map='lagoon'){
  return new Seabirds(pacificMaps[map].islands.map(({x,z,r,h})=>({x,z,radius:r,peakHeight:h})));
}
const nose=new Quaternion();
function sample(field,time,x=8,y=27,z=-84,orientation=nose,weather={}){
  const {wx=0,wz=0,rain=0,day=1,ash=0}=weather;
  field.update(time,new Vector3(x,y,z),orientation,wx,wz,rain,day,ash);
  return field.mesh.geometry;
}
test('One bounded flock batch reuses geometry and sheds detail above the bay',()=>{
  const field=birds();
  const geo=sample(field,0);
  const attr=geo.attributes.anchor;
  assert.equal(field.mesh.material.transparent,false);
  assert.equal(field.mesh.castShadow,false);
  assert.ok(field.mesh.visible && geo.instanceCount>0);
  assert.ok(geo.drawRange.count>18 && geo.drawRange.count<=150);
  const far=sample(field,2,8,576);
  assert.equal(far.drawRange.count,18);
  assert.equal(far,geo);
  assert.equal(far.attributes.anchor,attr);
  sample(field,3,8,1300);
  assert.equal(geo.instanceCount,0);
  assert.equal(field.mesh.visible,false);
});

test('Approaching gulls climb and split across the flight path before settling',()=>{
  const field=birds(),reference=birds();
  const positions=sample(field,0).attributes.anchor;
  const undisturbed=sample(reference,0,8,27,100).attributes.anchor;
  sample(field,2.4);
  sample(reference,2.4,8,27,100);
  assert.ok(positions.getX(0)-undisturbed.getX(0)>30);
  assert.ok(positions.getX(1)-undisturbed.getX(1)<-30);
  for(let i=0;i<9;i++)assert.ok(positions.getY(i)-undisturbed.getY(i)>10);
  sample(field,9);
  sample(reference,9,8,27,100);
  for(let i=0;i<9;i++){
    for(const channel of ['getX','getY','getZ'])assert.equal(positions[channel](i),undisturbed[channel](i));
  }
  // Re-arm only once the aircraft has left. An eastbound pass separates
  // the same flock along Z instead of X.
  sample(field,12,8,27,400);
  const east=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),-Math.PI/2);
  sample(field,15,8,27,-84,east);
  sample(field,17.4,8,27,-84,east);
  sample(reference,17.4,8,27,100);
  assert.ok(positions.getZ(0)-undisturbed.getZ(0)>30);
});

test('Seabirds drift in wind, freeze on pause, and shelter at night or in storms and ash',()=>{
  const field=birds(),reference=birds();
  const gust={wx:-12,wz:9};
  for(let i=0;i<=50;i++)sample(field,i/10,8,27,100,nose,gust);
  const a=field.mesh.geometry.attributes.anchor;
  const b=sample(reference,5,8,27,100).attributes.anchor;
  assert.ok(a.getX(0)-b.getX(0)<-10 && a.getZ(0)-b.getZ(0)>7);
  const frame=a.array.slice();
  sample(field,5,8,27,100,nose,gust);
  assert.deepEqual(a.array,frame);
  for(const conditions of [{day:.02},{rain:.7},{ash:.6}]){
    sample(field,6,8,27,100,nose,conditions);
    assert.equal(field.mesh.visible,false);
    assert.equal(field.mesh.geometry.instanceCount,0);
  }
});

test('All six regions have island roosts, finite poses, clearance and capped instance counts',()=>{
  for(const map of Object.keys(pacificMaps)){
    const field=birds(map);
    assert.ok(field.flocks.length>=6,map);
    for(const f of field.flocks){
      for(let i=0;i<9;i++){
        const geo=sample(field,i*.8,f.x,f.y,f.z);
        const a=geo.attributes.anchor;
        assert.ok(geo.instanceCount>0 && geo.instanceCount<=a.count);
        for(const key of ['anchor','bearing','wings'])assert.ok(geo.attributes[key].array.every(Number.isFinite));
        for(let j=0;j<geo.instanceCount;j++){
          const x=a.getX(j),y=a.getY(j),z=a.getZ(j);
          assert.ok(y>7);
          if(y<200)for(const island of pacificMaps[map].islands){
            assert.ok(Math.hypot(x-island.x,z-island.z)>island.r,map+' clear of headland');
          }
        }
      }
    }
  }
});
