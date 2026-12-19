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
