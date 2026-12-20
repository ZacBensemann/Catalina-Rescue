import test from 'node:test';
import assert from 'node:assert/strict';
import {ShaderLib,Vector3} from 'three';
import {RainField} from '../src/graphics/RainField.ts';

function setup(){
  const rain=new RainField();
  const shader={uniforms:{},vertexShader:ShaderLib.basic.vertexShader};
  rain.lines.material.onBeforeCompile(shader);
  return {rain,lines:rain.lines,shader,offset:shader.uniforms.rainOffset.value,
    streak:shader.uniforms.rainStreak.value,size:shader.uniforms.rainSize.value};
}

test('single static rain draw wraps both endpoints together and fades at the cockpit',()=>{
  const {lines,shader}=setup();
  assert.ok(lines.isLineSegments && !lines.visible && !lines.material.depthWrite);
  assert.ok(lines.material.depthTest && lines.material.vertexColors && lines.material.transparent);
  const {position,color,exposure}=lines.geometry.attributes;
  assert.equal(position.count,840);
  assert.equal(color.itemSize,4);
  assert.ok(color.normalized);
  for(let i=0;i<position.count;i+=2){
    assert.deepEqual(position.array.slice(i*3,i*3+3),position.array.slice(i*3+3,i*3+6));
    assert.equal(exposure.getX(i),0);
    assert.ok(exposure.getX(i+1)>0 && exposure.getX(i+1)<=1);
    assert.ok(color.getW(i)<color.getW(i+1));
  }
  assert.match(shader.vertexShader,/mod\(position\+rainOffset/);
  assert.match(shader.vertexShader,/rainStreak\*exposure/);
  assert.match(shader.vertexShader,/vColor\.a \*= smoothstep/);
});

test('wind and flight displacement agree with world motion and drive streak direction',()=>{
  const {rain,lines,offset,streak}=setup();
  const p=new Vector3(90,800,-750);
  rain.update(.05,p,.8,10,0,1);
  assert.ok(streak.x>0 && streak.y<0 && streak.z===0);
  const before=offset.clone().add(p);
  p.add(new Vector3(1,1,-4));
  rain.update(.05,p,.8,-10,0,1);
  const travel=offset.clone().add(p).sub(before);
  assert.ok(travel.distanceTo(new Vector3(-.5,-1.6,0))<1e-8);
  assert.ok(streak.x<0 && streak.z>0 && streak.length()<=5);
  assert.ok(lines.position.equals(p));
});

test('respawns and hidden intervals do not drag rain across the scene',()=>{
  const {rain,lines,offset,streak}=setup();
  const p=new Vector3();
  rain.update(.05,p,1,0,0,1);
  const day=lines.material.opacity;
  p.x=8000;
  rain.update(.05,p,1,0,0,0);
  assert.equal(streak.x,0);
  assert.ok(lines.material.opacity>0 && lines.material.opacity<day);
  const frozen=offset.clone();
  rain.update(0,p,1,0,0,0);
  assert.ok(offset.equals(frozen));
  rain.update(.05,p,0,0,0,1);
  assert.ok(!lines.visible);
  p.z+=4;
  rain.update(.05,p,1,0,0,1);
  assert.equal(streak.z,0);
  rain.update(.05,undefined,1,0,0,1);
  assert.ok(!lines.visible);
});

test('high speed dives and sustained crosswinds keep offsets bounded without attribute uploads',()=>{
  const {rain,lines,offset,streak,size}=setup();
  const p=new Vector3();
  for(let i=0;i<3000;i++){
    p.y-=9;
    rain.update(.05,p,1,-20,25,1);
    assert.ok(streak.length()<=5.00001);
    for(const axis of ['x','y','z'])assert.ok(Math.abs(offset[axis])<size[axis]);
  }
  assert.ok(streak.y>0);
  for(const attribute of Object.values(lines.geometry.attributes))assert.equal(attribute.version,0);
});
