import assert from 'node:assert/strict';
import {test} from 'node:test';
import {bindSortieKeys} from '../src/ui/SortieKeys.ts';

// Only model the DOM operations used by the flight mode buttons.
class FakeElement {
  closest(selector) {
    if (!this.button) return null;
    if (selector === 'button[data-mode-group]') return this.button.group ? this.button : null;
    assert.equal(selector, '.mode-list:not([hidden]) button[data-mode-choice]');
    if (this.button.group || this.button.listHidden) return null;
    return this.button ?? null;
  }
}
globalThis.Element = FakeElement;
globalThis.getComputedStyle = nav => ({direction:nav.direction});

function menu(direction = 'ltr') {
  const calls = [];
  const buttons = Array.from({length:8}, (_, i) => {
    const button = new FakeElement();
    button.button = button;
    button.group = i < 5;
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
    querySelector(selector) {
      if (selector === 'button[data-mode-group][aria-expanded="true"]') {
        return buttons.find(b => b.expanded);
      }
      return this.querySelectorAll(selector)[0];
    },
    querySelectorAll(selector) {
      const groups = selector.startsWith('button[data-mode-group]');
      return buttons.filter(b => b.group === groups && !b.listHidden && !(b.disabled && selector.includes(':enabled')) &&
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
      ['prevent', 'stop', typeof to === 'string' ? to : 'focus ' + to], key);
  }
  return {buttons, press};
}

test('Flight mode keys focus without activation, wrap, and consume navigation', () => {
  const {press, buttons} = menu();
  press('Home', 3, 0);
  press('End', 1, 4);
  press('ArrowLeft', 0, 4);
  press('ArrowRight', 4, 0);
  press('ArrowUp', 0, null);
  press('ArrowDown', 4, 'click 4');
  const icon = new FakeElement();
  icon.button = buttons[1];
  press('ArrowRight', 1, 2, {target:icon});
});

test('RTL reverses horizontal motion only', () => {
  const {press} = menu('rtl');
  press('ArrowLeft', 4, 0);
  press('ArrowRight', 0, 4);
  press('ArrowDown', 5, 6);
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

test('Open list navigation wraps vertically and Escape toggles the expanded group', () => {
  const {press, buttons} = menu();
  buttons[2].expanded = true;
  press('ArrowDown', 2, 5);
  press('ArrowDown', 7, 5);
  press('ArrowUp', 5, 7);
  press('Home', 6, 5);
  press('End', 6, 7);
  for (const key of ['ArrowLeft', 'ArrowRight', 'Enter', ' ']) press(key, 6, null);
  press('Escape', 6, 'click 2');
  press('Escape', 3, 'click 2');
  buttons[6].listHidden = true;
  press('ArrowDown', 5, 7);
  press('ArrowDown', 6, null);
});
