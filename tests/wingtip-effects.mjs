import test from 'node:test';
import assert from 'node:assert/strict';
import {Quaternion,Vector3} from 'three';
import {wingStrike} from '../src/game/WingStrike.ts';

for(const side of [1,2]){
  test('A rolled Catalina sheds sparks and flecks from the '+(side===1?'left':'right')+' tip',()=>{
    const centre=new Vector3(10,50,20);
    const rotation=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),Math.PI/2);
    const tip=new Vector3(6.8,50+(side===1?-13.3:13.3),18.7);
    let flashes=0,flecks=0;
    wingStrike(centre,rotation,side,{
      spawnFireFlash(point,color,size,life){
        if(!flashes)assert.ok(point.distanceTo(tip)<1e-6);
        assert.ok(point.distanceTo(tip)<3 && life>0 && life<.2);
        flashes++;
      },
      spawnSoftSmoke(point,color,start,end,life,opacity,velocity){
        assert.ok(point.distanceTo(tip)<3);
        assert.ok(start>end && end>0 && velocity.z<0);
        flecks++;
      }
    });
    assert.equal(flashes,7);
    assert.equal(flecks,6);
    assert.deepEqual(centre.toArray(),[10,50,20]);
  });
}
