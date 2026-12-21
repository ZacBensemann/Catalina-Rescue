import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { FlightDynamics, landStats } from '../src/physics/FlightDynamics.ts';
import { computeAircraftStats } from '../src/types.ts';

const models = ['mustang', 'spitfire', 'corsair', 'zero', 'mitchell'];
const base = computeAircraftStats({airframe:'rescue'});
const up = new Vector3(0, 1, 0);
const calm = new Vector3();
const start = new Vector3(0, 320, 0);

function prepare(model, hz, speed, assisted) {
  const f = new FlightDynamics();
  const stats = landStats(model, base);
  f.configureLand(model, 'air', start, 0);
  assert.equal(f.pitchLimiter, false);
  if (assisted) f.pitchLimiter = true;
  f.velocity.multiplyScalar(speed);
  function step(pitch) {
    const input = {pitch, roll:0, yaw:0, trimPitch:0, flaps:0, throttleDelta:0};
    f.step(1/hz, input, stats, {turbulence:0}, calm, 0, up, -10);
  }
  return {f, step};
}

function pull(model, hz, speed, assisted) {
  const {f, step} = prepare(model, hz, speed, assisted);
  let firstWarning = Infinity, firstStall = Infinity, limited = false, peakPitch = 0;
  // Hold full back stick for two seconds, then watch for a delayed stall.
  for (let i = 0; i < 3*hz; i++) {
    step(i < 2*hz ? 1 : 0);
    assert.ok(f.preStall >= 0 && f.preStall <= 1);
    assert.ok(Number.isFinite(f.stallRatio) && f.stallRatio >= 0);
    if (f.preStall > 0) firstWarning = Math.min(firstWarning, i);
    if (f.telemetry.isStalling) {
      firstStall = Math.min(firstStall, i);
      assert.ok(f.stallRatio > 1);
      assert.equal(f.preStall, 1);
    }
    if (i >= 2*hz) assert.equal(f.limitingPitch, false);
    limited ||= f.limitingPitch;
    peakPitch = Math.max(peakPitch, f.telemetry.pitchDeg);
  }
  return {firstWarning, firstStall, limited, peakPitch};
}

for (const model of models) {
  for (const hz of [30, 60]) {
    for (const speed of [0.75, 1, 1.15]) {
      test(`${model} at ${hz} Hz and ${speed}× cruise warns in manual and limits an assisted pull`, () => {
        const manual = pull(model, hz, speed, false);
        assert.equal(manual.limited, false);
        assert.ok(manual.firstWarning < manual.firstStall);
        assert.ok(manual.firstStall < 2*hz);

        const assisted = pull(model, hz, speed, true);
        assert.equal(assisted.limited, true);
        assert.equal(assisted.firstStall, Infinity);
        assert.ok(assisted.peakPitch > (speed < 1 ? 20 : 30), 'retain climb authority');
      });
    }
  }

  for (const sign of [1,-1]) test(model + ' releases immediately to recover from ' + (sign>0?'pull':'push'), () => {
    const a = prepare(model, 60, 1, true);
    const b = prepare(model, 60, 1, true);
    for (let i = 0; i < 60; i++) {
      a.step(sign);
      b.step(sign);
    }
    assert.equal(a.f.limitingPitch, true);
    // The pilot has full authority until crossing into the opposite AoA.
    b.f.pitchLimiter = false;
    let recovering = 0;
    for (let i = 0; i < 60; i++) {
      a.step(-sign);
      b.step(-sign);
      if (a.f.telemetry.aoaDeg * sign <= 0) break;
      recovering++;
      assert.equal(a.f.limitingPitch, false);
      assert.deepEqual(a.f.telemetry, b.f.telemetry);
    }
    assert.ok(recovering > 0 && recovering < 60);
  });
}

for (const model of ['cessna', 'catalina']) {
  test(model + ' flies identically with either limiter setting', () => {
    const a = prepare(model, 60, 0.75, true);
    const b = prepare(model, 60, 0.75, false);
    for (let i = 0; i < 120; i++) {
      a.step(1);
      b.step(1);
      assert.equal(a.f.limitingPitch, false);
      assert.deepEqual(a.f.telemetry, b.f.telemetry);
    }
  });
}

test('a manual sustained push can still cause a negative stall and receives advance warning', () => {
  const {f, step} = prepare('mustang', 60, 0.75, false);
  let warned = false;
  for (let i = 0; i < 60; i++) {
    step(-1);
    assert.equal(f.limitingPitch, false);
    if (f.telemetry.isStalling) break;
    if (f.telemetry.aoaDeg < 0 && f.preStall > 0) warned = true;
  }
  assert.ok(warned);
  assert.ok(f.telemetry.isStalling && f.telemetry.aoaDeg < 0);
});

test('restarting clears stall and intervention indications, even during a full pull on the runway', () => {
  for (const assisted of [false, true]) {
    const {f, step} = prepare('mustang', 60, 0.75, assisted);
    for (let i = 0; i < 60; i++) step(1);
    assert.ok(assisted ? f.limitingPitch : f.preStall > 0);
    f.configureLand('mustang', 'runway', new Vector3(0, 24.5, 0), 0);
    f.pitchLimiter = true;
    for (let i = 0; i < 30; i++) {
      assert.equal(f.limitingPitch, false);
      assert.equal(f.preStall, 0);
      assert.equal(f.stallRatio, 0);
      step(1);
    }
  }
});
