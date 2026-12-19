import test from 'node:test';
import assert from 'node:assert/strict';
import { SoundEngine } from '../src/audio/SoundEngine.ts';

function rig() {
  const engine = new SoundEngine(), nodes = [];
  const param = () => ({
    setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {},
    setTargetAtTime(value) { this.target = value; },
  });
  function node() {
    const n = {
      frequency: param(), gain: param(),
      connect(to) { this.output = to; return to; },
      disconnect() { this.output = null; },
      start(time) { this.startAt = time; },
      stop(time) { this.stopAt = time; },
    };
    nodes.push(n);
    return n;
  }
  const ctx = {
    state: 'running', currentTime: 11,
    createOscillator: node, createBufferSource: node, createGain: node, createBiquadFilter: node,
  };
  Object.assign(engine, { ctx, masterGain: {gain: param()}, noiseBuffer: {}, initialized: true });
  return { engine, nodes, ctx };
}

test('Muted or suspended audio never queues a delayed sinking cue', () => {
  new SoundEngine().playSinking();
  const { engine, ctx, nodes } = rig();
  engine.setMuted(true);
  engine.playSinking();
  engine.setMuted(false);
  ctx.state = 'suspended';
  engine.playSinking();
  assert.equal(nodes.length, 0);
});

test('Sinking plays once over the loss camera, then disconnects both layers', () => {
  const { engine, nodes, ctx } = rig();
  engine.playSinking();
  const { wash, hull, mix } = engine.sinking;
  const count = nodes.length;
  engine.playSinking();
  engine.stopContinuous();
  assert.equal(nodes.length, count);
  assert.equal(wash.buffer, engine.noiseBuffer);
  assert.equal(mix.output, engine.masterGain);
  assert.equal(wash.startAt, ctx.currentTime);
  assert.ok(wash.startAt < hull.startAt && hull.startAt < hull.stopAt && hull.stopAt < wash.stopAt);
  assert.ok(wash.stopAt - wash.startAt < 1.5);
  hull.onended();
  wash.onended();
  assert.ok(nodes.every(n => n.output === null));
  assert.equal(engine.sinking, undefined);
});

test('Pause, mute and restart cancel sinking without silencing the next life', () => {
  const { engine, ctx } = rig();
  engine.playSinking();
  const old = engine.sinking;
  engine.stopSinking();
  engine.stopSinking();
  assert.equal(old.mix.gain.target, 0);
  assert.ok(old.wash.stopAt - ctx.currentTime < .03);
  assert.equal(old.hull.stopAt, old.wash.stopAt);
  engine.playSinking();
  const next = engine.sinking;
  assert.ok(next && next !== old);
  old.wash.onended();
  old.hull.onended();
  assert.equal(engine.sinking, next);
  ctx.state = 'suspended';
  engine.setMuted(true);
  assert.equal(next.mix.output, null);
  assert.equal(engine.sinking, undefined);
  ctx.state = 'running';
  engine.setMuted(false);
  engine.playSinking();
  assert.ok(engine.sinking);
  engine.init();
  assert.equal(engine.sinking, undefined);
});
