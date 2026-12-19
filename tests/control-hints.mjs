import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetControlBindings, saveControlBindings } from '../src/input/ControlBindings.ts';

// Install the window before the menu subscribes to real binding-change events.
globalThis.window = new EventTarget();
const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  },
});
const { keyboardHints } = await import('../src/ui/ControlHints.ts');
beforeEach(() => { resetControlBindings(); });

test('Menu shows two rows of compact keyboard hints with the default pilot controls', () => {
  const html = keyboardHints();
  assert.equal(html.match(/class="key-row"/g).length, 2);
  assert.deepEqual([...html.matchAll(/<kbd>(.*?)<\/kbd>/g)].map(match => match[1]),
    ['W', 'S', 'A', 'D', 'Q', 'E', 'Shift', 'Ctrl', 'B', 'V', 'Esc']);
});

test('Saving and resetting a remap refreshes both the new key and its displaced action', () => {
  const bindings = resetControlBindings();
  const defaults = keyboardHints();
  bindings.keys.camera = 'KeyB';
  saveControlBindings(bindings);
  assert.match(keyboardHints(), /<kbd>B<\/kbd> Camera/);
  assert.match(keyboardHints(), /<kbd>Unbound<\/kbd> Assist/);
  resetControlBindings();
  assert.equal(keyboardHints(), defaults);
});

test('Unexpected stored key labels are displayed as text', () => {
  const bindings = resetControlBindings();
  bindings.keys.camera = '<img>&';
  saveControlBindings(bindings);
  assert.match(keyboardHints(), /<kbd>&lt;img&gt;&amp;<\/kbd> Camera/);
  assert.doesNotMatch(keyboardHints(), /<img>/);
});

test('Displaced controls use only available secondary keys', () => {
  const bindings = resetControlBindings();
  Object.assign(bindings.keys, {camera: 'KeyW', assist: 'KeyA', fire: 'ShiftLeft', mute: 'ControlLeft'});
  saveControlBindings(bindings);
  assert.match(keyboardHints(), /<kbd>Up<\/kbd> <kbd>S<\/kbd> Pitch/);
  assert.match(keyboardHints(), /<kbd>Left<\/kbd> <kbd>D<\/kbd> Bank/);
  assert.match(keyboardHints(), /<kbd>=<\/kbd> <kbd>-<\/kbd> Power/);
  Object.assign(bindings.keys, {gear: 'ArrowUp', repair: 'Equal', interact: 'Minus'});
  saveControlBindings(bindings);
  assert.match(keyboardHints(), /<kbd>Unbound<\/kbd> <kbd>S<\/kbd> Pitch/);
  assert.match(keyboardHints(), /<kbd>R-Shift<\/kbd> <kbd>R-Ctrl<\/kbd> Power/);
});

test('Modifier labels distinguish left and right when custom actions split them', () => {
  const bindings = resetControlBindings();
  Object.assign(bindings.keys, {camera: 'ShiftLeft', assist: 'ControlRight'});
  saveControlBindings(bindings);
  assert.match(keyboardHints(), /<kbd>L-Shift<\/kbd> Camera/);
  assert.match(keyboardHints(), /<kbd>R-Ctrl<\/kbd> Assist/);
  assert.match(keyboardHints(), /<kbd>L-Ctrl<\/kbd> Power/);
});

test('Stored key names matching inherited properties remain literal labels', () => {
  const bindings = resetControlBindings();
  for (const code of ['constructor', '__proto__', 'toString']) {
    bindings.keys.camera = code;
    saveControlBindings(bindings);
    assert.ok(keyboardHints().includes(`<kbd>${code}</kbd> Camera`));
  }
});
test('Briefings match remapped inputs and avoid keyboard prompts on touch',async()=>{
  const { dispatchBrief } = await import('../src/ui/DispatchBrief.ts');
  const bindings=resetControlBindings();
  bindings.keys.dropBomb='KeyJ';
  bindings.keys.engine='KeyI';
  saveControlBindings(bindings);
  assert.match(dispatchBrief('free','coop','3')[1], /Press J or tap Bomb/);
  assert.match(dispatchBrief('tasman')[1], /I engine/);
  assert.doesNotMatch(dispatchBrief('free','coop','3','off','0','0',true)[1], /Press |Space/);
});
