import test from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4,PerspectiveCamera,Vector3} from 'three';
import {CockpitSight} from '../src/ui/CockpitSight.ts';

const fighterEye=[0,1.02,1.14];
function frame(model='corsair',eye=fighterEye,width=1280,height=720,yaw=0,pitch=-.06,roll=0) {
  const camera=new PerspectiveCamera(71+Math.max(0,1-width/height)*42,width/height,.22,30000);
  camera.position.set(...eye);
  camera.rotation.set(pitch,yaw,roll,'YXZ');
  camera.updateMatrixWorld();
  const matrix=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const panel=new CockpitSight();
  panel.update(model,matrix,width,height);
  const project=(...point)=>{
    const p=new Vector3(...point).project(camera);
    return [(1+p.x)*width/2,(1-p.y)*height/2];
  };
  return {panel,project};
}

test('Corsair combat capture excludes tags, lead pip and crossing line from the gauges',()=>{
  const {panel}=frame();
  for (const [x,y] of [[423,553],[540,528],[626,518],[737,522],[882,560]]) {
    assert.ok(panel.hidesMarker(x,y));
  }
  assert.ok(panel.hidesPip(657,562));
  assert.ok(panel.hidesMarker(640,675),'label above its anchor covers the lower panel');
  assert.ok(panel.intersects(230,540,1050,540));
  assert.ok(!panel.intersects(230,335,1050,335));
  assert.ok(!panel.hidesPip(640,332));
  assert.ok(!panel.hidesMarker(640,380));
  assert.ok(!panel.hidesMarker(240,620));
  assert.ok(!panel.hidesMarker(1040,620));
});

test('cockpit geometry follows pilot offsets on desktop, landscape and portrait',()=>{
  for (const [model,eye,dial] of [
    ...['spitfire','zero','corsair','mustang'].map(m=>[m,fighterEye,[0,.72,.46]]),
    ['cessna',[-.17,.94,-.11],[-.18,.623,-.92]],
    ['mitchell',[-.34,1.35,-2.89],[-.36,.86,-4.192]],
    ['catalina',[-.255,1.78,-4.045],[-.25,1.205,-5.108]]
  ]) {
    for(const [w,h] of [[1280,720],[915,412],[412,915]]) {
      const {panel,project}=frame(model,eye,w,h,-.12,-.06,.06);
      assert.ok(panel.hidesMarker(...project(...dial)),model);
      assert.ok(panel.hidesPip(...project(...dial)),model);
      assert.ok(!panel.hidesMarker(w/2,h*.4),model);
    }
  }
});

test('inspection and side glances track the panel with no stale mask after a camera change',()=>{
  const glance=frame('mustang',fighterEye,1280,720,0,-.415);
  assert.ok(glance.panel.hidesMarker(640,360));
  assert.ok(!glance.panel.hidesMarker(640,135));
  const {panel,project}=frame('zero',fighterEye,1280,720,-1.18);
  assert.ok(panel.hidesMarker(...project(.42,.72,.46)));
  assert.ok(!panel.hidesMarker(640,550));
  assert.ok(!frame('zero',fighterEye,1280,720,-1.75).panel.hidesPip(640,550));
  panel.update('zero',undefined,1280,720);
  assert.ok(!panel.hidesMarker(...project(.42,.72,.46)));
  assert.ok(!panel.intersects(0,540,1280,540));
});
