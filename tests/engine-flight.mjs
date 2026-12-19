import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { FlightDynamics } from '../src/physics/FlightDynamics.ts';
import { computeAircraftStats } from '../src/types.ts';

const stats = computeAircraftStats({ airframe: 'rescue' });
const calm = new Vector3(), up = new Vector3(0, 1, 0);

function fly(left, right, yaw = 0, hz = 60) {
  const plane = new FlightDynamics(new Vector3(0, 550, 0));
  plane.leftEngineDamage = left;
  plane.rightEngineDamage = right;
  plane.throttle = .86;
  const controls = { yaw, roll: 0, pitch: 0, trimPitch: 0, throttleDelta: 0, flaps: 0 };
  for (let i = 0; i < hz; i++) {
    plane.step(1 / hz, controls, stats, { turbulence: 0 }, calm, 0, up, -10);
  }
  return plane;
}

test('Catalina forward speed falls progressively as engine power is lost', () => {
  const speeds = [[0, 0], [50, 0], [100, 0], [100, 100]].map(([l, r]) => -fly(l, r).velocity.z);
  for (let i = 1; i < speeds.length; i++) assert.ok(speeds[i - 1] > speeds[i], speeds.join(', '));
  assert.ok(Math.abs(fly(100, 100).angularVelocity.y) < 1e-6);
});

for (const hz of [30, 60, 120]) {
  test(`A disabled engine pulls the nose toward it and opposite rudder can counter at ${hz} Hz`, () => {
    for (const side of [1, -1]) {
      const left = side === 1 ? 100 : 0, right = 100 - left;
      const drift = fly(left, right, 0, hz);
      const corrected = fly(left, right, .4 * side, hz);
      assert.ok(drift.angularVelocity.y * side > .001);
      assert.ok(corrected.angularVelocity.y * side < 0);
      assert.equal(corrected.telemetry.isStalling, false);
    }
  });
}

test('Reset restores both motors after a damaged arena life', () => {
  const plane = fly(100, 50);
  plane.reset(new Vector3(0, 550, 0));
  assert.equal(plane.leftEngineDamage, 0);
  assert.equal(plane.rightEngineDamage, 0);
});
