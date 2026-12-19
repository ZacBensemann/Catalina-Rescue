import {
  CONTROL_BINDINGS_EVENT, formatKeyCode, getEffectiveKey, loadControlBindings, type KeyAction,
} from '../input/ControlBindings.ts';

// InputManager also accepts these keys unless another action claims them.
const alternatives: Partial<Record<KeyAction, string[]>> = {
  pitchDown: ['ArrowUp'], pitchUp: ['ArrowDown'],
  rollLeft: ['ArrowLeft'], rollRight: ['ArrowRight'],
  throttleUp: ['Equal', 'ShiftRight'], throttleDown: ['Minus', 'ControlRight'],
};

// The lobby polls the controller inventory even when no pad is attached.
let hints = '';
if (typeof window !== 'undefined') {
  window.addEventListener(CONTROL_BINDINGS_EVENT, () => { hints = ''; });
}

export function briefingKeys() {
  const bindings = loadControlBindings();
  const claimed = new Set(Object.values(bindings.keys));
  return function key(action: KeyAction) {
    const code = getEffectiveKey(bindings, action) ||
      alternatives[action]?.find(candidate => !claimed.has(candidate));
    let label = typeof code === 'string' ? formatKeyCode(code) : 'Unbound';
    // Only the default throttle bindings allow either side interchangeably.
    if (!bindings.keys[action]) {
      if (action === 'throttleUp' && code === 'ShiftLeft' && !claimed.has('ShiftRight')) label = 'Shift';
      if (action === 'throttleDown' && code === 'ControlLeft' && !claimed.has('ControlRight')) label = 'Ctrl';
    }
    return label;
  };
}

export function keyboardHints(): string {
  if (hints) return hints;
  const labelFor = briefingKeys();
  function key(action: KeyAction) {
    const label = labelFor(action);
    const safe = label
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return `<kbd>${safe}</kbd>`;
  }
  function hint(name: string, ...keys: KeyAction[]) {
    return `<span class="key-hint">${keys.map(key).join(' ')} ${name}</span>`;
  }
  hints = [
    [hint('Pitch', 'pitchDown', 'pitchUp'), hint('Bank', 'rollLeft', 'rollRight'), hint('Rudder', 'yawLeft', 'yawRight')],
    [hint('Power', 'throttleUp', 'throttleDown'), hint('Assist', 'assist'), hint('Camera', 'camera'), hint('Pause', 'pause')],
  ].map(row => `<span class="key-row">${row.join(' ')}</span>`).join('<br>');
  return hints;
}
