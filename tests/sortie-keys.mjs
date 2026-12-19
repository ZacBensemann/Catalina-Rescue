import assert from 'node:assert/strict';
import {test} from 'node:test';
import {bindSortieKeys} from '../src/ui/SortieKeys.ts';

// Only model the DOM operations used by the flight mode buttons.
class FakeElement {
  closest(selector) {
    assert.equal(selector, 'button[data-sortie]');
    return this.button ?? null;
  }
}
globalThis.Element = FakeElement;
globalThis.getComputedStyle = nav => ({direction:nav.direction});

function menu(direction = 'ltr') {
  const calls = [];
  const buttons = Array.from({length:5}, (_, i) => {
    const button = new FakeElement();
    button.button = button;
    button.focus = () => calls.push('focus ' + i);
    button.click = () => calls.push('click ' + i);
    return button;
  });
  let keydown;
  const nav = {
    direction,
    hasAttribute: () => false,
    setAttribute(name, value) { this[name] = value; },
    addEventListener(name, handler) {
      assert.equal(name, 'keydown');
      keydown = handler;
    },
    querySelectorAll(selector) {
      return buttons.filter(b => !(b.disabled && selector.includes(':enabled')) &&
        !(b.hidden && selector.includes(':not([hidden])')) &&
        !(b.ariaDisabled && selector.includes(':not([aria-disabled="true"])')));
    },
  };
  bindSortieKeys({querySelector(selector) {
    assert.equal(selector, '.sorties');
    return nav;
  }});
  assert.ok(nav['aria-label']);
  function press(key, from, to, extra = {}) {
    calls.length = 0;
    keydown({
      key, target:buttons[from],
      preventDefault: () => calls.push('prevent'),
      stopPropagation: () => calls.push('stop'),
      ...extra,
    });
    assert.deepEqual(calls, to === null ? [] :
      ['prevent', 'stop', 'focus ' + to, 'click ' + to], key);
  }
  return {buttons, press};
}

test('Flight mode keys focus before activation, wrap, and consume navigation', () => {
  const {press, buttons} = menu();
  press('Home', 3, 0);
  press('End', 1, 4);
  press('ArrowLeft', 0, 4);
  press('ArrowRight', 4, 0);
  press('ArrowUp', 0, 4);
  press('ArrowDown', 4, 0);
  const icon = new FakeElement();
  icon.button = buttons[1];
  press('ArrowRight', 1, 2, {target:icon});
});

test('RTL reverses horizontal motion only', () => {
  const {press} = menu('rtl');
  press('ArrowLeft', 4, 0);
  press('ArrowRight', 0, 4);
  press('ArrowDown', 1, 2);
  press('Home', 3, 0);
});

test('Navigation skips modes disabled or hidden after binding', () => {
  const {press, buttons} = menu();
  buttons[1].disabled = buttons[2].hidden = buttons[3].ariaDisabled = true;
  press('ArrowRight', 0, 4);
  press('ArrowLeft', 4, 0);
  press('Home', 3, null);
  buttons[1].disabled = false;
  press('ArrowRight', 0, 1);
});

test('Native activation, Tab, modifiers, composition and other controls are untouched', () => {
  const {press} = menu();
  for (const key of [' ', 'Enter', 'Tab', 'Escape', 'o']) press(key, 0, null);
  for (const flag of ['ctrlKey','metaKey','altKey','shiftKey','isComposing','defaultPrevented']) {
    press('ArrowRight', 1, null, {[flag]:true});
  }
  for (const tagName of ['INPUT','SELECT','TEXTAREA','BUTTON']) {
    const target = Object.assign(new FakeElement(), {tagName});
    press('ArrowDown', 0, null, {target});
    press('Home', 0, null, {target});
  }
});
