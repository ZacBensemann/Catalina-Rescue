import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {FlightPlumes} from '../src/graphics/FlightPlumes.ts';

const near = (actual, expected) => assert.ok(Math.abs(actual-expected)<1e-5, `${actual} vs ${expected}`);

test('Spray leaves the moving aircraft in world space and fades as it expands', () => {
  const aircraft = new THREE.Group();
  const map = new THREE.Texture();
  const spray = new FlightPlumes(aircraft,map,.78,11.5,.022);
  const [mesh] = aircraft.children;
  const {geometry, material} = mesh;
  assert.equal(mesh.visible,false);
  assert.ok(geometry.isInstancedBufferGeometry);
  assert.equal(geometry.index.count,6);
  assert.equal(material.map,map);
  assert.equal(material.fog,true);
  assert.equal(material.transparent,true);
  assert.equal(material.blending,THREE.NormalBlending);
  assert.equal(material.depthWrite,false);
  assert.equal(mesh.castShadow,false);
  const shader = {vertexShader:THREE.ShaderLib.basic.vertexShader};
  material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/mvPosition.xy \+= position.xy \* puff.w/);
  assert.match(shader.vertexShader,/#include <fog_vertex>/);

  const origin = new THREE.Vector3(10,.95,100);
  spray.emit(origin,7,8,-2,2.8,9.2,.76);
  origin.set(50,0,0);
  aircraft.position.copy(origin);
  aircraft.rotation.y = 1.5;
  aircraft.updateMatrixWorld(true);
  assert.ok(mesh.matrixWorld.equals(new THREE.Matrix4()));
  spray.update(.1);
  spray.update(.29);
  const {puff,color} = geometry.attributes;
  assert.equal(geometry.instanceCount,1);
  assert.equal(mesh.visible,true);
  near(puff.getX(0),10+.39*7);
  near(puff.getY(0),.95+.39*8-.29*1.15);
  near(puff.getZ(0),100-.39*2);
  near(puff.getW(0),6);
  near(color.getW(0),.38);
  near(geometry.boundingSphere.radius,6*Math.SQRT1_2);
  spray.update(.4);
  assert.equal(geometry.instanceCount,0);
  assert.equal(mesh.visible,false);
  const version = puff.version;
  spray.update(.1);
  assert.equal(puff.version,version);
});

test('Both trails recycle finite buffers across repeated emissions and lifetimes', () => {
  const aircraft = new THREE.Group(), origin = new THREE.Vector3();
  for (const [ttl,gravity,interval,capacity] of [[.78,11.5,.022,72],[.52,0,.024,44]]) {
    const batch = new FlightPlumes(aircraft,new THREE.Texture(),ttl,gravity,interval);
    const mesh = aircraft.children.at(-1);
    const geo = mesh.geometry;
    const {puff,color} = geo.attributes;
    assert.equal(puff.count,capacity);
    for (let frame=0; frame<500; frame++) {
      for (const side of [-1,1]) {
        origin.set(side*13.15,3.34,-frame);
        batch.emit(origin,0,0,0,1.1,4.4,.42);
      }
      batch.update(interval);
      assert.ok(geo.instanceCount<=capacity);
      const last = geo.instanceCount-1;
      near(puff.getZ(last),-frame);
      near(puff.getX(last),13.15);
      near(puff.getX(last-1),-13.15);
      near(color.getW(last),.42*(1-interval/ttl));
      if (!gravity) near(puff.getY(0),3.34);
      assert.ok(geo.boundingSphere.containsPoint(origin));
    }
    assert.equal(puff,geo.attributes.puff);
    assert.equal(color,geo.attributes.color);
    batch.update(ttl);
    assert.equal(mesh.visible,false);
  }
  assert.equal(aircraft.children.length,2);
});
