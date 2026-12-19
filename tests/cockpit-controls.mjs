import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Quaternion, Scene, Vector3} from 'three';
import {LandPlane} from '../src/entities/LandPlane.ts';
import {Mitchell} from '../src/entities/Mitchell.ts';

// Skip canvas paint only. Geometry, pivots, instruments and transforms are real.
function mockPaint(t) {
  const gradient = () => ({addColorStop() {}});
  const ctx = new Proxy({createLinearGradient:gradient, createRadialGradient:gradient},
    {get:(target, key) => target[key] ?? (() => {})});
  globalThis.document = {createElement(tag) {
    assert.equal(tag, 'canvas');
    return {getContext:() => ctx};
  }};
  t.after(() => { delete globalThis.document; });
}

function sync(plane, controls, cockpit = true, power = 0.5) {
  plane.sync(new Vector3(), new Quaternion(), 1/60, power, true, cockpit, false, 135, 310, 1, controls);
}

function deflect(plane, value) {
  // Keep attitude fixed. A stationary aircraft must still show pilot input.
  sync(plane, {aileronDeflection:value, elevatorDeflection:value*.5, rudderDeflection:-value*.8});
}

test('Fighter sticks and Cessna controls track the pilot even without angular velocity', t => {
  mockPaint(t);
  for (const model of ['mustang', 'spitfire', 'corsair', 'zero', 'cessna']) {
    const plane = new LandPlane(new Scene(), model);
    const {yoke, pedals} = plane;
    const pull = () => model === 'cessna' ? yoke.position.z : yoke.rotation.x;
    deflect(plane, 0);
    const neutral = pull();
    const rest = pedals.map(p => p.rotation.x);
    assert.equal(rest.length, 2);
    for (const sign of [1, -1]) {
      deflect(plane, sign);
      assert.ok(sign * yoke.rotation.z < 0, model);
      assert.ok(sign * (pull() - neutral) > 0, model);
      const [left, right] = pedals.map((p, i) => p.rotation.x - rest[i]);
      assert.ok(sign * left < 0 && Math.abs(left + right) < 1e-6, model);
    }
    deflect(plane, 0);
    assert.equal(pull(), neutral);
    assert.deepEqual(pedals.map(p => p.rotation.x), rest);
  }
});

test('Mitchell linked wheels, yoke columns and rudder pedals move together and recentre', t => {
  mockPaint(t);
  const plane = new Mitchell(new Scene());
  const {wheels, columns, pedals} = plane;
  assert.equal(wheels.length, 2);
  assert.equal(pedals.length, 2);
  for (const value of [0.65, -1, 0]) {
    deflect(plane, value);
    for (const wheel of wheels) assert.ok(Math.abs(wheel.rotation.z + 0.84 * value) < 1e-6);
    assert.ok(Math.abs(columns.rotation.x - 0.18 * value * .5) < 1e-6);
    assert.ok(Math.abs(pedals[0].rotation.x + 0.42 * value * .8) < 1e-6);
    assert.ok(Math.abs(pedals[1].rotation.x - 0.42 * value * .8) < 1e-6);
  }
});

test('Returning to cockpit refreshes the throttle mesh and instruments on the first frame', t => {
  mockPaint(t);
  for (const plane of [new LandPlane(new Scene(), 'cessna'), new LandPlane(new Scene(), 'mustang'),
                       new Mitchell(new Scene())]) {
    const throttle = plane.throttle ?? plane.throttles;
    const panel = plane.dash ?? plane.instruments;
    sync(plane, undefined, true, 0);
    throttle.updateWorldMatrix(true, false);
    const idle = throttle.matrixWorld.clone();
    const version = panel.texture.version;
    sync(plane, undefined, false, 1);
    assert.equal(plane.cockpitGroup.visible, false);
    assert.equal(panel.texture.version, version);
    sync(plane, undefined, true, 1);
    assert.equal(plane.cockpitGroup.visible, true);
    assert.ok(panel.texture.version > version);
    assert.equal(throttle.parent, plane.cockpitGroup);
    assert.ok(throttle.children.some(child => child.isMesh));
    throttle.updateWorldMatrix(true, false);
    assert.ok(!idle.equals(throttle.matrixWorld));
  }
});
