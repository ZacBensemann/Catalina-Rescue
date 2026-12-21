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
  const buttons = Array.from({length:7}, (_, i) => {
    const button = new FakeElement();
    button.button = button;
    button.group = i < 2;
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
  press('Home', 1, 0);
  press('End', 0, 1);
  press('ArrowLeft', 0, 1);
  press('ArrowRight', 1, 0);
  press('ArrowUp', 0, null);
  press('ArrowDown', 1, 'click 1');
  const icon = new FakeElement();
  icon.button = buttons[1];
  press('ArrowRight', 1, 0, {target:icon});
});

test('RTL wraps between both triggers and keeps vertical navigation', () => {
  const {press} = menu('rtl');
  press('ArrowLeft', 1, 0);
  press('ArrowRight', 0, 1);
  press('ArrowDown', 5, 6);
  press('Home', 1, 0);
});

test('Navigation skips modes disabled or hidden after binding', () => {
  const {press, buttons} = menu();
  buttons[1].disabled = true;
  press('ArrowRight', 0, 0);
  press('ArrowLeft', 1, null);
  buttons[1].disabled = false;
  press('ArrowRight', 0, 1);
  buttons[3].disabled = buttons[4].hidden = buttons[5].ariaDisabled = true;
  press('ArrowDown', 2, 6);
  press('ArrowUp', 6, 2);
  press('Home', 5, null);
  buttons[3].disabled = false;
  press('ArrowDown', 2, 3);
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
  buttons[1].expanded = true;
  press('ArrowDown', 1, 2);
  press('ArrowDown', 6, 2);
  press('ArrowUp', 2, 6);
  press('Home', 3, 2);
  press('End', 3, 6);
  for (const key of ['ArrowLeft', 'ArrowRight', 'Enter', ' ']) press(key, 3, null);
  press('Escape', 3, 'click 1');
  press('Escape', 0, 'click 1');
  buttons[3].listHidden = true;
  press('ArrowDown', 2, 4);
  press('ArrowDown', 3, null);
});
