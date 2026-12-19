import assert from 'node:assert/strict';
import test from 'node:test';
import {AdditiveBlending, Group, Vector3} from 'three';
import {createRunwayLights} from '../src/graphics/RunwayLights.ts';
import {course, runwayPosition, strip} from '../src/world/Tasman.ts';

function fixtures(){
  const airport=new Group();
  airport.rotation.y=course;
  airport.position.y=11;
  const lights=createRunwayLights();
  airport.add(lights);
  airport.updateMatrixWorld();
  const {position,endSign}=lights.geometry.attributes;
  const lamps=Array.from({length:position.count},(_,i)=>{
    const point=new Vector3().fromBufferAttribute(position,i).applyMatrix4(lights.matrixWorld);
    return {point,sign:endSign.getX(i),...strip(point.x,point.z)};
  });
  return {lights,lamps};
}

test('NZMK has one depth-tested light batch and evenly spaced pairs outside the pavement',()=>{
  const {lights,lamps}=fixtures();
  assert.ok(lights.isPoints);
  assert.equal(lights.children.length,0);
  assert.equal(lights.geometry.groups.length,0);
  assert.equal(lights.material.blending,AdditiveBlending);
  assert.ok(lights.material.depthTest && !lights.material.depthWrite);
  const points=new Set();
  for(const lamp of lamps){
    assert.ok(Math.abs(lamp.point.y-11.33)<.001);
    points.add(lamp.point.toArray().join(','));
  }
  assert.equal(points.size,lamps.length);
  const edge=lamps.filter(l=>!l.sign);
  assert.equal(edge.length,52);
  for(let i=0;i<edge.length;i+=2){
    const left=edge[i], right=edge[i+1];
    assert.ok(!left.sealed && !right.sealed);
    assert.ok(Math.abs(left.cross+7)<.001 && Math.abs(right.cross-7)<.001);
    assert.ok(Math.abs(left.along-right.along)<.001);
    assert.ok(Math.abs(left.along-(390.5-(1+i/2)*811/27))<.001);
  }
});

test('On either final the near lamps face the approach and the far ones face down the runway',()=>{
  const {lights,lamps}=fixtures();
  const axis=new Vector3().setFromMatrixColumn(lights.matrixWorld,2);
  const bars=lamps.filter(l=>l.sign);
  assert.equal(bars.length,12);
  for(const along of [-3100,3100]){
    const eye=runwayPosition(0,along,230);
    let arrivals=0;
    for(const lamp of bars){
      assert.ok(Math.abs(lamp.cross)<=6.001);
      const facing=lamp.sign*axis.dot(eye.clone().sub(lamp.point).normalize());
      const near=Math.sign(along)===Math.sign(lamp.along);
      assert.ok(near ? facing>.95 : facing<-.95);
      if(near){
        arrivals++;
        assert.ok(Math.abs(lamp.along-(along<0?-420.5:390.5))<.001);
      }
    }
    assert.equal(arrivals,6);
  }
});
