import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { FlightDynamics } from '../src/physics/FlightDynamics.ts';
import { computeAircraftStats } from '../src/types.ts';

const stats = computeAircraftStats({airframe:'rescue'});
const calm = new Vector3(), up = new Vector3(0, 1, 0);
const input = {yaw:0, roll:0, pitch:0, trimPitch:0, throttleDelta:0, flaps:0};

function fly(engineControls, speed = stats.cruiseSpeed, throttle = 1, hz = 60) {
  const plane = new FlightDynamics(new Vector3(0, 550, 0));
  plane.engineControls = engineControls;
  plane.velocity.set(0, 0, -speed);
  plane.throttle = throttle;
  plane.engineHeat = .5;
  for (let i = 0; i < hz; i++) {
    plane.step(1 / hz, input, stats, { turbulence:0 }, calm, 0, up, -10);
  }
  return plane;
}

const fine = {pitch:1, cooling:0};
const coarse = {pitch:0, cooling:0};
const open = {pitch:1, cooling:1};

test('automatic heat rates and reset remain unchanged', () => {
  assert.ok(Math.abs(fly().engineHeat - .656) < 1e-10);
  assert.ok(Math.abs(fly(undefined, 45, .88).engineHeat - .2) < 1e-10);
  const plane = fly(open);
  plane.reset(new Vector3());
  assert.equal(plane.engineControls, undefined);
  assert.equal(plane.engineHeat, 0);
});

for (const hz of [30, 60, 120]) {
  test(`manual pitch trades static thrust for reduced cruise heating at ${hz} Hz`, () => {
    const takeoff = controls => -fly(controls, 5, 1, hz).velocity.z;
    assert.equal(takeoff(fine), takeoff());
    assert.ok(takeoff(coarse) < takeoff(fine) - .5);
    const cruise = controls => fly(controls, stats.cruiseSpeed, .8, hz);
    const closed = cruise(fine), vented = cruise(open), lowRPM = cruise(coarse);
    assert.ok(closed.engineHeat > .5 && vented.engineHeat < .5);
    assert.ok(lowRPM.engineHeat < closed.engineHeat - .03);
    assert.equal(closed.velocity.z, cruise().velocity.z);
    assert.ok(lowRPM.velocity.z >= closed.velocity.z);
    assert.ok(vented.velocity.z > closed.velocity.z && vented.velocity.z < closed.velocity.z + .2);
  });
}

test('out-of-range levers saturate, malformed commands fall back to automatic', () => {
  for (const [given, expected] of [
    [{pitch:-4, cooling:3}, {pitch:0, cooling:1}],
    [{pitch:2, cooling:-1}, fine],
    [{pitch:NaN, cooling:1}, undefined],
    [{pitch:0, cooling:Infinity}, undefined],
  ]) {
    const actual = fly(given, 26), baseline = fly(expected, 26);
    assert.deepEqual(actual.velocity, baseline.velocity);
    assert.equal(actual.engineHeat, baseline.engineHeat);
  }
});
