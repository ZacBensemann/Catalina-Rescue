import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const hooks = registerHooks({
  resolve(name, context, next) {
    return name === './gun-hit.css' ? {url:'data:text/javascript,', shortCircuit:true} : next(name, context);
  }
});
const {GunHit} = await import('../src/ui/GunHit.ts');
hooks.deregister();

function setup(t) {
  t.mock.timers.enable({apis:['setTimeout']});
  globalThis.window = {setTimeout, clearTimeout};
  globalThis.document = {createElement:() => ({})};
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  return id => {
    let label;
    const hit = new GunHit({append:element => { label = element; }}, id);
    assert.equal(label.textContent, 'HIT');
    assert.equal(label.hidden, true);
    return {label, hit};
  };
}

test('pilot and gunner confirm independent hits and expire from the most recent increase', t => {
  const mount = setup(t);
  const pilot = mount();
  const crew = mount('crew-gun-hit');
  assert.equal(pilot.label.id, 'gun-hit');
  assert.equal(crew.label.id, 'crew-gun-hit');
  pilot.hit.update(0);
  crew.hit.update(9);
  assert.ok(crew.label.hidden && pilot.label.hidden);
  pilot.hit.update(1);
  assert.ok(!pilot.label.hidden && crew.label.hidden);
  t.mock.timers.tick(300);
  pilot.hit.update(3);
  crew.hit.update(10);
  t.mock.timers.tick(100);
  assert.ok(!pilot.label.hidden && !crew.label.hidden);
  crew.hit.update(undefined);
  assert.ok(!pilot.label.hidden && crew.label.hidden);
  t.mock.timers.tick(299);
  pilot.hit.update(3);
  assert.equal(pilot.label.hidden, false);
  t.mock.timers.tick(1);
  assert.equal(pilot.label.hidden, true);
});

test('score resets and invalid snapshots cancel pulses without crediting a late join', t => {
  const {hit, label} = setup(t)('crew-gun-hit');
  hit.update(5);
  hit.update(6);
  hit.update(0);
  assert.ok(label.hidden);
  hit.update(1);
  assert.ok(!label.hidden);
  for (const value of [undefined, NaN, Infinity, -1, 1.5, Number.MAX_SAFE_INTEGER+1]) {
    hit.update(value);
    assert.ok(label.hidden);
    hit.update(20);
    assert.ok(label.hidden);
    hit.update(21);
    assert.ok(!label.hidden);
  }
  hit.update(undefined);
});
