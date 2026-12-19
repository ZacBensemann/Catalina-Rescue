import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { FlightDynamics, landStats } from '../src/physics/FlightDynamics.ts';
import { computeAircraftStats } from '../src/types.ts';

const up = new Vector3(0, 1, 0);
const calm = new Vector3();
const base = computeAircraftStats({ airframe: 'rescue' });

// Two seconds of back stick at the free-flight air start, then neutral.
function pull(model, hz, pitch, speedScale = 1) {
  const flight = new FlightDynamics();
  const stats = landStats(model, base);
  flight.configureLand(model, 'air', new Vector3(0, 320, 0), 0);
  flight.velocity.multiplyScalar(speedScale);
  let firstStall = Infinity, lastStall = 0, peakAlpha = 0, peakPitch = 0;
  for (let i = 1; i <= 3 * hz; i++) {
    const t = i / hz;
    const input = { pitch: t <= 2 ? pitch : 0, roll: 0, yaw: 0, flaps: 0, trimPitch: 0, throttleDelta: 0 };
    flight.step(1 / hz, input, stats, { turbulence: 0 }, calm, 0, up, -10);
    const { isStalling, aoaDeg, pitchDeg } = flight.telemetry;
    if (isStalling) {
      firstStall = Math.min(firstStall, t);
      lastStall = t;
    }
    peakAlpha = Math.max(peakAlpha, aoaDeg);
    peakPitch = Math.max(peakPitch, pitchDeg);
  }
  return { firstStall, lastStall, peakAlpha, peakPitch };
}

for (const model of ['mustang', 'corsair', 'spitfire', 'zero', 'mitchell']) {
  for (const hz of [30, 60]) {
    test(`${model} at ${hz} Hz can pull up firmly and recover from an excessive pull`, () => {
      const analog = pull(model, hz, 0.7);
      assert.ok(analog.peakPitch > 30, 'retain useful pitch authority');
      assert.equal(analog.firstStall, Infinity);

      const full = pull(model, hz, 1);
      assert.ok(full.firstStall > 1, 'give keyboard pilots time to release');
      assert.ok(full.firstStall <= 2, 'a sustained full pull still stalls');
      assert.ok(full.peakAlpha < 20, 'avoid a deep stall at cruise');
      assert.ok(full.lastStall < 2.5, 'recover promptly after release');

      const slow = pull(model, hz, 1, 0.75);
      assert.ok(slow.firstStall < 1, 'low energy still demands a gentle pull');
    });
  }
}
