import test from 'node:test';
import assert from 'node:assert/strict';
import { SoundEngine } from '../src/audio/SoundEngine.ts';

function rig() {
  const param = () => ({ setTargetAtTime(value) { this.target = value; } });
  let nodes = 0;
  function node() {
    nodes++;
    return {
      Q: param(), frequency: param(), gain: param(),
      connect(destination) { this.output = destination; },
      start() {},
    };
  }
  const ctx = {
    currentTime: 1, createGain: node, createBufferSource: node,
    createBiquadFilter: node, createOscillator: node,
  };
  const engine = new SoundEngine();
  Object.assign(engine, { ctx, masterGain: node(), noiseBuffer: {}, initialized: true });
  engine.setupWindAndBuffet();
  engine.setupStallWarningHorn();
  const initialNodes = nodes;
  function update(preStall, stalled = false, gForce = 1) {
    engine.updateContinuous(.7, false, .8, 0, false, stalled, 0, gForce, 0, 0, preStall);
    assert.equal(nodes, initialNodes);
    return engine.buffetGain.gain.target;
  }
  return { engine, update };
}

test('Rumble builds before the stall, horn starts at stall and clears on recovery', () => {
  const { engine, update } = rig();
  assert.equal(update(), 0);
  assert.equal(update(-1), 0);
  const early = update(.4);
  const peak = update(1);
  assert.ok(early > 0 && peak > early);
  assert.equal(update(2), peak);
  assert.equal(engine.stallGain.gain.target, 0);
  assert.ok(update(1, true) > peak);
  assert.ok(engine.stallGain.gain.target > 0);
  assert.equal(update(.4), early);
  assert.equal(engine.stallGain.gain.target, 0);
  assert.equal(update(0), 0);
});

test('Pre-stall buffet preserves stronger high-G rumble and obeys master mute and stop', () => {
  const { engine, update } = rig();
  const highG = update(0, false, 4);
  assert.ok(highG > update(1));
  assert.equal(update(1, false, 4), highG);
  assert.equal(engine.buffetGain.output, engine.masterGain);
  assert.equal(engine.stallGain.output, engine.masterGain);
  engine.setMuted(true);
  update(.7);
  update(1, true);
  assert.equal(engine.masterGain.gain.target, 0);
  engine.stopContinuous();
  engine.setMuted(false);
  assert.ok(engine.masterGain.gain.target > 0);
  assert.equal(engine.buffetGain.gain.target, 0);
  assert.equal(engine.stallGain.gain.target, 0);
});
