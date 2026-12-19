import test from 'node:test';
import assert from 'node:assert/strict';
import {contactPairs} from '../server/contacts.mjs';

function plane(model,x,y=500,z=0){
  return {model,hp:100,at:1000,life:1,shield:0,pose:[x,y,z,0,0,0,1,0,0,-100]};
}

for(const [model,span] of [['spitfire',5.62],['mustang',5.65],['zero',6],['corsair',6.25]]){
  test(model+' wingtip contact respects span and closing speed',()=>{
    const a=plane(model,0),b=plane(model,span*2+.5);
    assert.deepEqual(contactPairs([a,b],1000),[]);
    b.pose[0]=span*2;
    b.at=a.at=1050;
    const [brush]=contactPairs([a,b],1050);
    assert.deepEqual(brush.slice(2),[1,0]);
    assert.equal(brush.glance,true);
    const crossing=plane(model,span*2,500,-9);
    crossing.pose.splice(3,4,0,1,0,0);
    crossing.pose[9]=100;
    const other=plane(model,0,500,9);
    assert.deepEqual(contactPairs([other,crossing],1000),[]);
    other.at=crossing.at=1100;
    other.pose[2]=-9;
    crossing.pose[2]=9;
    const [strike]=contactPairs([other,crossing],1100);
    assert.deepEqual(strike.slice(2),[1,1]);
    assert.equal(strike.glance,false);
  });
}

test('a fighter clears the high Catalina wing until it climbs into it',()=>{
  for(const reverse of [false,true]){
    const a=plane('catalina',0),b=plane('zero',19);
    const pair=reverse?[b,a]:[a,b];
    assert.deepEqual(contactPairs(pair,1000),[]);
    a.at=b.at=1100;
    b.pose[1]+=3.2;
    const [hit]=contactPairs(pair,1100);
    assert.deepEqual(hit.slice(2),reverse?[0,1]:[1,0]);
    assert.equal(hit.glance,true);
  }
});

test('switching to a fighter on respawn discards Catalina contact history',()=>{
  const a=plane('catalina',0),b=plane('catalina',30);
  assert.deepEqual(contactPairs([a,b],1000),[]);
  b.model='corsair';
  b.life++;
  b.pose[0]=24;
  a.at=b.at=1100;
  assert.deepEqual(contactPairs([a,b],1100),[]);
  b.pose[0]=0;
  a.at=b.at=1200;
  const [hit]=contactPairs([a,b],1200);
  assert.equal(hit.glance,false);
  // Sweeping left, the Corsair's port wing reaches the keel first.
  assert.deepEqual(hit.slice(2),[3,0]);
});
