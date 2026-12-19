import test from 'node:test';
import assert from 'node:assert/strict';
import {Euler, Quaternion, Vector3} from 'three';
import {AircraftShadow} from '../src/graphics/AircraftShadow.ts';

const overhead = new Vector3(0, 1, 0);
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} vs ${expected}`);

test('World offsets reach each aircraft wing tip and tail at unit coordinates', () => {
  const shadow = new AircraftShadow(), q = new Quaternion();
  const t = shadow.transform;
  for (const [model, span, tail] of [
    ['catalina', 13.48, 10.07], ['cessna', 5.5, 5.32], ['spitfire', 5.62, 5.32],
    ['corsair', 6.25, 5.89], ['zero', 6, 5.32], ['mustang', 5.65, 5.42],
    ['mitchell', 10.32, 8.06], ['unknown', 13.48, 10.07],
  ]) {
    assert.equal(shadow.update(model, q, overhead), 1);
    assert.equal(shadow.transform, t);
    close(t.x * span, 1);
    close(t.w * tail, 1);
    close(t.y, 0);
    close(t.z, 0);
  }
});

test('Bank, pitch and yaw invert projected points under high and grazing light', () => {
  const shadow = new AircraftShadow();
  for (const light of [new Vector3(.2, .9, -.4), new Vector3(-5, .1, 3)]) {
    const sun = light.clone().normalize();
    for (const roll of [.4, Math.PI]) {
      const q = new Quaternion().setFromEuler(new Euler(.18, .72, roll, 'YXZ'));
      assert.ok(shadow.update('corsair', q, light) > 0);
      const t = shadow.transform;
      for (const [x, z] of [[1, 0], [0, 1], [-.65, -.32]]) {
        const p = new Vector3(x * 6.25, 0, z * 5.89).applyQuaternion(q);
        p.addScaledVector(sun, -p.y / Math.max(.28, sun.y));
        close(t.x * p.x + t.y * p.z, x);
        close(t.z * p.x + t.w * p.z, z);
      }
    }
  }
});

test('Edge-on shadows fade symmetrically and remain finite across inversion', () => {
  const shadow = new AircraftShadow();
  const opacity = angle => {
    const q = new Quaternion().setFromEuler(new Euler(0, 0, angle * Math.PI / 180));
    const value = shadow.update('zero', q, overhead);
    assert.ok(shadow.transform.toArray().every(Number.isFinite));
    return value;
  };
  assert.equal(opacity(75), 1);
  assert.ok(opacity(82) > opacity(85) && opacity(85) > 0);
  close(opacity(85), opacity(95));
  assert.equal(opacity(90), 0);
  assert.equal(opacity(180), 1);
  assert.ok(shadow.transform.x < 0);
});
